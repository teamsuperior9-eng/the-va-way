import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import { addressKey, matchHouse, parseAmount, parseDate } from "./parse";

describe("reading spreadsheet values", () => {
  it("reads money and dates the ways reports write them", () => {
    expect(parseAmount("$1,020.50")).toBe(1020.5);
    expect(parseAmount("(35.00)")).toBe(-35);
    expect(parseAmount("-12")).toBe(-12);
    expect(parseAmount("n/a")).toBeNaN();
    expect(parseDate("2026-11-03")).toBe("2026-11-03");
    expect(parseDate("11/3/2026")).toBe("2026-11-03");
    expect(parseDate("11/3/26")).toBe("2026-11-03");
    expect(parseDate("Nov 3, 2026")).toBe("2026-11-03");
    expect(parseDate("2/30/2026")).toBeNull();
    expect(parseDate("soon")).toBeNull();
  });

  it("matches an address to a house by number and street", () => {
    const s = seed();
    expect(addressKey("1420 Maple Avenue, Riverside, CA")).toBe("1420 maple");
    expect(matchHouse(s.houses, "1420 MAPLE AVE.")?.id).toBe("maple");
    expect(matchHouse(s.houses, "99 Nowhere Rd")).toBeUndefined();
  });
});
