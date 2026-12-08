/**
 * One id per bill, from the first press of Pay until the bill is done.
 *
 * The connection can drop after the server saved a bill but before its answer came back. The
 * cashier then pays the same cart again, online or offline. Both tries carry the same id, so the
 * server gives back the bill it already has instead of making a second one.
 */
import { generateOfflineId } from "./offline/uuid";

// The queued bill open in the cart for editing: not synced until the cashier is done with it
let editedId = null;
export const billBeingEdited = () => editedId;
export const setBillBeingEdited = (offlineId) => {
	editedId = offlineId || null;
};

/**
 * @param {Object} [options]
 * @param {Function} [options.onEdit] - told the id of a queued bill taken up for editing, null when let go
 */
export function createCheckoutId({ onEdit = null } = {}) {
	let id = null;
	let fingerprint = null;

	return {
		get id() {
			return id;
		},

		/**
		 * Called on every try to save. `cart_changed` tells the server that an earlier try under this
		 * id was for something else: if that one was saved, this one must not pass for it.
		 * @param {*} content - everything that makes it this bill (items, customer, payments)
		 */
		begin(content) {
			const now = JSON.stringify(content);
			const retry = id !== null;
			const changed = retry && now !== fingerprint;
			if (!retry) {
				id = generateOfflineId();
				fingerprint = now;
			}
			return { offline_id: id, retry, cart_changed: changed ? 1 : 0 };
		},

		/** Same content as at the first try? */
		matches(content) {
			return id !== null && JSON.stringify(content) === fingerprint;
		},

		/** A bill of the offline queue comes back to the cart: it keeps its id, and counts as changed. */
		adopt(offlineId) {
			id = offlineId;
			fingerprint = null;
			onEdit?.(offlineId);
		},

		/** For a held bill. */
		state() {
			return id ? { id, fingerprint } : null;
		},
		restore(state) {
			id = state?.id || null;
			fingerprint = state?.fingerprint || null;
			onEdit?.(id && !fingerprint ? id : null);
		},

		reset() {
			id = null;
			fingerprint = null;
			onEdit?.(null);
		},
	};
}

/** The server did not answer (as opposed to: the server refused the bill). */
export function isConnectionError(error) {
	if (!error || error.exc_type) return false;
	const status = error.status || error.httpStatus;
	if (status) return [502, 503, 504].includes(Number(status));
	return (
		error instanceof TypeError ||
		error instanceof SyntaxError ||
		/fetch|network|timed out|timeout|load failed/i.test(String(error.message || ""))
	);
}

/** Give up waiting for an answer after `ms` (the request itself may still reach the server). */
export function withTimeout(promise, ms) {
	let timer;
	const limit = new Promise((_, reject) => {
		timer = setTimeout(() => reject(new Error("Request timed out")), ms);
	});
	return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}

// ---- bills sent online whose answer never came ------------------------------------------------

const UNCONFIRMED_KEY = "pos_next_unconfirmed_bills";

export function unconfirmedBills() {
	try {
		return JSON.parse(localStorage.getItem(UNCONFIRMED_KEY) || "[]");
	} catch {
		return [];
	}
}

function store(list) {
	try {
		localStorage.setItem(UNCONFIRMED_KEY, JSON.stringify(list.slice(-50)));
	} catch {
		// storage blocked: only the notice after reconnecting is lost
	}
}

export function addUnconfirmed(id, total) {
	if (!id || unconfirmedBills().some((b) => b.id === id)) return;
	store([...unconfirmedBills(), { id, total, at: Date.now() }]);
}

export function removeUnconfirmed(id) {
	const list = unconfirmedBills();
	if (list.some((b) => b.id === id)) store(list.filter((b) => b.id !== id));
}
