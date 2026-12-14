# Copyright (c) 2026, BrainWise and contributors
# For license information, please see license.txt

"""Optional RFID counter mode.

POS Next has no RFID logic of its own. When the rfid_retail app is installed and
the counter is marked as an RFID counter there, the frontend switches into tray
mode and talks to rfid_retail directly. Every other site gets {"enabled": False}
and POS Next behaves exactly as before.
"""

import frappe


@frappe.whitelist()
def get_rfid_config(pos_profile):
	if not pos_profile or "rfid_retail" not in frappe.get_installed_apps():
		return {"enabled": False}
	try:
		from rfid_retail.api.pos import counter_config
	except ImportError:
		return {"enabled": False}
	return counter_config(pos_profile)


@frappe.whitelist()
def get_offline_snapshot(pos_profile):
	"""Tag list an RFID counter keeps to bill with no connection (rfid_retail.api.offline)."""
	if not pos_profile or "rfid_retail" not in frappe.get_installed_apps():
		return {"enabled": False}
	try:
		from rfid_retail.api.offline import offline_snapshot
	except ImportError:
		return {"enabled": False}
	return offline_snapshot(pos_profile)


def attach_offline_basket(invoice):
	"""A bill made offline on an RFID counter carries its tray reads in `rfid_offline`.
	Before the bill is saved, rfid_retail turns them into an RFID Basket (same checks as an
	online read) and the bill is tied to it. A piece no longer free to sell throws, so the
	bill stays on the counter with the reason. Other sites: the key is dropped."""
	reads = invoice.pop("rfid_offline", None)
	if not reads or not isinstance(reads, dict) or invoice.get("custom_rfid_basket"):
		return
	if "rfid_retail" not in frappe.get_installed_apps():
		return
	try:
		from rfid_retail.api.offline import build_offline_basket
	except ImportError:
		return
	basket = build_offline_basket(
		invoice.get("pos_profile"),
		reads.get("codes") or [],
		reads.get("unread") or [],
		reads.get("from_basket"),
	)
	if basket:
		invoice["custom_rfid_basket"] = basket
