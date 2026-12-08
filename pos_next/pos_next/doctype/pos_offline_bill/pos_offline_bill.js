// Copyright (c) 2026, BrainWise and contributors
// For license information, please see license.txt

frappe.ui.form.on("POS Offline Bill", {
	refresh(frm) {
		frm.disable_save();
		if (frm.doc.status !== "Failed") return;

		frm.add_custom_button(__("Try Again"), () =>
			frm.call("try_again").then(() => frm.reload_doc())
		);
		frm.add_custom_button(__("Do Not Save This Bill"), () =>
			frappe.confirm(
				__("No invoice will be made for this bill, and its amount will not be in the shift closing. Continue?"),
				() => frm.call("discard_bill").then(() => frm.reload_doc())
			)
		);
	},
});
