import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import { areaClass, builtYear, yearOf } from "./area-class";
import { saveZillowListing, type ZListing } from "./zillow-helper";

const NOW = new Date("2026-11-29T15:00:00").toISOString();

describe("the area's class from the year built (Chapter 2.2)", () => {
  it("reads class A, B or C from the house's age", () => {
    expect(areaClass(2024, NOW)).toMatchObject({ cls: "A", tag: "Built 2024 · class A, brand new" });
    expect(areaClass(2022, NOW)?.cls).toBe("A");
    expect(areaClass(2021, NOW)).toMatchObject({ cls: "B", age: 5, tag: "Built 2021 · class B" });
    expect(areaClass("2016", NOW)?.cls).toBe("B");
    expect(areaClass(2015, NOW)).toMatchObject({ cls: "C", tag: "Built 2015 · older than class B" });
    expect(areaClass(undefined, NOW)).toBeNull();
    expect(builtYear("17th century")).toBeUndefined();
    expect(builtYear(1750)).toBeUndefined();
  });

  it("keeps the year built when the helper saves a Zillow home", () => {
    const l: ZListing = { zpid: "27846512", url: "https://www.zillow.com/homedetails/1234-Birch-Ln-Houston-TX-77008/27846512_zpid/", address: "1234 Birch Ln", city: "Houston", state: "TX", zip: "77008", rent: 1850, beds: 3, who: "owner", yearBuilt: 2018 };
    const r = saveZillowListing({ ...seed(), activities: [], tasks: [] }, l, NOW);
    const lead = r.state.leads.find((x) => x.id === r.leadId)!;
    const house = r.state.houses.find((h) => h.id === lead.houseId);
    const post = r.state.posts.find((p) => p.leadId === r.leadId);
    expect(yearOf(house, post)).toBe(2018);
    expect(areaClass(yearOf(house, post), NOW)?.tag).toBe("Built 2018 · class B");
  });
});
