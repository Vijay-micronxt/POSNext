# Copyright (c) 2026, BrainWise and contributors
# For license information, please see license.txt

import frappe
from frappe import _
from frappe.model.document import Document


class POSOfflineBill(Document):
	@frappe.whitelist()
	def try_again(self):
		from pos_next.api.offline_bills import requeue

		self.check_permission("read")
		requeue(self.name)

	@frappe.whitelist()
	def discard_bill(self):
		from pos_next.api.offline_bills import set_discarded

		self.check_permission("read")
		set_discarded(self.name)
		self.add_comment("Info", _("Decided not to save this bill"))
