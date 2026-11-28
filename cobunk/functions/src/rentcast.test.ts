import { describe, expect, it } from "vitest";
import { MONTH_LIMIT, addressKey, areaOf, companyName, companyOwned, findProblem, fits, keepFits, listedByOwner, listingParams, lookupAddress, nextMonthCount, personName, range, sampleFinds, sampleOwner, toFinds, toOwner, usedThisMonth, type RentalFind } from "./rentcast";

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
  listingAgent: { name: "Ana Diaz", phone: "5125550100", email: "ana@realty.example", website: "https://realty.example/ana" },
  listingOffice: { name: "Realty Co", phone: "5125550199", email: "office@realty.example" },
};

describe("RentCast searches", () => {
  it("ask for active listings in the area, with the filters as RentCast ranges", () => {
    const p = listingParams({ city: "san antonio", state: "tx", zip: "78237", minBeds: 3, maxRent: 2600, maxDays: 30, types: ["Single Family", "Townhouse"] });
    expect(Object.fromEntries(p)).toEqual({
      city: "San Antonio", state: "TX", zipCode: "78237", status: "Active", bedrooms: "3:*", price: "*:2600", daysOld: "*:30", propertyType: "Single Family|Townhouse", limit: "100",
    });
  });

  it("send bedrooms, bathrooms and square feet as min:max ranges, houses only by default", () => {
    const p = Object.fromEntries(listingParams({ city: "Austin", state: "TX", minBeds: 3, maxBeds: 5, minBaths: 1.5, minSqft: 1100.7, maxRent: 2000 }));
    expect(p).toMatchObject({ bedrooms: "3:5", bathrooms: "1.5:*", squareFootage: "1100:*", price: "*:2000", propertyType: "Single Family" });
    expect(Object.fromEntries(listingParams({ city: "Austin", state: "TX", minBeds: 4, maxBeds: 4, types: [] }))).toMatchObject({ bedrooms: "4", propertyType: "Single Family" });
    expect(range(undefined, 3)).toBe("*:3");
    expect(range()).toBeUndefined();
  });

  it("search by ZIP alone, or around an address", () => {
    expect(Object.fromEntries(listingParams({ area: "zip", zip: "92501", city: "ignored" }))).toMatchObject({ zipCode: "92501" });
    expect(listingParams({ area: "zip", zip: "92501" }).has("city")).toBe(false);
    const near = Object.fromEntries(listingParams({ address: "1 Main St,  Riverside, CA 92501", radius: 5 }));
    expect(near).toMatchObject({ address: "1 Main St, Riverside, CA 92501", radius: "5" });
    expect(near.city).toBeUndefined();
    expect(areaOf({ zip: "92501" })).toBe("zip");
    expect(areaOf({ city: "Austin", zip: "78754" })).toBe("city");
  });

  it("ask for more listings when only owner listings are kept", () => {
    expect(listingParams({ city: "Austin", state: "TX", ownerListed: true }).get("limit")).toBe("500");
  });

  it("check the search before it runs", () => {
    expect(findProblem({ city: "Austin", state: "TX" })).toBeNull();
    expect(findProblem({ city: "", state: "TX" })).toMatch(/city/);
    expect(findProblem({ city: "Austin", state: "Texas" })).toMatch(/two letters/);
    expect(findProblem({ city: "Austin", state: "TX", zip: "787" })).toMatch(/5 digits/);
    expect(findProblem({ area: "zip", zip: "9250" })).toMatch(/5 digits/);
    expect(findProblem({ area: "zip", zip: "92501" })).toBeNull();
    expect(findProblem({ area: "near", address: "1 Main St", radius: 5 })).toMatch(/full address/);
    expect(findProblem({ area: "near", address: "1 Main St, Riverside, CA", radius: 0 })).toMatch(/distance/);
    expect(findProblem({ area: "near", address: "1 Main St, Riverside, CA", radius: 101 })).toMatch(/distance/);
    expect(findProblem({ area: "near", address: "1 Main St, Riverside, CA", radius: 10 })).toBeNull();
    expect(findProblem({ city: "Austin", state: "TX", minBeds: 4, maxBeds: 3 })).toMatch(/less than/);
    expect(findProblem({ city: "Austin", state: "TX", minBaths: 11 })).toMatch(/Bathrooms/);
    expect(findProblem({ city: "Austin", state: "TX", minSqft: -1 })).toMatch(/square feet/);
    expect(findProblem({ city: "Austin", state: "TX", maxRent: Number.NaN })).toMatch(/rent/);
    expect(findProblem({ city: "Austin", state: "TX", types: ["Apartment" as never] })).toMatch(/kind of house/);
  });

  it("read each listing, its rent and who to call about it", () => {
    const [f] = toFinds([listing, { ...listing }, { id: "x" }]);
    expect(f).toMatchObject({ address: "2005 Arborside Dr", city: "Austin", state: "TX", zip: "78754", bedrooms: 4, bathrooms: 2.5, sqft: 2100, rent: 2450, propertyType: "Single Family", listedOn: "2026-11-02", daysOnMarket: 25, office: "Realty Co", officePhone: "5125550199", officeEmail: "office@realty.example", byOwner: false });
    expect(f.contact).toEqual({ kind: "agent", name: "Ana Diaz", phone: "5125550100", email: "ana@realty.example", website: "https://realty.example/ana" });
    expect(toFinds([listing, listing, { id: "x" }])).toHaveLength(1);
    expect(toFinds({ error: "nope" })).toEqual([]);
    const byOwner = toFinds([{ ...listing, listingAgent: undefined, listingOffice: undefined }])[0];
    expect(byOwner.contact).toBeUndefined();
    expect(byOwner.byOwner).toBe(true);
  });

  it("check listings again after the fetch, keeping ones that don't say", () => {
    const f: RentalFind = { id: "a", address: "1 A St", city: "X", state: "CA", bedrooms: 3, bathrooms: 1, sqft: 1000, rent: 1900, propertyType: "Single Family", daysOnMarket: 10, byOwner: true };
    expect(fits(f, { minBeds: 3, maxBeds: 4, minBaths: 1, maxRent: 2000 })).toBe(true);
    expect(fits(f, { minSqft: 1100 })).toBe(false);
    expect(fits({ ...f, sqft: undefined }, { minSqft: 1100 })).toBe(true);
    expect(fits(f, { maxBeds: 2 })).toBe(false);
    expect(fits({ ...f, propertyType: "Condo" }, {})).toBe(false);
    expect(fits({ ...f, propertyType: "Condo" }, { types: ["Condo"] })).toBe(true);
    expect(fits({ ...f, byOwner: false }, { ownerListed: true })).toBe(false);
    expect(keepFits([f, { ...f, id: "b", rent: 2500 }], { maxRent: 2000 }).map((x) => x.id)).toEqual(["a"]);
  });
});

describe("listed by the owner?", () => {
  const guess = (contact?: RentalFind["contact"], office?: string, officeEmail?: string) => listedByOwner({ contact, office, officeEmail }).owner;
  it("likely the owner: nobody named, an owner office, or a person with no office", () => {
    expect(guess()).toBe(true);
    expect(guess(undefined, "For Rent By Owner")).toBe(true);
    expect(guess({ kind: "office", name: "Private Landlord" }, "Private Landlord")).toBe(true);
    expect(guess({ kind: "agent", name: "Denise Whitaker", email: "denise@gmail.com" })).toBe(true);
    expect(guess({ kind: "agent", name: "Tom Becker" }, "Tom Becker")).toBe(true);
    expect(guess({ kind: "agent", name: "Tom Becker" }, "Gail Moreau")).toBe(true);
  });
  it("a company: company words in the office, agent or email domain", () => {
    expect(guess({ kind: "agent", name: "Ana Diaz" }, "Realty Co")).toBe(false);
    expect(guess({ kind: "agent", name: "Sam Ortega" }, "Harbor Property Management")).toBe(false);
    expect(guess({ kind: "agent", name: "Keystone Homes Leasing" })).toBe(false);
    expect(guess({ kind: "agent", name: "Leo Brandt", email: "leo@keystonerealty.com" })).toBe(false);
    expect(guess({ kind: "agent", name: "Leo" })).toBe(false);
    expect(guess({ kind: "office", name: "Sunbelt Group, L.L.C." }, "Sunbelt Group, L.L.C.")).toBe(false);
    expect(guess({ kind: "agent", name: "Maya Chen" }, "Keller Williams Riverside")).toBe(false);
  });
  it("tells names apart", () => {
    expect(personName("Gail Whitfield")).toBe(true);
    expect(personName("Whitfield Holdings LLC")).toBe(false);
    expect(companyName("Okafor Family Trust")).toBe(true);
    expect(companyName("Gail Whitfield")).toBe(false);
    expect(listedByOwner({ contact: undefined, office: undefined }).why).toBe("No agent or office on the listing");
  });
});

describe("owners from property records", () => {
  it("read who owns a house, whether a person or a company, and where they get mail", () => {
    const rec = [{ owner: { names: ["Gail Whitfield"], type: "Individual", mailingAddress: { formattedAddress: "9 Elm St, Reno, NV 89501" } }, ownerOccupied: false }];
    expect(toOwner(rec)).toEqual({ names: ["Gail Whitfield"], type: "Individual", mailing: "9 Elm St, Reno, NV 89501", occupied: false });
    expect(toOwner([{ owner: { names: ["Okafor Holdings LLC"], type: "Organization", mailingAddress: { addressLine1: "1 Bay Rd", city: "Reno", state: "NV", zipCode: "89501" } } }])).toEqual({ names: ["Okafor Holdings LLC"], type: "Organization", mailing: "1 Bay Rd, Reno, NV 89501", occupied: undefined });
    expect(toOwner([{ owner: { names: ["X"], type: "Alien" } }])!.type).toBeUndefined();
    expect(toOwner([])).toBeNull();
    expect(toOwner([{ owner: { names: [] } }])).toBeNull();
    expect(lookupAddress({ address: "2005 Arborside Dr", city: "Austin", state: "TX", zip: "" })).toBe("2005 Arborside Dr, Austin, TX");
  });

  it("mark company-owned from the owner type, or the name when there's no type", () => {
    expect(companyOwned({ names: ["Gail Whitfield"], type: "Individual" })).toBe(false);
    expect(companyOwned({ names: ["Gail Whitfield"], type: "Organization" })).toBe(true);
    expect(companyOwned({ names: ["Moreau Family Trust"] })).toBe(true);
    expect(companyOwned({ names: ["Joan Park"] })).toBe(false);
  });

  it("key one lookup per address however it's typed", () => {
    expect(addressKey("2005 Arborside Drive, Austin, TX 78754")).toBe(addressKey("2005  arborside dr. austin tx 78754"));
    expect(addressKey("1 Main St")).not.toBe(addressKey("2 Main St"));
  });
});

describe("the monthly limit", () => {
  it("stop at the monthly limit and start again the next month", () => {
    expect(nextMonthCount(undefined, "2026-11")).toBe(1);
    expect(nextMonthCount({ month: "2026-11", count: MONTH_LIMIT }, "2026-11")).toBeNull();
    expect(nextMonthCount({ month: "2026-10", count: MONTH_LIMIT }, "2026-11")).toBe(1);
    expect(usedThisMonth({ month: "2026-11", count: 7 }, "2026-11")).toBe(7);
    expect(usedThisMonth({ month: "2026-10", count: 7 }, "2026-11")).toBe(0);
  });
});

describe("sample results", () => {
  const today = "2026-11-27T12:00:00Z";
  it("give made-up samples that fit the search, the same every time", () => {
    const q = { city: "Riverside", state: "CA", minBeds: 3, maxRent: 3200 };
    const a = sampleFinds(q, today);
    expect(a.length).toBeGreaterThan(0);
    expect(a.every((f) => f.bedrooms! >= 3 && f.rent! <= 3200 && f.city === "Riverside" && f.id.startsWith("sample-") && f.propertyType === "Single Family")).toBe(true);
    expect(sampleFinds(q, today)).toEqual(a);
    expect(sampleOwner("1 Main St").names).toEqual(sampleOwner("1 Main St").names);
  });

  it("mix owner listings and managed ones, with phones and emails, and honor every filter", () => {
    const all = sampleFinds({ city: "Riverside", state: "CA", types: ["Single Family", "Townhouse", "Condo"] }, today);
    expect(all.some((f) => f.byOwner)).toBe(true);
    expect(all.some((f) => !f.byOwner && f.contact?.phone && f.contact.email)).toBe(true);
    expect(all.some((f) => f.propertyType === "Townhouse")).toBe(true);
    const course = sampleFinds({ city: "Riverside", state: "CA", minBeds: 3, minSqft: 1100, maxRent: 2000, ownerListed: true }, today);
    expect(course.length).toBeGreaterThan(0);
    expect(course.every((f) => f.byOwner && f.bedrooms! >= 3 && f.sqft! >= 1100 && f.rent! <= 2000 && f.propertyType === "Single Family")).toBe(true);
    expect(sampleFinds({ city: "Riverside", state: "CA", minBaths: 2, maxBeds: 3 }, today).every((f) => f.bathrooms! >= 2 && f.bedrooms! <= 3)).toBe(true);
    const near = sampleFinds({ address: "1 Main St, Fresno, CA 93701", radius: 5 }, today);
    expect(near[0]).toMatchObject({ city: "Fresno", state: "CA", zip: "93701" });
  });

  it("give sample owners that are people or companies, with a mailing address", () => {
    const owners = Array.from({ length: 30 }, (_, i) => sampleOwner(`${i} Oak St, Riverside, CA 92501`));
    expect(owners.some((o) => o.type === "Organization")).toBe(true);
    expect(owners.some((o) => o.type === "Individual")).toBe(true);
    expect(owners.every((o) => o.names.length && o.mailing && !/example/i.test(o.mailing))).toBe(true);
  });
});
