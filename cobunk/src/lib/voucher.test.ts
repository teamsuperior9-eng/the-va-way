import { describe, expect, it } from "vitest";
import { paysFor, voucherFit, voucherView, zipOf, type VoucherRent } from "./voucher";

const v: VoucherRent = { zip: "92506", year: 2026, kind: "zip", area: "ZIP 92506", rents: [1500, 1650, 1900, 2400, 2140] };

describe("the fit verdict", () => {
  it("fits at or under the voucher amount", () => {
    expect(voucherFit(2000, 2140)).toBe("fits");
    expect(voucherFit(2140, 2140)).toBe("fits");
  });

  it("is close when over by 5% or less", () => {
    expect(voucherFit(2141, 2140)).toBe("close");
    expect(voucherFit(2247, 2140)).toBe("close"); // 2140 × 1.05 = 2247
  });

  it("is over past 5%", () => {
    expect(voucherFit(2248, 2140)).toBe("over");
  });

  it("says nothing without a rent or an amount", () => {
    expect(voucherFit(undefined, 2140)).toBeUndefined();
    expect(voucherFit(0, 2140)).toBeUndefined();
    expect(voucherFit(2000, undefined)).toBeUndefined();
  });
});

describe("what a voucher pays for a house", () => {
  it("takes the amount for the bedroom count", () => {
    expect(paysFor(v, 1)).toBe(1650);
    expect(paysFor(v, 4)).toBe(2140);
  });

  it("adds 15% of the 4-bedroom amount for each bedroom past 4", () => {
    expect(paysFor(v, 5)).toBe(Math.round(2140 * 1.15));
    expect(paysFor(v, 6)).toBe(Math.round(2140 * 1.3));
  });

  it("needs the bedrooms", () => {
    expect(paysFor(v, 0)).toBeUndefined();
    expect(paysFor(v, undefined)).toBeUndefined();
  });

  it("writes the line and the verdict plainly", () => {
    const view = voucherView(v, 4, 2300)!;
    expect(view.line).toBe("A voucher pays up to $2,140 for 4 bedrooms here (HUD 2026, ZIP 92506).");
    expect(view.fit).toBe("over");
    expect(view.verdict?.label).toBe("It's over");
    expect(view.chip).toBe("$160 over voucher");
    expect(voucherView(v, 4, 2200)?.chip).toBe("Voucher: close");
    expect(voucherView(v, 1, 1600)?.verdict?.why).toBe("The asking rent of $1,600 is $50 under it.");
    expect(voucherView(v, 4)?.chip).toBe("Voucher $2,140");
    expect(voucherView({ ...v, kind: "county", area: "Riverside County, CA" }, 1, 1600)?.line).toMatch(/\(HUD 2026, Riverside County, CA\)\.$/);
    expect(voucherView(null, 4, 2000)).toBeUndefined();
    expect(voucherView(v, 0, 2000)).toBeUndefined();
  });
});

describe("a house's ZIP", () => {
  it("uses the saved ZIP, or the one at the end of the address", () => {
    expect(zipOf({ zip: "92506", address: "1 Main St", city: "Riverside" })).toBe("92506");
    expect(zipOf({ address: "1 Main St, Riverside, CA 92506-1234", city: "" })).toBe("92506");
    expect(zipOf({ address: "1 Main St", city: "Riverside" }, { zip: "92507" })).toBe("92507");
    expect(zipOf({ address: "12345 Main St", city: "Riverside" })).toBeUndefined();
  });
});
