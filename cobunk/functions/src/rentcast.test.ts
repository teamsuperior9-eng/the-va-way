import { describe, expect, it } from "vitest";
import { MONTH_LIMIT, findProblem, listingParams, lookupAddress, nextMonthCount, sampleFinds, sampleOwner, toFinds, toOwner } from "./rentcast";

const listing = {
  id: "2005-Arborside-Dr,-Austin,-TX-78754",
  formattedAddress: "2005 Arborside Dr, Austin, TX 78754",
  addressLine1: "2005 Arborside Dr",
  addressLine2: null,
  city: "Austin",
  state: "TX",
  zipCode: "78754",
  propertyType: "Single Family",
  bedrooms: 4,
  bathrooms: 2.5,
  squareFootage: 2100,
  status: "Active",
  price: 2450,
  listedDate: "2026-11-02T00:00:00.000Z",
  daysOnMarket: 25,
  listingAgent: { name: "Ana Diaz", phone: "5125550100", email: "ana@realty.example" },
  listingOffice: { name: "Realty Co", phone: "5125550199" },
};

describe("RentCast searches", () => {
  it("ask for active listings in the area, with the filters as RentCast ranges", () => {
    const p = listingParams({ city: "san antonio", state: "tx", zip: "78237", minBeds: 3, maxRent: 2600, maxDays: 30, types: ["Single Family", "Townhouse"] });
    expect(Object.fromEntries(p)).toEqual({
      city: "San Antonio", state: "TX", zipCode: "78237", status: "Active", bedrooms: "3:*", price: "*:2600", daysOld: "*:30", propertyType: "Single Family|Townhouse", limit: "100",
    });
  });

  it("need a city and a two-letter state", () => {
    expect(findProblem({ city: "Austin", state: "TX" })).toBeNull();
    expect(findProblem({ city: "", state: "TX" })).toMatch(/city/);
    expect(findProblem({ city: "Austin", state: "Texas" })).toMatch(/two letters/);
    expect(findProblem({ city: "Austin", state: "TX", zip: "787" })).toMatch(/5 digits/);
  });

  it("read each listing, its rent and who to call about it", () => {
    const [f] = toFinds([listing, { ...listing }, { id: "x" }]);
    expect(f).toMatchObject({ address: "2005 Arborside Dr", city: "Austin", state: "TX", zip: "78754", bedrooms: 4, bathrooms: 2.5, rent: 2450, listedOn: "2026-11-02", daysOnMarket: 25, office: "Realty Co" });
    expect(f.contact).toEqual({ kind: "agent", name: "Ana Diaz", phone: "5125550100", email: "ana@realty.example" });
    expect(toFinds([listing, listing, { id: "x" }])).toHaveLength(1);
    expect(toFinds({ error: "nope" })).toEqual([]);
    const byOwner = toFinds([{ ...listing, listingAgent: undefined, listingOffice: undefined }])[0];
    expect(byOwner.contact).toBeUndefined();
  });

  it("read who owns a house from its property record", () => {
    const rec = [{ owner: { names: ["Gail Whitfield"], type: "Individual", mailingAddress: { formattedAddress: "9 Elm St, Reno, NV 89501" } }, ownerOccupied: false }];
    expect(toOwner(rec)).toEqual({ names: ["Gail Whitfield"], type: "Individual", mailing: "9 Elm St, Reno, NV 89501", occupied: false });
    expect(toOwner([])).toBeNull();
    expect(toOwner([{ owner: { names: [] } }])).toBeNull();
    expect(lookupAddress({ address: "2005 Arborside Dr", city: "Austin", state: "TX", zip: "" })).toBe("2005 Arborside Dr, Austin, TX");
  });

  it("stop at the monthly limit and start again the next month", () => {
    expect(nextMonthCount(undefined, "2026-11")).toBe(1);
    expect(nextMonthCount({ month: "2026-11", count: MONTH_LIMIT }, "2026-11")).toBeNull();
    expect(nextMonthCount({ month: "2026-10", count: MONTH_LIMIT }, "2026-11")).toBe(1);
  });

  it("give made-up samples that fit the search, the same every time", () => {
    const q = { city: "Riverside", state: "CA", minBeds: 3, maxRent: 3200 };
    const a = sampleFinds(q, "2026-11-27T12:00:00Z");
    expect(a.length).toBeGreaterThan(0);
    expect(a.every((f) => f.bedrooms! >= 3 && f.rent! <= 3200 && f.city === "Riverside" && f.id.startsWith("sample-"))).toBe(true);
    expect(sampleFinds(q, "2026-11-27T12:00:00Z")).toEqual(a);
    expect(sampleOwner("1 Main St").names).toEqual(sampleOwner("1 Main St").names);
  });
});
