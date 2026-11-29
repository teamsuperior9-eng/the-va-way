import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import { postCheck } from "./grow";
import { BILLS, marketPrice, setMarketRooms } from "./market";

describe("market check", () => {
  it("prices a room at the middle of nearby rooms, bills included, to $25", () => {
    expect(marketPrice([])).toBeNull();
    const m = marketPrice([
      { id: "a", where: "Downtown", price: 900, utilities: true },
      { id: "b", where: "East side", price: 850, utilities: false },
      { id: "c", where: "Near the hospital", price: 1060, utilities: true },
      { id: "d", where: "No price yet", price: 0, utilities: true },
    ])!;
    expect(m).toEqual({ price: 1000, low: 900, high: 1060, count: 3 });
    expect(850 + BILLS).toBe(1000);
  });

  it("runs the deal check until you run houses of your own", () => {
    const none = { ...seed(), houses: [] };
    expect(postCheck(none, { who: "owner", bedrooms: 4, rent: 2000 }).why).toContain("a starting guess");
    const priced = setMarketRooms(none, [{ id: "a", where: "Downtown", price: 1100, utilities: true }]);
    const ck = postCheck(priced, { who: "owner", bedrooms: 4, rent: 2000 });
    expect(ck.why).toContain("$1,100 (from your Market check)");
    expect(ck.profit!).toBeGreaterThan(postCheck(none, { who: "owner", bedrooms: 4, rent: 2000 }).profit!);
    // Your own houses' beds come first.
    expect(postCheck(setMarketRooms(seed(), [{ id: "a", where: "x", price: 1100, utilities: true }]), { who: "owner", bedrooms: 4, rent: 2000 }).why).toContain("like your other houses");
  });
});
