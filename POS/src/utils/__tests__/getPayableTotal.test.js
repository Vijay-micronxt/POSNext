import { describe, expect, it } from "vitest";
import { getPayableTotal } from "@/utils/invoice";

describe("getPayableTotal", () => {
	it("uses the rounded total on a rounded bill", () => {
		expect(getPayableTotal({ grand_total: 2504.5, rounded_total: 2504 })).toBe(2504);
	});
	it("uses the grand total when the bill is not rounded", () => {
		expect(getPayableTotal({ grand_total: 2504.5, rounded_total: 0 })).toBe(2504.5);
		expect(getPayableTotal({ grand_total: 2504.5 })).toBe(2504.5);
	});
	it("keeps the sign on returns", () => {
		expect(getPayableTotal({ grand_total: -64.8, rounded_total: -65 })).toBe(-65);
	});
	it("is 0 without an invoice", () => {
		expect(getPayableTotal(null)).toBe(0);
	});
});
