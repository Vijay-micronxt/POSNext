import { call } from "@/utils/apiWrapper";
import { logger } from "@/utils/logger";
import { CoalescingMutex } from "@/utils/mutex";
import { billBeingEdited, isConnectionError, withTimeout } from "@/utils/checkoutId";
import { db } from "./db";
import { offlineState } from "./offlineState";
import { removeOfflineReceiptPayload } from "./offlineReceiptCache";
import { generateOfflineId } from "./uuid";
import { syncOfflineCustomers } from "./counterData";

// Re-export for backwards compatibility
export { generateOfflineId };

// Create namespaced logger for sync operations
const log = logger.create("Sync");

// Mutex for sync operations
// No timeout: a day's bills take many minutes, and letting go of the lock would start a second run
// beside the first. A request that hangs is given up on its own (REQUEST_TIMEOUT_MS).
const syncMutex = new CoalescingMutex({ timeout: 0, name: "InvoiceSync" });

// ============================================================================
// CONSTANTS
// ============================================================================

const SYNC_CONFIG = {
	MAX_RETRY_COUNT: 3,
	CLEANUP_AGE_DAYS: 7,
	PING_TIMEOUT_MS: 3000,
	REQUEST_TIMEOUT_MS: 120000,
	// Breathing space between bills, so counters still billing are not held up
	PAUSE_BETWEEN_BILLS_MS: 100,
	// From this many bills on they go in packets, and the server saves them in the background
	BULK_FROM: 20,
	BULK_PACKET: 100,
	STATUS_CHECK: 300,
};

// Duplicate error patterns to detect already-synced invoices
const DUPLICATE_ERROR_PATTERNS = ["DUPLICATE_OFFLINE_INVOICE", "already been synced"];

// Temporary error patterns that should trigger a retry after delay
const SYNC_IN_PROGRESS_PATTERNS = ["SYNC_IN_PROGRESS", "currently being processed"];

// Database lock clashes (two requests numbering documents at the same moment): retry shortly
const TRANSIENT_DB_PATTERNS = [
	"QueryDeadlockError",
	"Record has changed since last read",
	"Deadlock found",
	"Lock wait timeout",
];

// ============================================================================
// SERVER CONNECTIVITY
// ============================================================================

/**
 * Ping server to check connectivity
 * @returns {Promise<boolean>} Whether server is reachable
 */
export const pingServer = async () => {
	if (typeof window === "undefined") return true;

	try {
		const controller = new AbortController();
		const timeoutId = setTimeout(() => controller.abort(), SYNC_CONFIG.PING_TIMEOUT_MS);

		const response = await fetch("/api/method/pos_next.api.ping", {
			method: "GET",
			signal: controller.signal,
		});

		clearTimeout(timeoutId);
		const isOnline = response.ok;
		// Update centralized state (handles window sync automatically)
		offlineState.setServerOnline(isOnline);
		return isOnline;
	} catch (error) {
		// Server unreachable
		offlineState.setServerOnline(false);
		return false;
	}
};

/**
 * Check if currently offline
 * @returns {boolean}
 */
export const isOffline = () => {
	if (typeof window === "undefined") return false;
	return offlineState.isOffline;
};

// ============================================================================
// OFFLINE INVOICE QUEUE OPERATIONS
// ============================================================================

/**
 * Save invoice to offline queue with unique offline_id for deduplication
 * @param {Object} invoiceData - Invoice data to save
 * @returns {Promise<{success: boolean, id: number, offline_id: string}>}
 */
export const saveOfflineInvoice = async (invoiceData) => {
	if (!invoiceData.items?.length) {
		throw new Error("Cannot save empty invoice");
	}

	// Clean data (remove reactive properties) and add offline_id
	const cleanData = JSON.parse(JSON.stringify(invoiceData));
	const offlineId = generateOfflineId();
	cleanData.offline_id = offlineId;

	const id = await db.invoice_queue.add({
		offline_id: offlineId,
		data: cleanData,
		timestamp: Date.now(),
		synced: false,
		retry_count: 0,
	});

	await updateLocalStock(cleanData.items);

	log.info(`Invoice saved to offline queue`, { offline_id: offlineId });
	return { success: true, id, offline_id: offlineId };
};

/** Still the counter's to send: not saved, and not handed over to the server. */
const isWaitingHere = (inv) => !inv.synced && !inv.superseded && inv.on_server !== "queued";

/**
 * Get all pending (unsynced) offline invoices
 * @returns {Promise<Array>}
 */
export const getOfflineInvoices = async () => {
	try {
		return await db.invoice_queue.filter(isWaitingHere).toArray();
	} catch (error) {
		log.error("Failed to get offline invoices", error);
		return [];
	}
};

/**
 * Look up a single queued offline invoice by its offline_id. Used to rebuild
 * a receipt payload after sessionStorage is wiped (e.g. a page refresh
 * between checkout and the auto-print).
 * @param {string} offlineId - pos_offline_<uuid>
 * @returns {Promise<Object|null>} The invoice data or null if not queued.
 */
export const getOfflineInvoiceByOfflineId = async (offlineId) => {
	if (!offlineId) return null;
	try {
		const row = await db.invoice_queue.where("offline_id").equals(offlineId).first();
		return row?.data || null;
	} catch (error) {
		log.error("Failed to look up offline invoice", { offlineId, error });
		return null;
	}
};

/**
 * Get count of pending offline invoices
 * @returns {Promise<number>}
 */
export const getOfflineInvoiceCount = async () => {
	try {
		return await db.invoice_queue.filter(isWaitingHere).count();
	} catch (error) {
		log.error("Failed to get offline invoice count", error);
		return 0;
	}
};

/**
 * Delete an offline invoice by ID
 * @param {number} id - Invoice queue ID
 * @returns {Promise<boolean>}
 */
export const deleteOfflineInvoice = async (id) => {
	try {
		await db.invoice_queue.delete(id);
		return true;
	} catch (error) {
		log.error("Failed to delete offline invoice", { id, error });
		return false;
	}
};

// ============================================================================
// DEDUPLICATION CHECK
// ============================================================================

/**
 * Check if an offline_id has already been synced to the server.
 * @param {string} offlineId - The offline_id to check
 * @returns {Promise<{synced: boolean, sales_invoice?: string}>}
 */
export const checkOfflineIdSynced = async (offlineId) => {
	if (!offlineId) return { synced: false };

	try {
		const response = await call("pos_next.api.invoices.check_offline_invoice_synced", {
			offline_id: offlineId,
		});
		return response || { synced: false };
	} catch (error) {
		// If check fails, assume not synced - server will still deduplicate
		log.warn("Failed to check sync status", { offline_id: offlineId, error });
		return { synced: false };
	}
};

/** `message` of a failed call only names the method: the reason is in `messages`. */
const allErrorText = (error) =>
	[error?.exc_type, error?.message, error?.exc, error?.title, ...(error?.messages || [])]
		.filter(Boolean)
		.join(" ") || String(error);

/**
 * Check if an error message indicates a duplicate invoice
 * @param {Error|string} error - Error to check
 * @returns {{isDuplicate: boolean, invoiceName: string|null}}
 */
const checkDuplicateError = (error) => {
	const errorMessage = allErrorText(error);
	const isDuplicate = DUPLICATE_ERROR_PATTERNS.some((pattern) => errorMessage.includes(pattern));

	if (!isDuplicate) return { isDuplicate: false, invoiceName: null };

	const match = errorMessage.match(/Sales Invoice: (\S+)/);
	return { isDuplicate: true, invoiceName: match?.[1] || null };
};

/**
 * Check if an error indicates another request is processing the same invoice
 * @param {Error|string} error - Error to check
 * @returns {boolean}
 */
const isSyncInProgressError = (error) => {
	const errorMessage = allErrorText(error);
	return SYNC_IN_PROGRESS_PATTERNS.some((pattern) => errorMessage.includes(pattern));
};

/**
 * Check if an error is a database lock clash that goes away on retry
 * @param {Error|Object} error - Error to check
 * @returns {boolean}
 */
const isTransientDbError = (error) => {
	const text = allErrorText(error);
	return TRANSIENT_DB_PATTERNS.some((pattern) => text.includes(pattern));
};

/**
 * Wait for a specified duration
 * @param {number} ms - Milliseconds to wait
 * @returns {Promise<void>}
 */
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ============================================================================
// SYNC OPERATIONS
// ============================================================================

/**
 * Mark an invoice as synced in the local database and drop its cached
 * receipt payload — once the invoice exists on the server, print/detail
 * lookups should go through the normal server path.
 * @param {number} id - Invoice queue ID
 * @param {string} serverInvoice - Server invoice name
 * @param {string} [offlineId] - pos_offline_<uuid> cache key to evict
 */
const markInvoiceSynced = async (id, serverInvoice, offlineId) => {
	await db.invoice_queue.update(id, {
		synced: true,
		server_invoice: serverInvoice,
	});
	if (offlineId) removeOfflineReceiptPayload(offlineId);
};

/**
 * Increment retry count and optionally mark as failed
 * @param {Object} invoice - Invoice record
 * @param {string} errorMessage - Error message
 */
const handleSyncFailure = async (invoice, errorMessage) => {
	const newRetryCount = (invoice.retry_count || 0) + 1;
	// The reason is kept from the first failure, so the cashier sees why the bill is stuck
	const updates = { retry_count: newRetryCount, error: errorMessage };

	if (newRetryCount >= SYNC_CONFIG.MAX_RETRY_COUNT) {
		updates.sync_failed = true;
	}

	await db.invoice_queue.update(invoice.id, updates);
};

/**
 * Server reason for a failed sync as plain text (one line per message).
 * @param {Error|Object} error - Error from frappe-ui call
 * @returns {string}
 */
const syncErrorText = (error) => {
	const raw = error?.messages?.length
		? error.messages.join("\n")
		: error?.message || String(error || "");
	return raw
		.replace(/<br\s*\/?>/gi, "\n")
		.replace(/<[^>]*>/g, "")
		.trim();
};

/**
 * Convert pricing_rules to comma-separated string.
 * Returns empty string for invalid/malformed values.
 */
const stringifyPricingRules = (value) => {
	if (!value) return "";
	if (Array.isArray(value)) return value.filter(Boolean).join(",");
	if (typeof value !== "string") return "";

	const stripped = value.trim();
	if (!stripped.startsWith("[")) return stripped;

	try {
		const parsed = JSON.parse(stripped);
		if (Array.isArray(parsed)) return parsed.filter(Boolean).join(",");
	} catch (e) {
		log.warn("Invalid pricing_rules JSON, clearing value", { value: stripped.slice(0, 100) });
		return "";
	}
	return "";
};

/**
 * Normalize invoice data for server sync.
 * Items should already be formatted by formatItemsForSubmission() when saved.
 * This provides a safety net for legacy data.
 */
const normalizeInvoiceForSync = (invoiceData, offlineId, savedAt) => ({
	...invoiceData,
	// How long ago the bill was made: the server dates a bill of an earlier day by it
	offline_age_ms: savedAt ? Math.max(0, Date.now() - savedAt) : 0,
	offline_id: offlineId || invoiceData.offline_id,
	items: invoiceData.items?.map((item) => ({
		...item,
		qty: item.qty || item.quantity || 1,
		pricing_rules: stringifyPricingRules(item.pricing_rules),
	})),
});

/**
 * Sync a single invoice to the server with retry for in-progress errors
 * @param {Object} invoice - Invoice queue record
 * @param {number} retryCount - Current retry attempt (for in-progress waits)
 * @returns {Promise<{status: 'success'|'skipped'|'failed', error?: Error}>}
 */
const syncInvoiceToServer = async (invoice, retryCount = 0) => {
	const MAX_IN_PROGRESS_RETRIES = 3;
	const MAX_DB_BUSY_RETRIES = 8;
	const IN_PROGRESS_WAIT_MS = 2000; // Wait 2 seconds between retries

	const offlineId = invoice.offline_id || invoice.data?.offline_id;

	// The server checks offline_id first and gives back the bill it already has
	const invoiceData = normalizeInvoiceForSync(invoice.data, offlineId, invoice.timestamp);

	try {
		const response = await withTimeout(
			call("pos_next.api.invoices.submit_invoice", {
				data: JSON.stringify({ invoice: invoiceData, data: {} }),
			}),
			SYNC_CONFIG.REQUEST_TIMEOUT_MS
		);

		if (response?.message || response?.name) {
			const serverName = response.name || response.message;
			await markInvoiceSynced(invoice.id, serverName, offlineId);
			log.success("Invoice synced", {
				id: invoice.id,
				offline_id: offlineId,
				sales_invoice: serverName,
			});
			return { status: response.duplicate_prevented ? "skipped" : "success" };
		}

		throw new Error("Invalid server response");
	} catch (error) {
		// Handle "sync in progress" - another request is processing this invoice
		if (isSyncInProgressError(error) && retryCount < MAX_IN_PROGRESS_RETRIES) {
			log.debug("Invoice being processed by another request, waiting...", {
				id: invoice.id,
				retry: retryCount + 1,
			});
			await sleep(IN_PROGRESS_WAIT_MS);
			return syncInvoiceToServer(invoice, retryCount + 1);
		}

		// Lock clash with another request (e.g. the RFID tray opening its basket at reconnect)
		// or with another counter sending its own bills. Random wait, so two counters fall out of step.
		if (isTransientDbError(error) && retryCount < MAX_DB_BUSY_RETRIES) {
			log.debug("Database busy, retrying invoice sync", { id: invoice.id, retry: retryCount + 1 });
			await sleep(500 + Math.random() * 1500 * (retryCount + 1));
			return syncInvoiceToServer(invoice, retryCount + 1);
		}

		// Re-throw other errors
		throw error;
	}
};

/**
 * Errors that are not about the bill: no answer, server down or restarting, cashier logged out.
 * Every other bill would fail the same way, so the run stops and no bill is marked as failed.
 */
const stopsSync = (error) =>
	isConnectionError(error) ||
	!error?.status ||
	[401, 429, 502, 503, 504].includes(error.status) ||
	["SessionExpired", "AuthenticationError", "CSRFTokenError", "SessionStopped"].includes(error.exc_type);

const emptyResult = () => ({
	success: 0,
	failed: 0,
	skipped: 0,
	uploaded: 0,
	errors: [],
	stopped: false,
});

/** What the server says about a bill handed over to it, put on its queue row. */
const applyServerState = async (row, state) => {
	if (state.status === "Done") {
		await markInvoiceSynced(row.id, state.sales_invoice, row.offline_id);
	} else if (state.status === "Queued") {
		await db.invoice_queue.update(row.id, {
			on_server: "queued",
			sync_failed: false,
			retry_count: 0,
			error: null,
		});
	} else if (state.status === "Discarded") {
		await db.invoice_queue.update(row.id, {
			superseded: true,
			superseded_at: Date.now(),
			on_server: "discarded",
		});
	} else {
		// "Failed": the server keeps it too. "Refused": it did not take it.
		await db.invoice_queue.update(row.id, {
			on_server: state.status === "Failed" ? "failed" : null,
			sync_failed: true,
			retry_count: Math.max(row.retry_count || 0, 1),
			error: state.error,
		});
	}
};

/**
 * Hand bills over to the server in packets. A packet whose answer got lost is simply sent again.
 * @param {Array} rows - queue rows
 * @param {Object} result - sync result, added to
 * @param {Function} [onProgress]
 */
const uploadBills = async (rows, result, onProgress) => {
	for (let done = 0; done < rows.length; done += SYNC_CONFIG.BULK_PACKET) {
		onProgress?.({ done, total: rows.length });
		// Read again: one may have been edited or deleted since the run began
		const packet = (
			await db.invoice_queue.bulkGet(
				rows.slice(done, done + SYNC_CONFIG.BULK_PACKET).map((row) => row.id)
			)
		).filter((row) => row && isWaitingHere(row) && row.offline_id !== billBeingEdited());
		if (!packet.length) continue;
		try {
			const states = await withTimeout(
				call("pos_next.api.offline_bills.upload", {
					bills: JSON.stringify(
						packet.map((row) => normalizeInvoiceForSync(row.data, row.offline_id, row.timestamp))
					),
				}),
				SYNC_CONFIG.REQUEST_TIMEOUT_MS
			);
			for (const row of packet) {
				const state = states?.[row.offline_id];
				if (!state) continue;
				await applyServerState(row, state);
				if (state.status === "Refused") result.failed++;
				else result.uploaded++;
			}
		} catch (error) {
			log.warn(`Sending bills in bulk stopped at ${done} of ${rows.length}`, error);
			result.stopped = true;
			return;
		}
	}
};

/** Bills the server holds: how far is it? Returns how many it is still to save. */
export const checkBillsOnServer = async () => {
	const held = await db.invoice_queue
		.filter((inv) => !inv.synced && !inv.superseded && Boolean(inv.on_server))
		.toArray();
	if (held.length && !isOffline()) {
		// The server takes the oldest first
		held.sort((a, b) => a.timestamp - b.timestamp);
		const rows = held.slice(0, SYNC_CONFIG.STATUS_CHECK);
		const states = await call("pos_next.api.offline_bills.status", {
			offline_ids: JSON.stringify(rows.map((row) => row.offline_id)),
		});
		for (const row of rows) {
			const state = states?.[row.offline_id];
			const known = row.on_server === "failed" ? "Failed" : "Queued";
			// Not changed here while the answer was on its way
			const now = await db.invoice_queue.get(row.id);
			if (!state || state.status === known || now?.on_server !== row.on_server) continue;
			await applyServerState(row, state);
		}
	}
	return db.invoice_queue
		.filter((inv) => !inv.synced && !inv.superseded && inv.on_server === "queued")
		.count();
};

/** Bills that only this counter has: the shift cannot be closed without them. */
export const countBillsOnlyHere = () =>
	db.invoice_queue.filter((inv) => !inv.synced && !inv.superseded && !inv.on_server).count();

/** One tab of this browser at a time (they share the queue). Browsers without locks: the server de-duplicates. */
const onlyThisTab = async (fn) => {
	if (!globalThis.navigator?.locks) return fn();
	return navigator.locks.request("pos_next_invoice_sync", { ifAvailable: true }, (lock) =>
		lock ? fn() : emptyResult()
	);
};

/**
 * Sync all pending offline invoices to server, one after the other in the order they were made.
 * Uses a mutex to ensure only one sync operation runs at a time.
 * Concurrent callers will wait for the ongoing sync and receive its result.
 *
 * @param {Object} [options]
 * @param {boolean} [options.skipFailed] - leave out bills the server refused MAX_RETRY_COUNT times
 * @param {boolean} [options.bulk] - many bills may go in packets (POS Settings)
 * @param {boolean} [options.handOver] - send them all in packets, however few and even if refused before
 * @param {Function} [options.onProgress] - called with { done, total }
 * @returns {Promise<{success: number, failed: number, skipped: number, errors: Array, stopped: boolean}>}
 */
export const syncOfflineInvoices = async ({
	skipFailed = false,
	bulk = false,
	handOver = false,
	onProgress = null,
} = {}) => {
	if (isOffline()) {
		log.debug("Cannot sync while offline");
		return emptyResult();
	}

	const run = async () => {
		// Customers added offline first: their bills need the real customer
		await syncOfflineCustomers();
		let pendingInvoices = (await getOfflineInvoices()).filter(
			(inv) => !(skipFailed && inv.sync_failed)
		);
		const result = emptyResult();
		if (!pendingInvoices.length) return result;

		if (bulk) {
			const rows = pendingInvoices.filter((inv) => inv.offline_id && (handOver || !inv.sync_failed));
			if (handOver || rows.length >= SYNC_CONFIG.BULK_FROM) {
				await uploadBills(rows, result, onProgress);
				if (result.stopped || handOver) return result;
				pendingInvoices = pendingInvoices.filter((inv) => !rows.includes(inv));
			}
		}

		const total = pendingInvoices.length;
		log.info(`Starting sync of ${total} invoice(s)`);

		for (let done = 0; done < total; done++) {
			onProgress?.({ done, total });
			if (isOffline()) {
				result.stopped = true;
				break;
			}
			// Read again: it may have been edited or deleted since the run began
			const invoice = await db.invoice_queue.get(pendingInvoices[done].id);
			if (!invoice || invoice.synced || invoice.superseded) continue;
			if (billBeingEdited() && invoice.offline_id === billBeingEdited()) continue;

			try {
				const syncResult = await syncInvoiceToServer(invoice);

				if (syncResult.status === "success") {
					result.success++;
				} else if (syncResult.status === "skipped") {
					result.skipped++;
				}
			} catch (error) {
				log.error("Failed to sync invoice", { id: invoice.id, error });

				// Check for duplicate error from server
				const { isDuplicate, invoiceName } = checkDuplicateError(error);
				if (isDuplicate) {
					await markInvoiceSynced(
						invoice.id,
						invoiceName,
						invoice.offline_id || invoice.data?.offline_id
					);
					log.debug("Invoice is duplicate, marked as synced", { id: invoice.id });
					result.skipped++;
					continue;
				}

				if (stopsSync(error)) {
					log.warn(`Sync stopped at ${done} of ${total}: no usable answer from the server`);
					result.stopped = true;
					break;
				}

				// Nothing wrong with the bill, the database was busy: it stays in the queue for the next run
				if (isTransientDbError(error) || isSyncInProgressError(error)) {
					result.stopped = true;
					continue;
				}

				// Handle genuine failure
				result.errors.push({
					invoiceId: invoice.id,
					offlineId: invoice.offline_id,
					customer: invoice.data?.customer || "Walk-in Customer",
					error,
				});

				await handleSyncFailure(invoice, syncErrorText(error));
				result.failed++;
			}
			await sleep(SYNC_CONFIG.PAUSE_BETWEEN_BILLS_MS);
		}

		// Cleanup old synced invoices
		await cleanupSyncedInvoices();

		log.info("Sync completed", {
			success: result.success,
			skipped: result.skipped,
			failed: result.failed,
			stopped: result.stopped,
		});

		return result;
	};

	return await syncMutex.withLock(() => onlyThisTab(run), log.debug.bind(log));
};

/**
 * Clean up synced invoices older than configured days
 */
const cleanupSyncedInvoices = async () => {
	const cutoff = Date.now() - SYNC_CONFIG.CLEANUP_AGE_DAYS * 24 * 60 * 60 * 1000;
	await db.invoice_queue.filter((inv) => inv.synced && inv.timestamp < cutoff).delete();
};

// ============================================================================
// LOCAL STOCK OPERATIONS
// ============================================================================

/**
 * Update local stock after invoice
 * @param {Array} items - Invoice items
 */
export const updateLocalStock = async (items) => {
	if (!items?.length) return;

	try {
		for (const item of items) {
			if (!item.item_code || !item.warehouse) continue;

			const currentStock = await db.stock.get({
				item_code: item.item_code,
				warehouse: item.warehouse,
			});

			const qty = item.quantity || item.qty || 0;
			const newQty = (currentStock?.qty || 0) - qty;

			await db.stock.put({
				item_code: item.item_code,
				warehouse: item.warehouse,
				qty: newQty,
				updated_at: Date.now(),
			});
		}
	} catch (error) {
		log.error("Failed to update local stock", error);
	}
};

/**
 * Get local stock for an item
 * @param {string} itemCode - Item code
 * @param {string} warehouse - Warehouse
 * @returns {Promise<number>}
 */
export const getLocalStock = async (itemCode, warehouse) => {
	try {
		const stock = await db.stock.get({ item_code: itemCode, warehouse });
		return stock?.qty || 0;
	} catch (error) {
		log.error("Failed to get local stock", { item_code: itemCode, warehouse, error });
		return 0;
	}
};

// ============================================================================
// OFFLINE PAYMENT OPERATIONS
// ============================================================================

/**
 * Save payment to offline queue
 * @param {Object} paymentData - Payment data
 * @returns {Promise<boolean>}
 */
export const saveOfflinePayment = async (paymentData) => {
	const cleanData = JSON.parse(JSON.stringify(paymentData));

	await db.payment_queue.add({
		data: cleanData,
		timestamp: Date.now(),
		synced: false,
		retry_count: 0,
	});

	log.info("Payment saved to offline queue");
	return true;
};

// ============================================================================
// INVOICE HISTORY CACHE OPERATIONS
// ============================================================================

/**
 * Cache invoice history for offline viewing
 * @param {Array} invoices - Array of invoice objects
 * @param {string} posProfile - POS Profile name
 * @returns {Promise<boolean>}
 */
export const cacheInvoiceHistory = async (invoices, posProfile) => {
	if (!invoices || invoices.length === 0) return false;

	try {
		// Clean data and add pos_profile for filtering
		const invoicesToCache = invoices.map((invoice) => ({
			...JSON.parse(JSON.stringify(invoice)),
			pos_profile: posProfile,
			cached_at: Date.now(),
		}));

		await db.invoice_history.bulkPut(invoicesToCache);
		log.info(`Cached ${invoices.length} invoices for offline viewing`);
		return true;
	} catch (error) {
		log.error("Failed to cache invoice history", error);
		return false;
	}
};

/**
 * Get cached invoice history for offline viewing
 * @param {string} posProfile - POS Profile name (optional filter)
 * @param {Object} options - Query options
 * @param {number} options.limit - Max number of invoices to return
 * @param {string} options.customer - Filter by customer name
 * @param {string} options.fromDate - Filter by posting_date >= fromDate
 * @param {string} options.toDate - Filter by posting_date <= toDate
 * @returns {Promise<Array>}
 */
export const getCachedInvoiceHistory = async (posProfile, options = {}) => {
	try {
		const { limit = 100, customer, fromDate, toDate } = options;

		let query = db.invoice_history;

		// Filter by POS profile if provided
		if (posProfile) {
			query = query.where("pos_profile").equals(posProfile);
		}

		let invoices = await query.toArray();

		// Apply additional filters
		if (customer) {
			invoices = invoices.filter((inv) =>
				inv.customer?.toLowerCase().includes(customer.toLowerCase())
			);
		}

		if (fromDate) {
			invoices = invoices.filter((inv) => inv.posting_date >= fromDate);
		}

		if (toDate) {
			invoices = invoices.filter((inv) => inv.posting_date <= toDate);
		}

		// Sort by posting_date descending (newest first)
		invoices.sort((a, b) => {
			const dateA = new Date(b.posting_date + " " + (b.posting_time || "00:00:00"));
			const dateB = new Date(a.posting_date + " " + (a.posting_time || "00:00:00"));
			return dateA - dateB;
		});

		return invoices.slice(0, limit);
	} catch (error) {
		log.error("Failed to get cached invoice history", error);
		return [];
	}
};

/**
 * Clear cached invoice history
 * @param {string} posProfile - Optional POS Profile to clear (clears all if not provided)
 * @returns {Promise<boolean>}
 */
export const clearInvoiceHistoryCache = async (posProfile) => {
	try {
		if (posProfile) {
			await db.invoice_history.where("pos_profile").equals(posProfile).delete();
		} else {
			await db.invoice_history.clear();
		}
		log.info("Invoice history cache cleared");
		return true;
	} catch (error) {
		log.error("Failed to clear invoice history cache", error);
		return false;
	}
};

// ============================================================================
// UNPAID INVOICES CACHE OPERATIONS
// ============================================================================

/**
 * Cache unpaid invoices for offline viewing
 * @param {Array} invoices - Array of unpaid invoice objects
 * @param {string} posProfile - POS Profile name
 * @returns {Promise<boolean>}
 */
export const cacheUnpaidInvoices = async (invoices, posProfile) => {
	if (!invoices || invoices.length === 0) {
		// Clear existing cache if no invoices
		try {
			await db.unpaid_invoices.where("pos_profile").equals(posProfile).delete();
		} catch (e) {
			// Ignore errors on clear
		}
		return true;
	}

	try {
		// Clean data and add pos_profile for filtering
		const invoicesToCache = invoices.map((invoice) => ({
			...JSON.parse(JSON.stringify(invoice)),
			pos_profile: posProfile,
			cached_at: Date.now(),
		}));

		// Clear existing cache for this profile first
		await db.unpaid_invoices.where("pos_profile").equals(posProfile).delete();

		// Add new data
		await db.unpaid_invoices.bulkPut(invoicesToCache);
		log.info(`Cached ${invoices.length} unpaid invoices for offline viewing`);
		return true;
	} catch (error) {
		log.error("Failed to cache unpaid invoices", error);
		return false;
	}
};

/**
 * Get cached unpaid invoices for offline viewing
 * @param {string} posProfile - POS Profile name
 * @param {Object} options - Query options
 * @param {number} options.limit - Max number of invoices to return
 * @returns {Promise<Array>}
 */
export const getCachedUnpaidInvoices = async (posProfile, options = {}) => {
	try {
		const { limit = 100 } = options;

		if (!posProfile) {
			return [];
		}

		let invoices = await db.unpaid_invoices.where("pos_profile").equals(posProfile).toArray();

		// Sort by outstanding_amount descending (highest first)
		invoices.sort((a, b) => {
			const amountA = parseFloat(b.outstanding_amount || 0);
			const amountB = parseFloat(a.outstanding_amount || 0);
			return amountA - amountB;
		});

		return invoices.slice(0, limit);
	} catch (error) {
		log.error("Failed to get cached unpaid invoices", error);
		return [];
	}
};

/**
 * Cache unpaid invoice summary for offline viewing
 * @param {Object} summary - Summary object with count, total_outstanding, total_paid
 * @param {string} posProfile - POS Profile name
 * @returns {Promise<boolean>}
 */
export const cacheUnpaidSummary = async (summary, posProfile) => {
	try {
		await db.settings.put({
			key: `unpaid_summary_${posProfile}`,
			value: {
				...summary,
				cached_at: Date.now(),
			},
		});
		log.debug("Cached unpaid invoice summary");
		return true;
	} catch (error) {
		log.error("Failed to cache unpaid summary", error);
		return false;
	}
};

/**
 * Get cached unpaid invoice summary
 * @param {string} posProfile - POS Profile name
 * @returns {Promise<Object>}
 */
export const getCachedUnpaidSummary = async (posProfile) => {
	try {
		const result = await db.settings.get(`unpaid_summary_${posProfile}`);
		return result?.value || { count: 0, total_outstanding: 0, total_paid: 0 };
	} catch (error) {
		log.error("Failed to get cached unpaid summary", error);
		return { count: 0, total_outstanding: 0, total_paid: 0 };
	}
};
