# Copyright (c) 2026, BrainWise and contributors
# For license information, please see license.txt

"""A day's offline bills, sent in packets and saved by the server in the background.

1. upload(): the counter hands over its bills, 100 at a time. They are only stored (POS Offline Bill),
   which takes seconds. From then on the server has them, and the counter may be shut down.
2. process(): a background job makes the Sales Invoices one by one through submit_invoice, as the
   cashier who made the bill. The offline id keeps a bill from being made twice.
3. A shift closed meanwhile is kept as a draft POS Closing Shift with the counted amounts. Once every
   bill of the shift is saved, finish_waiting_closings() works out the final totals and submits it.

A bill the server refuses is kept as Failed with the reason until someone decides about it.
"""

import hashlib
import json
import time
from datetime import timedelta

import frappe
from frappe import _
from frappe.utils import cint, cstr, flt, now_datetime, strip_html

from pos_next.api.invoices import bill_lock_name

BILL = "POS Offline Bill"
CLOSING = "POS Closing Shift"
OPEN = ("Queued", "Failed")
MAX_PACKET = 200
# A job gives way after this long, so that jobs of other sites are not held up
SLICE_SECONDS = 240
TURN_WAIT_SECONDS = 60
MAX_ATTEMPTS = 5  # tries cut short, e.g. the worker was killed
BUSY_RETRIES = 6
KEEP_PAYLOAD_DAYS = 30


# ---------------------------------------------------------------------------------- helpers


def _ready():
	"""False until this site is migrated."""
	return frappe.db.table_exists(BILL)


def _closing_ready():
	return frappe.db.has_column(CLOSING, "waiting_for_offline_bills")


def _worker_lock_name():
	return f"pos_next_offline:{frappe.conf.db_name}"[:64]


def _get_lock(name, wait=0):
	return cint(frappe.db.sql("select get_lock(%s, %s)", (name, wait))[0][0]) == 1


def _release_lock(name):
	frappe.db.sql("select release_lock(%s)", (name,))


def _hash(payload):
	return hashlib.sha256(json.dumps(payload, sort_keys=True, default=str).encode()).hexdigest()


def _is_busy(error):
	"""The database was busy; nothing is wrong with the bill."""
	if isinstance(error, frappe.QueryDeadlockError | frappe.QueryTimeoutError):
		return True
	text = cstr(error)
	return any(
		t in text
		for t in (
			"Record has changed since last read",
			"Deadlock found",
			"Lock wait timeout",
			"currently being processed",
		)
	)


# ---------------------------------------------------------------------------------- counter side


@frappe.whitelist(methods=["POST"])
def upload(bills):
	"""Store a packet of offline bills. Safe to send again. Returns {offline_id: state}."""
	if not _ready() or frappe.db.db_type != "mariadb":
		frappe.throw(_("This site does not take offline bills in bulk."))
	bills = json.loads(bills) if isinstance(bills, str) else bills
	if not isinstance(bills, list) or len(bills) > MAX_PACKET:
		frappe.throw(_("Send at most {0} bills at a time.").format(MAX_PACKET))

	# Same turn as saving a bill, so a bill is never replaced while it is being made
	if not _get_lock(bill_lock_name(), TURN_WAIT_SECONDS):
		frappe.throw(_("The server is busy. Try again."), frappe.QueryTimeoutError)
	frappe.db.rollback()

	now = now_datetime()
	bills = [b for b in bills if isinstance(b, dict) and b.get("offline_id")]
	ids = [cstr(b["offline_id"]) for b in bills]
	known, invoices = _known(ids), _invoices_of(ids)
	out, rows = {}, []
	fields = [
		"name", "creation", "modified", "owner", "modified_by", "docstatus", "idx",
		"offline_id", "status", "made_at", "pos_profile", "pos_opening_shift", "user", "customer",
		"grand_total", "attempts", "payload_hash", "payload",
	]  # fmt: skip

	for bill in bills:
		offline_id = cstr(bill["offline_id"])
		if offline_id in out or len(offline_id) > 140:
			continue
		made_at = now - timedelta(milliseconds=max(flt(bill.pop("offline_age_ms", 0)), 0))
		digest = _hash(bill)
		old = known.get(offline_id)

		if invoices.get(offline_id):
			if cint(bill.get("cart_changed")) and (not old or old.payload_hash != digest):
				# An earlier version of it was saved. Not stored: the cashier sorts it out.
				out[offline_id] = {
					"status": "Refused",
					"error": _(
						"This bill was already saved as {0} before it was changed. Bill only what is not on it."
					).format(invoices[offline_id]),
				}
				continue
			mark_done(offline_id, invoices[offline_id])
			out[offline_id] = {"status": "Done", "sales_invoice": invoices[offline_id]}
			continue

		if old and (old.status == "Discarded" or (old.status == "Queued" and not cint(bill.get("cart_changed")))):
			out[offline_id] = {"status": old.status}
			continue

		if old:  # refused earlier, changed since, or its invoice is gone: try it as it is now
			frappe.db.set_value(
				BILL,
				offline_id,
				{"status": "Queued", "error": None, "attempts": 0, "sales_invoice": None, "payload": json.dumps(bill),
					"payload_hash": digest, "customer": _customer_label(bill), "grand_total": _bill_total(bill)},
			)  # fmt: skip
		else:
			user = frappe.session.user
			rows.append((
				offline_id, now, now, user, user, 0, 0,
				offline_id, "Queued", made_at, bill.get("pos_profile"), bill.get("posa_pos_opening_shift"), user,
				_customer_label(bill), _bill_total(bill), 0, digest, json.dumps(bill),
			))  # fmt: skip
		out[offline_id] = {"status": "Queued"}

	if rows:
		frappe.db.bulk_insert(BILL, fields, rows)
	frappe.db.after_commit.add(start)
	return out


@frappe.whitelist(methods=["POST"])
def status(offline_ids):
	"""How far the server is with these bills. Returns {offline_id: state}."""
	if not _ready():
		return {}
	ids = json.loads(offline_ids) if isinstance(offline_ids, str) else offline_ids
	out = {
		row.name: {"status": row.status, "sales_invoice": row.sales_invoice, "error": row.error}
		for row in _known([cstr(i) for i in ids][:500]).values()
	}
	if any(s["status"] == "Queued" for s in out.values()):
		start()
	return out


@frappe.whitelist(methods=["POST"])
def discard(offline_id):
	"""The counter's copy of a refused bill is deleted: do not make it, nor wait for it."""
	if not _ready():
		return
	bill = frappe.db.get_value(BILL, offline_id, ["user", "status"], as_dict=True)
	if not bill or bill.status == "Discarded":
		return
	if bill.user != frappe.session.user:
		frappe.has_permission(BILL, "read", offline_id, throw=True)
	set_discarded(offline_id)


def _known(ids):
	if not ids:
		return {}
	rows = frappe.get_all(
		BILL,
		filters={"name": ["in", ids]},
		fields=["name", "status", "sales_invoice", "error", "payload_hash"],
	)
	return {row.name: row for row in rows}


def _invoices_of(ids):
	"""{offline_id: invoice} of the bills already saved."""
	if not ids:
		return {}
	return dict(
		frappe.db.sql(
			"""select s.offline_id, s.sales_invoice from `tabOffline Invoice Sync` s
			join `tabSales Invoice` i on i.name = s.sales_invoice and i.docstatus = 1
			where s.status = 'Synced' and s.offline_id in %s""",
			(ids,),
		)
	)


def _customer_label(bill):
	return cstr((bill.get("offline_customer") or {}).get("customer_name") or bill.get("customer"))[:140]


def _bill_total(bill):
	if flt(bill.get("grand_total")):
		return flt(bill["grand_total"])
	return sum(flt(d.get("qty")) * flt(d.get("rate")) for d in bill.get("items") or [])


def mark_done(offline_id, invoice):
	"""The bill is saved, whichever way it came in."""
	if _ready():
		frappe.db.set_value(BILL, offline_id, {"status": "Done", "sales_invoice": invoice, "error": None})


def _change_failed(name, values):
	if not _get_lock(bill_lock_name(), TURN_WAIT_SECONDS):
		frappe.throw(_("The server is busy. Try again."))
	frappe.db.rollback()
	if frappe.db.get_value(BILL, name, "status") != "Failed":
		frappe.throw(_("Only a bill that could not be saved can be changed."))
	frappe.db.set_value(BILL, name, values)
	frappe.db.after_commit.add(start)  # also finishes a closing that waited for this bill


def requeue(name):
	_change_failed(name, {"status": "Queued", "error": None, "attempts": 0})


def set_discarded(name):
	_change_failed(name, {"status": "Discarded"})


# ---------------------------------------------------------------------------------- background job


def start():
	"""Put the job in the queue, at most twice a minute."""
	try:
		if frappe.cache.set(f"{frappe.conf.db_name}|pos_next_offline_start", 1, nx=True, ex=30):
			_enqueue()
	except Exception:
		frappe.log_error(title="Offline bills: job not started")  # the scheduler starts it


def _enqueue():
	frappe.enqueue("pos_next.api.offline_bills.process", queue="long", timeout=1500)


def start_if_needed():
	if not _ready() or frappe.db.db_type != "mariadb":
		return
	waiting = _closing_ready() and frappe.db.exists(CLOSING, {"waiting_for_offline_bills": 1, "docstatus": 0})
	if waiting or frappe.db.exists(BILL, {"status": "Queued"}):
		start()


def process(seconds=SLICE_SECONDS):
	if not _ready():
		return
	if not _get_lock(_worker_lock_name()):
		return  # one at a time
	more = False
	try:
		frappe.set_user("Administrator")
		until = time.monotonic() + seconds
		busy = []  # left for the next run
		while True:
			frappe.db.rollback()
			filters = {"status": "Queued"}
			if busy:
				filters["name"] = ["not in", busy]
			name = frappe.db.get_value(BILL, filters, order_by="made_at asc, name asc")
			if not name:
				break
			if time.monotonic() > until:
				more = True
				break
			if not _make(name):
				busy.append(name)
		finish_waiting_closings()
	finally:
		frappe.db.rollback()
		_release_lock(_worker_lock_name())
	if more:
		_enqueue()


def _make(name):
	"""Save one bill as an invoice. False when the database was busy: it stays in the queue."""
	# Counted before the try: a bill that takes the whole worker down must not do so for ever
	attempts = cint(frappe.db.get_value(BILL, name, "attempts")) + 1
	frappe.db.set_value(BILL, name, "attempts", attempts, update_modified=False)
	frappe.db.commit()
	if attempts > MAX_ATTEMPTS:
		_fail(name, _("The server was stopped each time it tried to save this bill."))
		return True

	for i in range(BUSY_RETRIES):
		if i:
			time.sleep(0.5 * i)
		if not _get_lock(bill_lock_name(), TURN_WAIT_SECONDS):
			continue
		try:
			frappe.db.rollback()  # read what the one before saved
			bill = frappe.db.get_value(BILL, name, ["status", "payload", "user", "made_at"], as_dict=True)
			if not bill or bill.status != "Queued":
				return True
			_submit(name, bill)
			frappe.db.commit()
			return True
		except Exception as error:
			frappe.db.rollback()
			if not _is_busy(error):
				_fail(name, strip_html(cstr(error)).strip() or type(error).__name__)
				return True
		finally:
			frappe.clear_messages()
			frappe.set_user("Administrator")
			_release_lock(bill_lock_name())

	frappe.db.set_value(BILL, name, "attempts", 0, update_modified=False)
	frappe.db.commit()
	return False


def _submit(name, bill):
	from pos_next.api.invoices import submit_invoice

	payload = json.loads(bill.payload)
	payload["offline_id"] = name
	payload["offline_age_ms"] = max((now_datetime() - bill.made_at).total_seconds() * 1000, 0)
	frappe.set_user(bill.user)
	frappe.flags.pos_next_offline_batch = True
	try:
		result = submit_invoice(data=json.dumps({"invoice": payload, "data": {}}))
	finally:
		frappe.flags.pos_next_offline_batch = False
	mark_done(name, result.get("name"))


def _fail(name, reason):
	frappe.db.set_value(BILL, name, {"status": "Failed", "error": reason[:1000]})
	frappe.db.commit()


def clear_old_payloads():
	if not _ready():
		return
	frappe.db.sql(
		f"update `tab{BILL}` set payload = null where status = 'Done' and payload is not null and modified < %s",
		(now_datetime() - timedelta(days=KEEP_PAYLOAD_DAYS),),
	)


# ---------------------------------------------------------------------------------- closing a shift


def has_open_bills(shift):
	return bool(shift and _ready() and frappe.db.exists(BILL, {"pos_opening_shift": shift, "status": ["in", OPEN]}))


def pending_as_invoices(shift):
	"""The shift's bills not saved yet, in the shape the closing adds up. The money has changed hands,
	so it belongs in the expected amounts; taxes are known only once the invoice is made."""
	if not shift or not _ready():
		return []
	out = []
	for row in frappe.get_all(
		BILL, filters={"pos_opening_shift": shift, "status": ["in", OPEN]}, fields=["name", "payload", "made_at"]
	):
		bill = json.loads(row.payload or "{}")
		is_return = cint(bill.get("is_return"))
		sign = -1 if is_return else 1
		total = sign * abs(_bill_total(bill))
		payments = [
			frappe._dict(mode_of_payment=p.get("mode_of_payment"), amount=sign * abs(flt(p.get("amount"))))
			for p in bill.get("payments") or []
			if flt(p.get("amount"))
		]
		common = {"name": row.name, "posting_date": row.made_at.date(), "customer": bill.get("customer"),
			"conversion_rate": 1, "taxes": []}  # fmt: skip
		out.append(
			frappe._dict(
				common,
				is_return=is_return,
				return_against=bill.get("return_against"),
				grand_total=total,
				net_total=total - sign * abs(flt(bill.get("total_tax"))),
				total_qty=sum(flt(d.get("qty") or d.get("quantity")) for d in bill.get("items") or []),
				change_amount=0 if is_return else flt(bill.get("change_amount")),
				payments=payments,
			)
		)
		back = _exchange_return(bill, total, payments)
		if back:
			out.append(frappe._dict(common, **back))
	return out


def _exchange_return(bill, total, payments):
	"""The return made along with an exchange bill (see invoices._make_exchange_return)."""
	exchange = bill.get("exchange")
	if not exchange or cint(bill.get("is_return")):
		return None
	from pos_next.api.invoices import _default_cash_mode

	items = exchange.get("items") or []
	value = sum(abs(flt(d.get("qty"))) * flt(d.get("rate")) for d in items)
	due = max(total - sum(p.amount for p in payments), 0)
	give_back = flt(value - due, 2)
	refund = []
	if give_back > 0 and not cint(exchange.get("keep_credit")):
		mode = exchange.get("refund_mode") or _default_cash_mode(bill.get("pos_profile"))
		refund = [frappe._dict(mode_of_payment=mode, amount=-give_back)]
	return {"is_return": 1, "part_of_bill": 1, "grand_total": -value, "net_total": -value, "payments": refund,
		"total_qty": -sum(abs(flt(d.get("qty"))) for d in items), "change_amount": 0}  # fmt: skip


def shifts_waiting_for_bills():
	"""Opening shifts whose cashier has closed, but whose bills are still being saved."""
	if not _closing_ready():
		return []
	return frappe.get_all(
		CLOSING, filters={"waiting_for_offline_bills": 1, "docstatus": 0}, pluck="pos_opening_shift"
	)


def close_after_bills(closing):
	"""Keep the cashier's count in a draft; the server submits it when all bills are saved."""
	shift = closing.get("pos_opening_shift")
	opening = frappe.db.get_value("POS Opening Shift", shift, ["user", "status"], as_dict=True, for_update=True)
	if not opening:
		frappe.throw(_("Selected POS Opening Shift should be open."))
	name = frappe.db.get_value(CLOSING, {"pos_opening_shift": shift, "waiting_for_offline_bills": 1, "docstatus": 0})
	doc = frappe.get_doc(CLOSING, name) if name else frappe.new_doc(CLOSING)
	counted = {d.get("mode_of_payment"): flt(d.get("closing_amount")) for d in closing.get("payment_reconciliation") or []}
	_fill(doc, shift, counted)
	doc.set("pos_transactions", [])  # listed when it is submitted
	doc.period_end_date = now_datetime()
	doc.waiting_for_offline_bills = 1
	doc.waiting_note = _waiting_note(shift)
	doc.flags.ignore_permissions = True
	doc.save()
	if not has_open_bills(shift):
		_finish(doc)
		return {"name": doc.name, "status": "success"}
	frappe.db.after_commit.add(start)
	return {"name": doc.name, "status": "waiting"}


def _fill(doc, shift, counted):
	from pos_next.pos_next.doctype.pos_closing_shift.pos_closing_shift import make_closing_shift_from_opening

	data = make_closing_shift_from_opening(
		json.dumps(frappe.get_doc("POS Opening Shift", shift).as_dict(), default=str)
	)
	for field in ("pos_opening_shift", "period_start_date", "pos_profile", "user", "company", "grand_total",
		"net_total", "total_quantity"):  # fmt: skip
		doc.set(field, data.get(field))
	for d in data["payment_reconciliation"]:
		d["closing_amount"] = counted.pop(d["mode_of_payment"], 0)
	# Counted, but not expected after all
	for mode, amount in counted.items():
		if amount:
			data["payment_reconciliation"].append(
				{"mode_of_payment": mode, "opening_amount": 0, "expected_amount": 0, "closing_amount": amount}
			)
	keep = {
		"pos_transactions": ("sales_invoice", "posting_date", "grand_total", "transaction_currency", "transaction_amount", "customer"),
		"payment_reconciliation": ("mode_of_payment", "opening_amount", "expected_amount", "closing_amount"),
		"taxes": ("account_head", "rate", "amount"),
		"pos_payments": ("payment_entry", "mode_of_payment", "paid_amount", "posting_date", "customer"),
	}  # fmt: skip
	for table, fields in keep.items():
		doc.set(table, [{f: row.get(f) for f in fields} for row in data.get(table) or []])


def _finish(doc):
	closed_at = doc.period_end_date
	counted = {d.mode_of_payment: flt(d.closing_amount) for d in doc.payment_reconciliation}
	_fill(doc, doc.pos_opening_shift, counted)
	doc.period_end_date = closed_at
	doc.waiting_for_offline_bills = 0
	doc.waiting_note = None
	doc.flags.ignore_permissions = True
	doc.submit()


def _waiting_note(shift):
	count = dict(
		frappe.db.sql(
			f"select status, count(*) from `tab{BILL}` where pos_opening_shift = %s and status in %s group by status",
			(shift, OPEN),
		)
	)
	notes = []
	if count.get("Failed"):
		notes.append(
			_("{0} offline bill(s) could not be saved and need a decision in POS Offline Bill.").format(count["Failed"])
		)
	if count.get("Queued"):
		notes.append(_("Offline bills are still being saved."))
	return " ".join(notes)


def finish_waiting_closings():
	"""Submit the closings whose bills are all saved."""
	if not _closing_ready():
		return
	for row in frappe.get_all(
		CLOSING,
		filters={"waiting_for_offline_bills": 1, "docstatus": 0},
		fields=["name", "pos_opening_shift", "waiting_note"],
	):
		try:
			if has_open_bills(row.pos_opening_shift):
				note = _waiting_note(row.pos_opening_shift)
			else:
				_finish(frappe.get_doc(CLOSING, row.name))
				frappe.db.commit()
				continue
		except Exception as error:
			frappe.db.rollback()
			frappe.clear_messages()
			note = _("Could not be submitted: {0}").format(strip_html(cstr(error)))
		if note != row.waiting_note:
			frappe.db.set_value(CLOSING, row.name, "waiting_note", note)
		frappe.db.commit()
