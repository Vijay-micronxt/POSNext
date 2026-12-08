/**
 * @fileoverview What a counter needs to keep taking returns, credit sales and new customers
 * while it has no connection.
 *
 * - Return pack: recent bills with what is left to return on each row (same figures as
 *   prepare_return_invoice), so a return can be made against a bill offline.
 * - Credit pack: each customer's balance, credit sources and credit limit, so a credit sale or a
 *   payment from customer credit can be taken offline.
 * - Offline customers: customers added at the counter offline, kept under a temporary id until
 *   they are made on the server (before the bills that use them sync).
 *
 * Bills still waiting in the offline queue are counted against both packs, so the same row is not
 * returned twice and the same credit is not spent twice. Everything is checked again at sync.
 */

import { call } from "@/utils/apiWrapper";
import { logger } from "@/utils/logger";
import { db, getSetting, setSetting } from "./db";
import { offlineState } from "./offlineState";
import { generateUUID, offlineReceiptNo } from "./uuid";

const log = logger.create("CounterData");

export const OFFLINE_CUSTOMER_PREFIX = "pos_offline_cust_";
const OFFLINE_CUSTOMERS_KEY = "pos_next_offline_customers";
const MADE_CUSTOMERS_KEY = "pos_next_offline_customers_made";
const returnKey = (profile) => `return_pack_${profile}`;
const creditKey = (profile) => `credit_pack_${profile}`;

export const isOfflineCustomer = (name) =>
	typeof name === "string" && name.startsWith(OFFLINE_CUSTOMER_PREFIX);

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

async function pendingBills() {
	try {
		return await db.invoice_queue.filter((inv) => !inv.synced && !inv.superseded).toArray();
	} catch (error) {
		log.warn("Could not read pending offline bills", error);
		return [];
	}
}

// ---------------------------------------------------------------------------------- downloads

/** Download both packs again. Quiet: a failure keeps the saved ones. */
export async function refreshCounterData(posProfile, posOpeningShift) {
	if (!posProfile || offlineState.isOffline) return;
	await Promise.allSettled([
		call("pos_next.api.invoices.get_offline_return_pack", {
			pos_profile: posProfile,
			pos_opening_shift: posOpeningShift || null,
		}).then((pack) => pack && setSetting(returnKey(posProfile), pack)),
		call("pos_next.api.credit_sales.get_offline_credit_pack", { pos_profile: posProfile }).then(
			(pack) => pack && setSetting(creditKey(posProfile), pack)
		),
	]).then((results) => {
		for (const r of results) {
			if (r.status === "rejected") log.warn("Could not save counter data for offline use", r.reason);
		}
	});
}

let refreshTimer = null;
let unsubscribe = null;
/** Keep the packs fresh while the counter is online: every 10 minutes and after it reconnects. */
export function watchCounterData(posProfile, posOpeningShift) {
	clearInterval(refreshTimer);
	unsubscribe?.();
	refreshCounterData(posProfile, posOpeningShift);
	refreshTimer = setInterval(() => refreshCounterData(posProfile, posOpeningShift), 10 * 60 * 1000);
	let wasOffline = offlineState.isOffline;
	unsubscribe = offlineState.subscribe((state) => {
		// After the offline bills had time to sync, so their returns and credit are counted
		if (wasOffline && !state.isOffline) {
			setTimeout(() => refreshCounterData(posProfile, posOpeningShift), 15000);
		}
		wasOffline = state.isOffline;
	});
}

// ---------------------------------------------------------------------------------- returns

/** Bills of the saved pack still open for a return, newest first. */
export async function offlineReturnableBills(posProfile, term = "") {
	const pack = await getSetting(returnKey(posProfile));
	if (!pack?.invoices) return { bills: [], builtAt: null };
	const returned = await pendingReturnedQty();
	const needle = String(term || "").trim().toLowerCase();
	const bills = [];
	for (const inv of Object.values(pack.invoices)) {
		const left = inv.items.some(
			(it) => it.remaining_qty - (returned[it.sales_invoice_item] || 0) > 0
		);
		if (!left) continue;
		if (
			needle &&
			!inv.name.toLowerCase().includes(needle) &&
			!offlineReceiptNo(inv.offline_id).toLowerCase().includes(needle) &&
			!String(inv.customer_name || "").toLowerCase().includes(needle) &&
			!String(inv.customer || "").toLowerCase().includes(needle) &&
			!String(inv.contact_mobile || "").toLowerCase().includes(needle)
		)
			continue;
		bills.push({
			name: inv.name,
			receipt_no: offlineReceiptNo(inv.offline_id),
			customer: inv.customer,
			customer_name: inv.customer_name,
			contact_mobile: inv.contact_mobile,
			posting_date: inv.posting_date,
			grand_total: inv.grand_total,
			status: inv.status,
		});
	}
	bills.sort((a, b) => (a.posting_date < b.posting_date ? 1 : a.posting_date > b.posting_date ? -1 : 0));
	return { bills, builtAt: pack.built_at, days: pack.days };
}

/** Quantity of each sold row already taken back on returns waiting in the offline queue. */
async function pendingReturnedQty() {
	const out = {};
	for (const inv of await pendingBills()) {
		if (!inv.data?.is_return || !inv.data?.return_against) continue;
		for (const it of inv.data.items || []) {
			if (!it.sales_invoice_item) continue;
			out[it.sales_invoice_item] = (out[it.sales_invoice_item] || 0) + Math.abs(Number(it.qty) || 0);
		}
	}
	return out;
}

/**
 * The bill in the shape prepare_return_invoice gives it, from the saved pack.
 * Throws a message the cashier can act on when the bill is not there.
 */
export async function prepareOfflineReturn(posProfile, invoiceName) {
	const pack = await getSetting(returnKey(posProfile));
	let inv = pack?.invoices?.[invoiceName];
	if (!inv && pack?.invoices && invoiceName) {
		// Part of the number typed (e.g. "00080"): use it when exactly one bill matches
		const term = String(invoiceName).trim().toLowerCase();
		const hits = Object.keys(pack.invoices).filter(
			(n) =>
				n.toLowerCase().includes(term) ||
				offlineReceiptNo(pack.invoices[n].offline_id).toLowerCase() === term
		);
		if (hits.length === 1) inv = pack.invoices[hits[0]];
	}
	if (!inv) {
		const days = pack?.days ? __(" from the last {0} days", [pack.days]) : "";
		throw new Error(
			__(
				"Bill {0} is not in the list this counter saved{1}, so it cannot be returned offline. A bill made in the last few minutes may not be in it yet. Connect to return it.",
				[invoiceName, days]
			)
		);
	}
	const returned = await pendingReturnedQty();
	const items = inv.items
		.map((it) => {
			const pending = returned[it.sales_invoice_item] || 0;
			const remaining = it.remaining_qty - pending;
			if (remaining <= 0) return null;
			return {
				...it,
				already_returned: it.already_returned + pending,
				remaining_qty: remaining,
				qty: -remaining,
				amount: round2(it.rate * -remaining),
			};
		})
		.filter(Boolean);
	if (!items.length) {
		throw new Error(
			__("All items of {0} are already returned. A return of it is waiting to sync on this counter.", [
				inv.name,
			])
		);
	}
	return {
		doctype: "Sales Invoice",
		is_return: 1,
		is_offline: true,
		return_against: inv.name,
		customer: inv.customer,
		customer_name: inv.customer_name,
		company: inv.company,
		pos_profile: inv.pos_profile,
		sales_team: inv.sales_team || [],
		items,
		_original_invoice: {
			name: inv.name,
			grand_total: inv.grand_total,
			paid_amount: inv.paid_amount,
			outstanding_amount: inv.outstanding_amount,
			customer: inv.customer,
			customer_name: inv.customer_name,
			posting_date: inv.posting_date,
			payments: inv.payments || [],
			net_total: inv.net_total,
			total_taxes_and_charges: inv.total_taxes_and_charges,
		},
	};
}

// ---------------------------------------------------------------------------------- credit

/**
 * A customer's balance and credit sources from the saved pack, less what bills waiting in the
 * offline queue already used or put on account. Same shapes as get_customer_balance and
 * get_available_credit, plus credit_limit and built_at.
 */
export async function offlineCustomerCredit(posProfile, customer) {
	const pack = await getSetting(creditKey(posProfile));
	const saved = pack?.customers?.[customer];
	const limit = saved?.credit_limit || pack?.limits?.[customer]?.[0] || 0;
	// What ERPNext counts against the limit when the pack was made (orders, delivery notes too)
	const limitBase = saved?.limit_outstanding ?? pack?.limits?.[customer]?.[2] ?? null;
	let addedOffline = 0;
	const credit = (saved?.credit || []).map((c) => ({ ...c }));
	let outstanding = saved?.total_outstanding || 0;

	for (const inv of await pendingBills()) {
		const d = inv.data || {};
		if (d.customer !== customer || d.is_return) continue;
		for (const used of d.customer_credit_dict || []) {
			const src = credit.find((c) => c.type === used.type && c.credit_origin === used.credit_origin);
			if (src) src.available_credit = round2(src.available_credit - (used.credit_to_redeem || 0));
		}
		const paid = (d.payments || []).reduce((s, p) => s + (Number(p.amount) || 0), 0);
		const due = (Number(d.grand_total) || 0) - paid - (Number(d.redeemed_customer_credit) || 0) -
			(Number(d.write_off_amount) || 0) + (Number(d.change_amount) || 0);
		if (due > 0.01) {
			outstanding += due;
			addedOffline += due;
		}
	}
	const sources = credit.filter((c) => c.available_credit > 0.01);
	// Credit from returns only, as in get_customer_balance (advances can be redeemed but are not in it)
	const totalCredit = round2(
		sources.filter((c) => c.type === "Invoice").reduce((s, c) => s + c.available_credit, 0)
	);
	return {
		known: Boolean(pack),
		built_at: pack?.built_at || null,
		credit_limit: limit,
		limit_outstanding: round2((limitBase ?? saved?.total_outstanding ?? 0) + addedOffline),
		balance: {
			total_outstanding: round2(outstanding),
			total_credit: totalCredit,
			net_balance: round2(outstanding - totalCredit),
		},
		credit: sources,
	};
}

/**
 * Why a credit sale of `amount` cannot be taken offline for this customer, or null.
 * The server checks the credit limit again when the bill syncs.
 */
export async function offlineCreditLimitProblem(posProfile, customer, amount) {
	if (!customer || !(amount > 0.01)) return null;
	const info = await offlineCustomerCredit(posProfile, customer);
	if (!(info.credit_limit > 0)) return null;
	const after = round2(info.limit_outstanding + amount);
	if (after <= info.credit_limit + 0.01) return null;
	return __(
		"Credit limit crossed: this customer would owe {0} against a limit of {1} (as saved {2}). Take payment or connect to check.",
		[after, info.credit_limit, String(info.built_at || "-").slice(0, 16)]
	);
}

// ---------------------------------------------------------------------------------- customers

/** Customers added offline that are not made on the server yet. */
export async function getOfflineCustomers() {
	return (await getSetting(OFFLINE_CUSTOMERS_KEY, [])) || [];
}

/** Add a customer with no connection. Returns it under a temporary id. */
export async function addOfflineCustomer(details) {
	const name = `${OFFLINE_CUSTOMER_PREFIX}${generateUUID()}`;
	const customer = {
		...details,
		name,
		customer_name: String(details.customer_name || "").trim(),
		mobile_no: String(details.mobile_no || "").trim(),
		is_offline: 1,
		created_at: Date.now(),
	};
	const list = await getOfflineCustomers();
	list.push(customer);
	await setSetting(OFFLINE_CUSTOMERS_KEY, list);
	return customer;
}

/** The details a bill needs to carry for a customer added offline. */
export async function offlineCustomerDetails(name) {
	if (!isOfflineCustomer(name)) return null;
	const found = (await getOfflineCustomers()).find((c) => c.name === name);
	if (!found) return null;
	const { is_offline, created_at, ...details } = found;
	return details;
}

/**
 * Make the customers added offline on the server, then put the real customer on the bills
 * waiting for them. Runs before the offline bills sync. Returns { temporary id: customer }.
 * A customer that fails stays in the list; its bills carry its details and the server makes it.
 */
export async function syncOfflineCustomers() {
	const list = await getOfflineCustomers();
	if (!list.length || offlineState.isOffline) return {};
	const made = {};
	const left = [];
	for (const c of list) {
		try {
			const { is_offline, created_at, name, ...details } = c;
			const doc = await call("pos_next.api.customers.create_offline_customer", {
				offline_id: name,
				customer: JSON.stringify(details),
				pos_profile: c.pos_profile || null,
				company: c.company || null,
			});
			if (doc?.name) made[name] = doc;
			else left.push(c);
		} catch (error) {
			log.warn(`Could not make offline customer ${c.customer_name}`, error);
			left.push(c);
		}
	}
	await setSetting(OFFLINE_CUSTOMERS_KEY, left);
	if (Object.keys(made).length) {
		const known = (await getSetting(MADE_CUSTOMERS_KEY, {})) || {};
		for (const [temp, doc] of Object.entries(made)) {
			known[temp] = { name: doc.name, customer_name: doc.customer_name, mobile_no: doc.mobile_no || "" };
		}
		await setSetting(MADE_CUSTOMERS_KEY, known);
		await renameCustomerOnBills(made);
	}
	return made;
}

/**
 * The real customer for a temporary id, making it now when needed (online only).
 * Returns null when it cannot be made yet.
 */
export async function resolveOfflineCustomer(temp) {
	if (!isOfflineCustomer(temp)) return null;
	const known = (await getSetting(MADE_CUSTOMERS_KEY, {})) || {};
	if (known[temp]) return known[temp];
	const made = await syncOfflineCustomers();
	return made[temp] || null;
}

async function renameCustomerOnBills(made) {
	try {
		const pending = await db.invoice_queue.filter((inv) => !inv.synced).toArray();
		for (const inv of pending) {
			const doc = made[inv.data?.customer];
			if (!doc) continue;
			const data = { ...inv.data, customer: doc.name };
			delete data.offline_customer;
			await db.invoice_queue.update(inv.id, { data });
		}
		for (const [temp, doc] of Object.entries(made)) {
			await db.customers.delete(temp);
			await db.customers.put({
				name: doc.name,
				customer_name: doc.customer_name,
				mobile_no: doc.mobile_no || "",
				email_id: doc.email_id || "",
				customer_group: doc.customer_group,
				territory: doc.territory,
			});
		}
	} catch (error) {
		log.error("Could not put the new customers on the offline bills", error);
	}
}
