// The CoBunk helper's Facebook Marketplace rules (extension/mrules.js, a classic script that sets
// globalThis.CoBunkMarketRules). The labels are ones Marketplace showed for Charlotte rentals on 2026-12-06.
import { beforeAll, describe, expect, it } from "vitest";
import { seed } from "./seed";
import { fileMarketListings, marketUrl, readMarketListings } from "./marketplace";

type Card = { id: string; url: string; title: string; rent?: number; city: string; state: string; beds?: number; baths?: number; kind: string; justListed: boolean };
type Rules = {
  isRentalsPage: (url: string) => boolean;
  ownersOnly: (url: string) => boolean;
  kindOf: (title: string) => string;
  parseCard: (label: string | null) => Card | null;
  courseMisses: (l: Partial<Card>, f?: unknown) => string[];
  tally: (list: Card[], f?: unknown) => { seen: number; fits: Card[]; rooms: number; other: number };
};
let R: Rules;

beforeAll(async () => {
  // @ts-expect-error a plain script with no types
  await import("../../extension/mrules.js");
  R = (globalThis as unknown as { CoBunkMarketRules: Rules }).CoBunkMarketRules;
});

const LABELS = [
  "3 Beds 1 Bath - House, $1,500, Charlotte, NC, listing 1162735772865416",
  "Private room for rent, $900, Charlotte, NC, listing 1657305062657034",
  "Just listed, Habitación privada en alquiler, $700, Charlotte, NC, listing 2178428019709038",
  "Just listed, 10 habitaciones 0 baños - Casa, $600, Charlotte, NC, listing 1177261345034412",
  "4 Beds 2 Baths - House, $2,100, Fort Mill, SC, listing 1234567890123456",
  "3 Beds 2.5 Baths - Townhouse, $1,900, Charlotte, NC, listing 2234567890123456",
  "3 Beds 2 Baths - House, $2,900, Matthews, NC, listing 3234567890123456",
];
const SEARCH = { minBeds: 3, exactBeds: true, maxRent: 2500, housesOnly: true, ownersOnly: true };

describe("reading Marketplace rental results", () => {
  it("knows a rentals search page and its owners filter", () => {
    expect(R.isRentalsPage("https://www.facebook.com/marketplace/charlotte/propertyrentals?maxPrice=2500&isC2CListingOnly=1")).toBe(true);
    expect(R.isRentalsPage("https://www.facebook.com/marketplace/category/propertyrentals")).toBe(true);
    expect(R.isRentalsPage("https://www.facebook.com/marketplace/propertyrentals/")).toBe(true);
    expect(R.isRentalsPage("https://www.facebook.com/marketplace/item/1162735772865416/")).toBe(false);
    expect(R.isRentalsPage("https://www.facebook.com/groups/123")).toBe(false);
    expect(R.ownersOnly("https://www.facebook.com/marketplace/charlotte/propertyrentals?isC2CListingOnly=1")).toBe(true);
    expect(R.ownersOnly("https://www.facebook.com/marketplace/charlotte/propertyrentals")).toBe(false);
  });

  it("reads each result's label", () => {
    expect(R.parseCard(LABELS[0])).toEqual({ id: "1162735772865416", url: "https://www.facebook.com/marketplace/item/1162735772865416/", title: "3 Beds 1 Bath - House", rent: 1500, city: "Charlotte", state: "NC", beds: 3, baths: 1, kind: "House", justListed: false });
    expect(R.parseCard(LABELS[1])).toMatchObject({ title: "Private room for rent", rent: 900, kind: "Room", beds: undefined });
    expect(R.parseCard(LABELS[2])).toMatchObject({ title: "Habitación privada en alquiler", kind: "Room", justListed: true });
    expect(R.parseCard(LABELS[3])).toMatchObject({ beds: 10, baths: 0, kind: "House", justListed: true });
    expect(R.parseCard(LABELS[5])).toMatchObject({ beds: 3, baths: 2.5, kind: "Townhouse" });
    expect(R.parseCard("Shop now, Nike shoes")).toBeNull();
    expect(R.parseCard(null)).toBeNull();
  });

  it("keeps the whole houses that fit the search and counts the rooms", () => {
    const cards = LABELS.map((l) => R.parseCard(l)!);
    expect(R.courseMisses(cards[1], SEARCH)).toEqual(["A room, not a whole home"]);
    expect(R.courseMisses(cards[4], SEARCH)).toEqual(["4 bedrooms (over 3)"]);
    expect(R.courseMisses(cards[5], SEARCH)).toEqual(["Townhouse, not a house"]);
    expect(R.courseMisses(cards[6], SEARCH)).toEqual(["$2,900 rent (over $2,500)"]);
    const t = R.tally(cards, SEARCH);
    expect(t.fits.map((c) => c.id)).toEqual(["1162735772865416"]);
    expect([t.seen, t.rooms, t.other]).toEqual([7, 2, 4]);
    // "At least 3" lets the 4-bedroom and the 10-bedroom house in.
    expect(R.tally(cards, { ...SEARCH, exactBeds: false }).fits.length).toBe(3);
  });
});

describe("saving Marketplace houses to Leads", () => {
  it("files each house once, with its Marketplace link", () => {
    const list = readMarketListings([
      { ...{ id: "1162735772865416", title: "3 Beds 1 Bath - House", rent: 1500, city: "Charlotte", state: "nc", beds: 3, baths: 1, kind: "House" }, owners: true },
      { id: "1162735772865416", title: "twice" },
      { id: "1657305062657034", title: "Private room for rent", kind: "Room" },
      { id: "javascript:alert(1)", title: "bad" },
    ]);
    expect(list).toEqual([{ id: "1162735772865416", title: "3 Beds 1 Bath - House", rent: 1500, city: "Charlotte", state: "NC", beds: 3, baths: 1, kind: "House", owners: true }]);
    const s0 = { ...seed(), posts: [] };
    const r = fileMarketListings(s0, list, "2026-12-06T12:00:00.000Z");
    expect([r.added, r.already]).toEqual([1, 0]);
    expect(r.state.posts[0]).toMatchObject({ url: marketUrl("1162735772865416"), where: "Facebook Marketplace", site: "facebook", rent: 1500, bedrooms: 3, city: "Charlotte", state: "NC", who: "owner", title: "3 Beds 1 Bath - House" });
    expect(r.state.posts[0].text).toBe("3 Beds 1 Bath - House, $1,500 a month, in Charlotte, NC. From Facebook Marketplace (listings from individuals only). Open it to see the address and message the owner.");
    const again = fileMarketListings(r.state, list, "2026-12-07T12:00:00.000Z");
    expect([again.added, again.already]).toEqual([0, 1]);
    expect(readMarketListings("nope")).toEqual([]);
  });
});
