/**
 * RFID counter mode (optional).
 *
 * Active only when the rfid_retail app is installed and the POS Profile is an
 * RFID counter there. Tray reads go to an RFID basket on the server; every
 * complete sellable unit (a single garment, or a set with all its pieces read)
 * is added to the normal POS cart - with its serial number, or as one more
 * unit of the item when the item has no serial numbers. Incomplete sets stay
 * in the tray panel and block payment. The server re-checks everything on submit.
 *
 * With no connection the counter keeps working "locally": tray reads are checked
 * against the tag list downloaded while online (rfid_retail offline_snapshot) and
 * the bill keeps the codes read. When it syncs, the server turns them into a basket
 * with the same checks; a piece no longer free to sell stops that bill.
 */

import { defineStore } from "pinia";
import { computed, ref, shallowRef, watch } from "vue";
import { call } from "@/utils/apiWrapper";
import { logger } from "@/utils/logger";
import { db, getSetting, setSetting } from "@/utils/offline/db";
import { offlineState } from "@/utils/offline/offlineState";
import { usePOSSyncStore } from "@/stores/posSync";

const log = logger.create("RFID");

export const usePosRfidStore = defineStore("posRfid", () => {
	const config = ref({ enabled: false });
	const profile = ref(null);
	const basket = ref(null);
	const lines = ref([]);
	const events = ref([]);
	const busy = ref(false);
	// item_code -> pieces approved on this basket to sell although their tag will not read
	const unread = ref({});
	// serial_no -> true once it has been pushed into the cart
	const inCart = ref(new Set());
	// Units on their way off the basket; never pushed back into the cart meanwhile.
	const removing = new Set();
	// Basket calls run one after another, so an older reply never overwrites a newer one
	// (two removals answering out of order brought a removed unit back into the cart).
	let queue = Promise.resolve();
	function serial(fn) {
		const run = queue.then(fn);
		queue = run.catch(() => {});
		return run;
	}

	// ---- offline (local) mode -------------------------------------------------------------
	// Tag list for this counter, downloaded while online. Kept in IndexedDB for a start with no connection.
	const snapshot = shallowRef(null);
	const local = ref(false);
	// Reads of the bill on screen while offline: { epc, serial_no, component, item_code }
	const localReads = ref([]);
	// "Tag will not read" pieces the cashier approved themselves while offline: { item_code, qty, reason, note }
	const localUnread = ref([]);
	// Approvals already on the server basket when the connection went (sent again by the server at sync)
	let carriedUnread = {};
	// The server basket of the bill on screen when the connection went
	let fromBasket = null;
	// Codes (and serials) already on an offline bill waiting to sync: never read onto another one
	let soldOffline = new Set();
	let snapshotTimer = null;
	const SNAPSHOT_EVERY_MS = 10 * 60 * 1000;
	const STALE_KEY = "pos_next_rfid_stale_baskets";
	const snapshotKey = () => `rfid_snapshot_${profile.value}`;

	const enabled = computed(() => !!config.value.enabled);
	const incomplete = computed(() => lines.value.filter((l) => !l.complete));
	const blocked = computed(() => enabled.value && incomplete.value.length > 0);
	const requireScan = computed(
		() => enabled.value && !!config.value.require_scan,
	);
	// Hand-picked RFID items checked against untagged stock (RFID Settings switch).
	const handPickCheck = computed(
		() => enabled.value && !!config.value.hand_pick_check,
	);
	// A piece whose tag is damaged or missing may be sold by hand, with a reason (RFID Settings switch).
	const unreadSale = computed(
		() => handPickCheck.value && !!config.value.unread_sale,
	);
	const unreadNeedsManager = computed(
		() => !!config.value.unread_needs_manager,
	);
	// self | pin | password | pin_or_password (who approves, and how)
	const unreadApproval = computed(
		() => config.value.unread_approval || (unreadNeedsManager.value ? "password" : "self"),
	);
	const unreadReasons = computed(
		() => config.value.unread_reasons || ["Tag Damaged", "Tag Missing"],
	);
	// The server can keep a held bill's basket (and the tags claimed on it) until the bill is resumed.
	const canHold = computed(() => enabled.value && !!config.value.hold);
	// Goods on approval: the customer takes the pieces unpaid on an Approval Note (RFID Settings switch)
	const goodsOnApproval = computed(
		() => enabled.value && !local.value && !!config.value.goods_on_approval,
	);
	// The counter can bill with no connection: its tag list has been downloaded.
	const offlineReady = computed(() => enabled.value && !!snapshot.value?.enabled);
	const snapshotAt = computed(() => snapshot.value?.built_at || null);
	// self | pin | password | pin_or_password (who approves giving goods on approval, and how)
	const goodsApproval = computed(() => config.value.goods_approval || "pin");

	function applyView(view) {
		basket.value = view.basket;
		lines.value = view.lines || [];
		unread.value = view.unread || {};
	}

	async function load(posProfile) {
		profile.value = posProfile;
		local.value = false;
		resetLocal();
		fromBasket = null;
		reset(false);
		snapshot.value = null;
		let fresh = null;
		if (!offlineState.isOffline) {
			try {
				fresh = (await call("pos_next.api.rfid.get_rfid_config", {
					pos_profile: posProfile,
				})) || { enabled: false };
			} catch (error) {
				log.warn("RFID config unavailable", error);
			}
		}
		const saved = await getSetting(snapshotKey(), null);
		if (fresh) {
			config.value = fresh;
			// RFID Settings "Bill at an RFID counter with no connection" switched off: no saved tag list
			const offlineOn = fresh.enabled && fresh.offline_billing !== 0;
			if (offlineOn && saved?.enabled) snapshot.value = saved;
			if (!offlineOn && saved) await setSetting(snapshotKey(), null);
		} else if (saved?.enabled) {
			// No connection: the counter keeps the RFID mode it had, reading against the saved tag list
			config.value = saved.config;
			snapshot.value = saved;
		} else {
			config.value = { enabled: false };
		}
		watchSnapshot();
		if (!enabled.value) return;
		await loadSoldOffline();
		if (!fresh) {
			enterLocal();
			return;
		}
		await releaseStale();
		await openBasket();
		refreshSnapshot();
	}

	// ---- offline (local) mode -------------------------------------------------------------

	/** Download the counter's tag list again. Quiet: a failure keeps the old list. */
	async function refreshSnapshot() {
		if (!enabled.value || !profile.value || offlineState.isOffline) return;
		try {
			const snap = await call("pos_next.api.rfid.get_offline_snapshot", {
				pos_profile: profile.value,
			});
			if (!snap?.enabled) {
				// offline billing switched off meanwhile: the old tag list must not be billed against
				if (snapshot.value) {
					snapshot.value = null;
					await setSetting(snapshotKey(), null);
				}
				return;
			}
			snap.set_pieces = {};
			for (const [component, [serialNo, role]] of Object.entries(snap.components || {})) {
				(snap.set_pieces[serialNo] ||= []).push({ component, role });
			}
			await setSetting(snapshotKey(), snap);
			snapshot.value = snap;
			await loadSoldOffline();
			log.info(`RFID tag list saved for offline billing: ${Object.keys(snap.tags || {}).length} tags`);
		} catch (error) {
			log.warn("Could not download the RFID tag list for offline billing", error);
		}
	}

	function watchSnapshot() {
		clearInterval(snapshotTimer);
		snapshotTimer = enabled.value ? setInterval(refreshSnapshot, SNAPSHOT_EVERY_MS) : null;
	}

	/** Codes on offline bills still waiting to sync, so they cannot be read onto another bill. */
	async function loadSoldOffline() {
		const sold = new Set();
		try {
			const pending = await db.invoice_queue.filter((inv) => !inv.synced && !inv.superseded).toArray();
			for (const inv of pending) {
				for (const code of inv.data?.rfid_offline?.codes || []) sold.add(code);
				for (const s of inv.data?.rfid_offline?.serials || []) sold.add(s);
			}
		} catch (error) {
			log.warn("Could not read pending offline bills", error);
		}
		soldOffline = sold;
	}

	function normalize(code) {
		return String(code || "").trim().toUpperCase();
	}

	/** One code against the saved tag list: { read } or { error } / { warning }. */
	function resolveLocal(code) {
		const snap = snapshot.value || {};
		const at = snap.built_at ? String(snap.built_at).slice(0, 16) : "-";
		if (soldOffline.has(code)) {
			return { error: __("{0} is already on an offline bill waiting to sync.", [code]) };
		}
		const tag = snap.tags?.[code];
		if (tag) {
			const [itemCode, serialNo, component] = tag;
			if (serialNo && soldOffline.has(serialNo)) {
				return { error: __("{0} is already on an offline bill waiting to sync.", [serialNo]) };
			}
			return { read: { epc: code, item_code: itemCode, serial_no: serialNo || null, component: component || null } };
		}
		const comp = snap.components?.[code];
		const unit = comp ? snap.serials?.[comp[0]] : snap.serials?.[code];
		if (unit) {
			const serialNo = comp ? comp[0] : code;
			if (!comp && unit[1]) {
				return { warning: __("{0} is a set label. Scan each piece (tag or piece label) instead.", [code]) };
			}
			if (!config.value.allow_label_fallback) {
				return { error: __("{0} is a printed label. Label fallback is switched off; read the RFID tag.", [code]) };
			}
			if (soldOffline.has(serialNo)) {
				return { error: __("{0} is already on an offline bill waiting to sync.", [serialNo]) };
			}
			return { read: { epc: code, item_code: unit[0], serial_no: serialNo, component: comp ? code : null } };
		}
		return {
			error: __(
				"{0} is not in this counter's offline tag list (saved {1}). It may be sold, moved or tagged after that.",
				[code, at],
			),
		};
	}

	/** Tray lines from the local reads, same shape as the server's basket view. */
	function buildLocalLines() {
		const snap = snapshot.value || {};
		const units = new Map();
		for (const r of localReads.value) {
			if (r.serial_no) {
				const u = units.get(r.serial_no) || { serial_no: r.serial_no, item_code: r.item_code, seen: new Set(), epcs: [] };
				u.seen.add(r.component || r.serial_no);
				u.epcs.push(r.epc);
				units.set(r.serial_no, u);
			} else {
				units.set(r.epc, { serial_no: null, item_code: r.item_code, epcs: [r.epc] });
			}
		}
		const out = [];
		for (const [key, u] of units) {
			if (!u.serial_no) {
				out.push({ key, serial_no: null, epc: key, epcs: u.epcs, item_code: u.item_code,
					item_name: snap.items?.[u.item_code] || u.item_code, is_set: 0, pieces: [], complete: true, rate: 0 });
				continue;
			}
			const isSet = snap.serials?.[key]?.[1] ? 1 : 0;
			const pieces = isSet
				? (snap.set_pieces?.[key] || []).map((p) => ({ ...p, verified: u.seen.has(p.component) }))
				: [];
			out.push({ key, serial_no: key, epcs: u.epcs, item_code: u.item_code,
				item_name: snap.items?.[u.item_code] || u.item_code, is_set: isSet, pieces,
				complete: pieces.every((p) => p.verified), rate: 0 });
		}
		return out;
	}

	function localUnreadMap() {
		const out = { ...carriedUnread };
		for (const r of localUnread.value) out[r.item_code] = (out[r.item_code] || 0) + r.qty;
		return out;
	}

	function applyLocal() {
		lines.value = buildLocalLines();
		unread.value = localUnreadMap();
	}

	function resetLocal() {
		localReads.value = [];
		localUnread.value = [];
		carriedUnread = {};
	}

	function readStale() {
		try {
			return JSON.parse(localStorage.getItem(STALE_KEY) || "[]");
		} catch {
			return [];
		}
	}

	function writeStale(list) {
		try {
			localStorage.setItem(STALE_KEY, JSON.stringify([...new Set(list)]));
		} catch {
			// private window: the server releases the pieces when the offline bill syncs
		}
	}

	/** A server basket the counter left behind offline (bill sold, held or cleared meanwhile). */
	function markStale(name) {
		if (name) writeStale([...readStale(), name]);
	}

	/** Back online: close the baskets left behind, so their pieces are free and none comes back. */
	async function releaseStale() {
		const left = [];
		for (const name of readStale()) {
			try {
				await call("rfid_retail.api.pos.cancel_basket", { basket: name });
			} catch (error) {
				// gone, someone else's or no connection after all: keep only the last kind for later
				if (offlineState.isOffline) left.push(name);
				else log.warn("Could not close basket left offline", name, error);
			}
		}
		writeStale(left);
	}

	/** Connection lost: carry the bill on screen over to local reads. */
	function enterLocal() {
		if (!enabled.value || local.value) return;
		const snap = snapshot.value || {};
		const carried = [];
		for (const line of lines.value) {
			const verified = (line.pieces || []).filter((p) => p.verified);
			lineCodes(line).forEach((code, i) => {
				const known = snap.tags?.[code];
				carried.push({
					epc: code,
					item_code: line.item_code,
					serial_no: line.serial_no || null,
					component: line.serial_no ? known?.[2] || verified[i]?.component || null : null,
				});
			});
		}
		fromBasket = basket.value || fromBasket;
		carriedUnread = { ...(unread.value || {}) };
		basket.value = null;
		localReads.value = carried;
		localUnread.value = [];
		local.value = true;
		events.value = [];
		applyLocal();
		log.info("RFID counter working offline", { carried: carried.length, fromBasket });
	}

	/** Connection back: the bill on screen goes onto a server basket again (its own, when it still can). */
	async function leaveLocal() {
		if (!local.value) return;
		await serial(async () => {
			if (!local.value) return;
			const codes = localReads.value.map((r) => r.epc);
			const selfApproved = [...localUnread.value];
			const keys = [...inCart.value];
			const previous = fromBasket;
			local.value = false;
			fromBasket = null;
			resetLocal();
			await releaseStale();
			let view = null;
			if (previous) {
				try {
					const old = await call("rfid_retail.api.pos.basket_view", { basket: previous });
					if (old?.status === "Open" && !old.held) view = old;
				} catch (error) {
					log.warn("Basket from before the connection went is gone", error);
				}
			}
			if (!view) {
				view = await call("rfid_retail.api.pos.open_basket", {
					pos_profile: profile.value,
					device: config.value.device || null,
				});
			}
			const have = new Set((view.lines || []).flatMap(lineCodes));
			const missing = codes.filter((c) => !have.has(c));
			let readEvents = [];
			if (missing.length) {
				view = await call("rfid_retail.api.pos.scan", { basket: view.basket, codes: missing, source: "RFID" });
				readEvents = view.events || [];
			}
			// Same tick as the lines: the tray must not push units already in the cart a second time.
			const onTray = new Set((view.lines || []).map(keyOf));
			inCart.value = new Set(keys.filter((k) => onTray.has(k)));
			applyView(view);
			events.value = readEvents;
			for (const row of selfApproved) {
				try {
					const res = await call("rfid_retail.api.pos.approve_unread", {
						basket: basket.value,
						item_code: row.item_code,
						qty: row.qty,
						reason: row.reason,
						note: row.note || null,
					});
					unread.value = res.unread || {};
				} catch (error) {
					events.value = [...events.value, { code: row.item_code, level: "error",
						message: error?.messages?.[0] || error?.message || __("Approval for {0} has to be given again.", [row.item_code]) }];
				}
			}
		});
		refreshSnapshot();
	}

	const syncStore = usePOSSyncStore();
	watch(
		() => syncStore.isOffline,
		(isOffline) => {
			if (!enabled.value) return;
			if (isOffline) enterLocal();
			else leaveLocal().catch((error) => log.error("Could not put the bill back on a basket", error));
		},
	);

	/** Same answer as rfid_retail manual_add_check, from the saved list while offline. */
	async function manualAddCheck(itemCode) {
		if (!local.value) {
			return call("rfid_retail.api.pos.manual_add_check", {
				item_code: itemCode,
				pos_profile: profile.value,
			});
		}
		const [tagged, untagged] = snapshot.value?.hand_pick?.[itemCode] || [0, 0];
		return {
			warn: !!(tagged && untagged),
			tagged,
			untagged,
			block: !!(tagged && !untagged),
			warehouse: snapshot.value?.warehouse,
		};
	}

	/** What an offline bill has to carry so the server can build its basket at sync. */
	function offlineExtras() {
		if (!enabled.value || !local.value) return {};
		const codes = localReads.value.map((r) => r.epc);
		if (!codes.length && !localUnread.value.length && !fromBasket) return {};
		return {
			rfid_offline: {
				codes,
				serials: [...new Set(localReads.value.map((r) => r.serial_no).filter(Boolean))],
				keys: [...new Set(localReads.value.map((r) => r.serial_no || r.epc))],
				unread: localUnread.value.map((r) => ({ ...r })),
				from_basket: fromBasket,
			},
		};
	}

	/** An offline bill is opened again for editing: its pieces may be read onto the edited bill. */
	function releaseOfflineCodes(reads) {
		for (const code of reads?.codes || []) soldOffline.delete(code);
		for (const s of reads?.serials || []) soldOffline.delete(s);
	}

	/** Offline bill saved: its pieces cannot go on another bill, and the next bill starts empty. */
	function finishOfflineSale(extras) {
		const reads = extras?.rfid_offline;
		for (const code of reads?.codes || []) soldOffline.add(code);
		for (const s of reads?.serials || []) soldOffline.add(s);
		if (fromBasket) markStale(fromBasket);
		fromBasket = null;
		inCart.value = new Set();
		resetLocal();
		events.value = [];
		applyLocal();
	}

	async function openBasket() {
		if (local.value) return;
		applyView(
			await call("rfid_retail.api.pos.open_basket", {
				pos_profile: profile.value,
				device: config.value.device || null,
			}),
		);
		// Units already on a resumed basket are not in this fresh cart yet.
		inCart.value = new Set();
	}

	async function scan(codes, source = "RFID") {
		if (!enabled.value || !codes.length) return null;
		busy.value = true;
		try {
			return await serial(async () => {
				if (local.value) return scanLocal(codes);
				if (!basket.value) await openBasket();
				const view = await call("rfid_retail.api.pos.scan", {
					basket: basket.value,
					codes,
					source,
				});
				applyView(view);
				events.value = view.events || [];
				return view;
			});
		} finally {
			busy.value = false;
		}
	}

	function scanLocal(codes) {
		const have = new Set(localReads.value.map((r) => r.epc));
		const found = [];
		for (const raw of codes) {
			const code = normalize(raw);
			if (!code || have.has(code)) continue;
			const res = resolveLocal(code);
			if (res.read) {
				localReads.value.push(res.read);
				have.add(code);
			} else {
				found.push({ code, level: res.error ? "error" : "warning", message: res.error || res.warning });
			}
		}
		applyLocal();
		events.value = found;
		return { lines: lines.value, events: found };
	}

	/** key = the unit's serial, or the tag itself for an item without serial numbers. */
	async function removeUnit(key) {
		if (local.value) {
			localReads.value = localReads.value.filter((r) => (r.serial_no || r.epc) !== key);
			inCart.value.delete(key);
			applyLocal();
			return;
		}
		if (!basket.value || removing.has(key)) return;
		removing.add(key);
		try {
			await serial(async () => {
				if (!basket.value) return;
				applyView(
					await call("rfid_retail.api.pos.remove_unit", {
						basket: basket.value,
						key,
					}),
				);
				inCart.value.delete(key);
			});
		} finally {
			removing.delete(key);
		}
	}

	/** Pieces approved as "tag will not read" left the bill: drop that many approvals (all without qty). */
	async function dropUnread(itemCode, qty = null) {
		if (local.value) {
			let left = qty == null ? Infinity : qty;
			const rows = [...localUnread.value];
			for (let i = rows.length - 1; i >= 0 && left > 0; i--) {
				if (rows[i].item_code !== itemCode) continue;
				const take = Math.min(rows[i].qty, left);
				rows[i] = { ...rows[i], qty: rows[i].qty - take };
				left -= take;
			}
			localUnread.value = rows.filter((r) => r.qty > 0);
			if (left > 0 && carriedUnread[itemCode]) {
				carriedUnread[itemCode] = Math.max(carriedUnread[itemCode] - left, 0);
			}
			applyLocal();
			return;
		}
		if (!basket.value || !(unread.value[itemCode] > 0)) return;
		await serial(async () => {
			if (!basket.value) return;
			applyView(
				await call("rfid_retail.api.pos.drop_unread", {
					basket: basket.value,
					item_code: itemCode,
					qty,
				}),
			);
		});
	}

	/** Approve pieces of an item whose tag will not read; throws with the server's message when refused. */
	async function approveUnread({ itemCode, qty = 1, reason, note, manager, password }) {
		if (local.value) return approveUnreadLocal({ itemCode, qty, reason, note });
		return serial(async () => {
			if (!basket.value) await openBasket();
			const res = await call("rfid_retail.api.pos.approve_unread", {
				basket: basket.value,
				item_code: itemCode,
				qty,
				reason,
				note: note || null,
				manager: manager || null,
				password: password || null,
			});
			unread.value = res.unread || {};
			return res;
		});
	}

	/** Offline: only the cashier can approve (no approver can be reached). Checked again at sync. */
	function approveUnreadLocal({ itemCode, qty = 1, reason, note }) {
		if (unreadApproval.value !== "self") {
			throw new Error(__("An approver has to approve this, which needs a connection."));
		}
		qty = Number(qty) || 1;
		const [tagged] = snapshot.value?.hand_pick?.[itemCode] || [0, 0];
		const onTray = localReads.value.filter((r) => r.item_code === itemCode && !r.serial_no).length;
		const room = tagged - onTray - (unread.value[itemCode] || 0);
		if (qty > room) {
			throw new Error(__("Only {0} more tagged piece(s) of {1} are in stock.", [Math.max(room, 0), itemCode]));
		}
		localUnread.value = [...localUnread.value, { item_code: itemCode, qty, reason, note: note || null }];
		applyLocal();
		return { item_code: itemCode, approved_by: null, unread: unread.value };
	}

	/** Ask the approvers for a PIN; returns { request, expires_at, sent_to } (or the approval when none is needed). */
	async function requestUnreadPin({ itemCode, qty = 1, reason, note }) {
		if (local.value) return approveUnreadLocal({ itemCode, qty, reason, note });
		return serial(async () => {
			if (!basket.value) await openBasket();
			const res = await call("rfid_retail.api.pos.request_unread_approval", {
				basket: basket.value,
				item_code: itemCode,
				qty,
				reason,
				note: note || null,
			});
			if (res.unread) unread.value = res.unread;
			return res;
		});
	}

	/** Type the PIN an approver gave; returns { status, error }. */
	async function confirmUnreadPin(request, pin) {
		const res = await call("rfid_retail.api.pos.confirm_unread_pin", { request, pin });
		if (res.unread) unread.value = res.unread;
		return res;
	}

	/** Polled while waiting: the approver may approve with one click instead. */
	async function unreadApprovalStatus(request) {
		const res = await call("rfid_retail.api.pos.unread_approval_status", { request });
		if (res.unread) unread.value = res.unread;
		return res;
	}

	/** Goods on approval, step 1: ask the approvers for a PIN. Returns { request, ... } (request null: no approval needed). */
	async function requestGoodsApproval({ customer, qty, amount, note }) {
		return serial(async () => {
			if (!basket.value) await openBasket();
			return call("rfid_retail.api.on_approval.request_approval", {
				basket: basket.value,
				customer,
				qty,
				amount,
				note: note || null,
			});
		});
	}

	async function confirmGoodsPin(request, pin) {
		return call("rfid_retail.api.on_approval.confirm_pin", { request, pin });
	}

	async function goodsApprovalStatus(request) {
		return call("rfid_retail.api.on_approval.approval_status", { request });
	}

	/** Goods on approval, step 2: make the Approval Note from the bill on screen. Returns { name, print_format }. */
	async function giveOnApproval({ customer, items, request, manager, password, note }) {
		return serial(async () => {
			if (!basket.value) await openBasket();
			return call("rfid_retail.api.on_approval.give", {
				basket: basket.value,
				customer,
				items,
				request: request || null,
				manager: manager || null,
				password: password || null,
				note: note || null,
			});
		});
	}

	const keyOf = (line) => line.key || line.serial_no;

	/** Every code read for a line: its tags (server sends them), else the tag or serial it is known by. */
	function lineCodes(line) {
		if (line.epcs?.length) return line.epcs;
		return [line.epc || line.serial_no].filter(Boolean);
	}

	/**
	 * Hold: what the draft needs to get this bill's tray back on resume. The basket is kept on the
	 * server when it can hold one; the codes read are kept too, to read them again into a new basket
	 * if the held one cannot be resumed. Null when nothing on the tray belongs to this bill.
	 */
	function holdState() {
		// Offline there is no server basket, but the codes read still go with the draft
		if (!enabled.value || (!basket.value && !local.value)) return null;
		const hasUnread = Object.keys(unread.value || {}).length > 0;
		if (!lines.value.length && !hasUnread) return null;
		return {
			basket: canHold.value && !local.value ? basket.value : null,
			keys: [...inCart.value],
			epcs: [...new Set(lines.value.flatMap(lineCodes))],
		};
	}

	/** Hold, step 1: park the basket on the server. Throws when it cannot, so the bill is not held. */
	async function hold(state) {
		if (!state?.basket) return;
		await serial(() => call("rfid_retail.api.pos.hold_basket", { basket: state.basket }));
	}

	/** The draft could not be saved after all: give the basket back to the bill on screen. */
	async function undoHold(state) {
		if (!state?.basket) return;
		await serial(() =>
			call("rfid_retail.api.pos.resume_basket", {
				basket: state.basket,
				pos_profile: profile.value,
			}),
		);
	}

	/**
	 * Hold, step 2, called right before the cart is cleared: forget this bill's units locally (so the
	 * cart watchers do not take them off the held basket) and start a new basket for the next bill.
	 * Without server support the basket is cancelled instead; the draft keeps the codes read.
	 */
	async function finishHold(state) {
		if (!enabled.value || !state) return; // nothing on the tray: the basket stays for the next bill
		if (local.value) {
			// the draft keeps the codes read; the basket left behind is closed when back online
			if (fromBasket) markStale(fromBasket);
			fromBasket = null;
			inCart.value = new Set();
			resetLocal();
			applyLocal();
			return;
		}
		const current = basket.value;
		inCart.value = new Set(); // synchronously, before the caller clears the cart
		unread.value = {}; // the approvals stay on the held basket; the cart watcher must not drop them
		await serial(async () => {
			try {
				if (!state.basket && current)
					await call("rfid_retail.api.pos.cancel_basket", { basket: current });
			} finally {
				reset(false);
				await openBasket();
			}
		});
	}

	/**
	 * Resume: get the held bill's tray back. Called after the draft's items are in the cart.
	 * Takes back the held basket when the server can; otherwise (or when that fails) reads the
	 * saved codes again into the current basket. Returns how many cart units are not on the tray.
	 */
	async function restore(state) {
		if (!enabled.value || !state) return { missing: 0, events: [] };
		if (local.value) {
			return serial(async () => {
				scanLocal(state.epcs || []);
				const onTray = new Set(lines.value.map(keyOf));
				const keys = state.keys || [];
				inCart.value = new Set(keys.filter((k) => onTray.has(k)));
				return { missing: keys.filter((k) => !onTray.has(k)).length, events: events.value };
			});
		}
		return serial(async () => {
			let view = null;
			if (state.basket && canHold.value) {
				try {
					view = await call("rfid_retail.api.pos.resume_basket", {
						basket: state.basket,
						current: basket.value,
						pos_profile: profile.value,
					});
				} catch (error) {
					log.warn("Held basket could not be resumed, reading its tags again", error);
					// Its tags are still claimed by it; let go so they can be read into this basket.
					await call("rfid_retail.api.pos.release_held_basket", { basket: state.basket }).catch(() => {});
				}
			}
			if (!view && state.epcs?.length) {
				if (!basket.value) await openBasket();
				view = await call("rfid_retail.api.pos.scan", {
					basket: basket.value,
					codes: state.epcs,
					source: "RFID",
				});
			}
			if (view) {
				applyView(view);
				events.value = view.events || [];
			}
			// Same tick as the lines: the tray must not push these units into the cart a second time.
			const onTray = new Set(lines.value.map(keyOf));
			const keys = state.keys || [];
			inCart.value = new Set(keys.filter((k) => onTray.has(k)));
			return {
				missing: keys.filter((k) => !onTray.has(k)).length,
				events: events.value,
			};
		});
	}

	/** A held draft was deleted: cancel its basket so its tags can be sold again. Never throws. */
	async function releaseHeld(state) {
		if (!enabled.value || !state?.basket || state.basket === basket.value) return;
		try {
			await call("rfid_retail.api.pos.release_held_basket", { basket: state.basket });
		} catch (error) {
			log.warn("Could not release held basket", state.basket, error);
		}
	}

	/** Lines complete on the tray but not yet in the cart. */
	function pendingForCart() {
		return lines.value.filter(
			(l) =>
				l.complete && !inCart.value.has(keyOf(l)) && !removing.has(keyOf(l)),
		);
	}

	/** Tags of non-serial units already pushed into the cart, per item. */
	function itemTagsInCart(itemCode) {
		return lines.value
			.filter(
				(l) =>
					!l.serial_no &&
					l.item_code === itemCode &&
					inCart.value.has(keyOf(l)) &&
					!removing.has(keyOf(l)),
			)
			.map(keyOf);
	}

	function markInCart(key) {
		inCart.value.add(key);
	}

	/** Invoice header fields that tie the sale to this basket. */
	function invoiceExtras() {
		return enabled.value && basket.value
			? { custom_rfid_basket: basket.value }
			: {};
	}

	function reset(reopen = true) {
		basket.value = null;
		lines.value = [];
		events.value = [];
		unread.value = {};
		inCart.value = new Set();
		if (local.value) {
			if (fromBasket) markStale(fromBasket);
			fromBasket = null;
			resetLocal();
			return;
		}
		if (reopen && enabled.value)
			openBasket().catch((e) => log.error("Could not open next basket", e));
	}

	/** Cart was emptied by the cashier: release every unit held on the tray. */
	async function clearBasket() {
		if (local.value) {
			reset(false);
			return;
		}
		if (!enabled.value || !basket.value) return;
		const current = basket.value;
		// Cleared synchronously so the cart watcher does not remove units (or approvals) one by one.
		inCart.value = new Set();
		unread.value = {};
		try {
			await call("rfid_retail.api.pos.cancel_basket", { basket: current });
		} finally {
			reset(true);
		}
	}

	return {
		config,
		basket,
		lines,
		events,
		busy,
		inCart,
		enabled,
		incomplete,
		blocked,
		requireScan,
		handPickCheck,
		unread,
		unreadSale,
		unreadNeedsManager,
		unreadApproval,
		unreadReasons,
		canHold,
		goodsOnApproval,
		goodsApproval,
		local,
		offlineReady,
		snapshotAt,
		refreshSnapshot,
		manualAddCheck,
		offlineExtras,
		finishOfflineSale,
		releaseOfflineCodes,
		requestGoodsApproval,
		confirmGoodsPin,
		goodsApprovalStatus,
		giveOnApproval,
		holdState,
		hold,
		undoHold,
		finishHold,
		restore,
		releaseHeld,
		approveUnread,
		requestUnreadPin,
		confirmUnreadPin,
		unreadApprovalStatus,
		load,
		scan,
		removeUnit,
		dropUnread,
		pendingForCart,
		itemTagsInCart,
		keyOf,
		markInCart,
		invoiceExtras,
		reset,
		clearBasket,
	};
});
