import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import { COURSE_PRESET, DEFAULT_ROOM, applyPreset, asOwner, blankForm, byFit, findAddress, formQuery, isPreset, keepOwner, keptOwner, ownersToLookUp, removeRentSearch, roomPays, saveRentSearch, searchName, typicalRoom } from "./find-leads";
import { findProblem, type RentalFind } from "../../functions/src/rentcast";
import type { AppState } from "./types";

const NOW = "2026-11-27T18:00:00.000Z";
const find = (over: Partial<RentalFind>): RentalFind => ({ id: "x", address: "1 A St", city: "Riverside", state: "CA", zip: "92501", bedrooms: 3, rent: 1800, ...over });

describe("the search form", () => {
  it("turns the form into a RentCast search for the chosen area", () => {
    const f = { ...blankForm("Riverside"), state: "ca", minBaths: "1.5", minSqft: "1,100", maxRent: "$2,000", zip: "" };
    expect(formQuery(f)).toEqual({ area: "city", city: "Riverside", state: "ca", minBeds: 3, minBaths: 1.5, minSqft: 1100, maxRent: 2000, maxDays: 30, types: ["Single Family"] });
    expect(formQuery({ ...f, area: "zip", zip: "92501" })).toMatchObject({ area: "zip", zip: "92501" });
    expect(formQuery({ ...f, area: "zip", zip: "92501" }).city).toBeUndefined();
    expect(formQuery({ ...f, area: "near", address: "1 Main St, Riverside, CA", radius: "10" })).toMatchObject({ area: "near", address: "1 Main St, Riverside, CA", radius: 10 });
    expect(findProblem(formQuery(f))).toBeNull();
    expect(findProblem(formQuery({ ...f, area: "near", address: "", radius: "5" }))).toMatch(/full address/);
  });

  it("fills in the course preset and keeps the area", () => {
    const f = applyPreset({ ...blankForm("Austin"), state: "TX", minBeds: "1", types: ["Condo"], maxRent: "3000" });
    expect(f).toMatchObject({ city: "Austin", state: "TX", types: ["Single Family"], minBeds: "3", minSqft: "1100", maxRent: "2000", ownerListed: true });
    expect(isPreset(f)).toBe(true);
    expect(isPreset({ ...f, maxRent: "2400" })).toBe(false);
    expect(formQuery(f)).toMatchObject({ types: ["Single Family"], minBeds: 3, minSqft: 1100, maxRent: 2000, ownerListed: true });
    expect(COURSE_PRESET.types).toEqual(["Single Family"]);
    expect(searchName(f)).toBe("Austin, TX · 3+ bd · 1,100+ sq ft · up to $2,000 · owners");
  });

  it("saves a search once and removes it", () => {
    const f = applyPreset({ ...blankForm("Austin"), state: "TX" });
    const s = saveRentSearch(seed(), f);
    expect(s.settings.rentSearches).toHaveLength(1);
    expect(saveRentSearch(s, f)).toBe(s);
    expect(removeRentSearch(s, s.settings.rentSearches![0].id).settings.rentSearches).toEqual([]);
  });
});

describe("one room pays the rent?", () => {
  it("passes when one room covers the rent, and says so when it covers the bills too", () => {
    expect(roomPays(1700, 1800)).toMatchObject({ verdict: "pass", bills: false, gap: 100, tone: "g" });
    expect(roomPays(1500, 1800)).toMatchObject({ verdict: "pass", bills: true, label: "Pass: rent and bills" });
  });
  it("is close within 15% of the rent, and fails below that", () => {
    expect(roomPays(2000, 1800)).toMatchObject({ verdict: "close", gap: -200, label: "Close: $200 short" });
    expect(roomPays(2400, 1800)).toMatchObject({ verdict: "fail", label: "Fail: $600 short", tone: "r" });
    expect(roomPays(undefined, 1800).verdict).toBe("unknown");
  });
  it("prices a room from the search, your open houses, your deals, or $950", () => {
    const s = seed();
    expect(typicalRoom(s, "1,650")).toEqual({ price: 1650, from: "search" });
    const houses = typicalRoom(s);
    expect(houses.from).toBe("houses");
    expect(houses.price).toBeGreaterThan(1000);
    const noHouses: AppState = { ...s, houses: s.houses.filter((h) => h.status !== "open" && h.status !== "full") };
    expect(typicalRoom(noHouses).from).toBe(noHouses.deals.some((d) => d.status !== "lost" && d.mode === "lease") ? "deals" : "default");
    expect(typicalRoom({ ...noHouses, deals: [] })).toEqual({ price: DEFAULT_ROOM, from: "default" });
  });
  it("sorts best fit first: pass, close, then the rest; owner listings first within each", () => {
    const list = [
      find({ id: "fail", rent: 2600 }),
      find({ id: "close", rent: 1950 }),
      find({ id: "pass-agent", rent: 1700 }),
      find({ id: "pass-owner", rent: 1750, byOwner: true }),
      find({ id: "unknown", rent: undefined }),
    ];
    expect(byFit(list, 1800).map((f) => f.id)).toEqual(["pass-owner", "pass-agent", "close", "unknown", "fail"]);
  });
});

describe("owner lookups the company already has", () => {
  it("keeps each lookup by address, so looking again is free", () => {
    const f = find({ address: "2005 Arborside Dr" });
    let s = keepOwner(seed(), findAddress(f), { names: ["Gail Whitfield"], type: "Individual", mailing: "9 Elm St" }, NOW, true);
    expect(keptOwner(s, "2005 arborside drive, riverside, ca 92501")).toMatchObject({ names: ["Gail Whitfield"], checkedOn: "2026-11-27", sample: true });
    expect(asOwner(keptOwner(s, findAddress(f))!)).toEqual({ names: ["Gail Whitfield"], type: "Individual", mailing: "9 Elm St", occupied: undefined });
    s = keepOwner(s, "9 Nowhere Rd, Riverside, CA", null, NOW);
    expect(asOwner(keptOwner(s, "9 Nowhere Rd, Riverside, CA")!)).toBeNull();
  });
  it("looks up only the shown houses without an owner, as many as are left", () => {
    const a = find({ id: "a", address: "1 A St" }), b = find({ id: "b", address: "2 B St" }), c = find({ id: "c", address: "3 C St" });
    const s = keepOwner(seed(), findAddress(a), { names: ["X Y"] }, NOW);
    expect(ownersToLookUp(s, [a, b, c], 5).map((f) => f.id)).toEqual(["b", "c"]);
    expect(ownersToLookUp(s, [a, b, c], 1).map((f) => f.id)).toEqual(["b"]);
    expect(ownersToLookUp(s, [a, b, c], 0)).toEqual([]);
  });
});
