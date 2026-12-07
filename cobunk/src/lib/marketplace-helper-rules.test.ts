// The CoBunk helper's Facebook Marketplace rules (extension/mrules.js, a classic script that sets
// globalThis.CoBunkMarketRules) and what CoBunk saves from them (marketplace.ts). The labels and the listing page are
// shaped like what Marketplace showed for Charlotte rentals on 2026-12-06; names and numbers are changed.
import { beforeAll, describe, expect, it } from "vitest";
import { seed } from "./seed";
import { fileMarketListings, judgeMarket, marketMessage, marketRead, marketUrl, readMarketListings } from "./marketplace";
import type { SiteFilters } from "./types";

type Card = { id: string; url: string; title: string; rent?: number; city: string; state: string; beds?: number; baths?: number; kind: string; justListed: boolean };
type Rules = {
  isRentalsPage: (url: string) => boolean;
  itemId: (url: string) => string;
  ownersOnly: (url: string) => boolean;
  kindOf: (title: string) => string;
  parseCard: (label: string | null) => Card | null;
  courseMisses: (l: Partial<Card>, f?: unknown) => string[];
  tally: (list: Card[], f?: unknown) => { seen: number; fits: Card[]; rooms: number; other: number };
  readItem: (pageText: string, title: string) => { text: string; seller: string };
  keepChecked: (raw: unknown, now: number) => Record<string, { o: string; t: number }>;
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
const FILTERS: SiteFilters = { minBeds: "3", minSqft: "", maxRent: "2500", housesOnly: true, ownersOnly: true, exactBeds: true };

/** A listing's page as document.body.innerText gives it, after "See more" was pressed. */
const page = (description: string, seller = "Pat Lee") => [
  "Marketplace", "Browse all", "Categories", "Vehicles", "Property Rentals", "Home Sales",
  "3 Beds 2 Baths - House", "$1,552 / Month", "Rentals", "Charlotte, NC", "Listed over a week ago · Available 2026/12/31", "Message",
  "Unit Details", "House", "3 beds · 2 baths", "Gas heating", "In-unit laundry", "Rental Location", "Charlotte, NC", "Location is approximate",
  "Description", `${description} See less`,
  "Getting Around", "Provided by Walk Score®︎", "Walk Score®︎", "31 out of 100", "Most errands require a car.", "Ad",
  "Seller information", "Seller details", seller, "Joined Facebook in 2025",
  "Report this listing if you think it discriminates against people.", "Send seller a message", "Today's picks", "$6", "Pink T-Shirt",
].join("\n");

describe("reading Marketplace rental results", () => {
  it("knows a rentals search, its categories, a listing's page and the owners filter", () => {
    expect(R.isRentalsPage("https://www.facebook.com/marketplace/charlotte/propertyrentals?maxPrice=2500&isC2CListingOnly=1")).toBe(true);
    expect(R.isRentalsPage("https://www.facebook.com/marketplace/category/propertyrentals")).toBe(true);
    expect(R.isRentalsPage("https://www.facebook.com/marketplace/propertyrentals/")).toBe(true);
    expect(R.isRentalsPage("https://www.facebook.com/marketplace/charlotte/houses-for-rent/")).toBe(true);
    expect(R.isRentalsPage("https://www.facebook.com/marketplace/charlotte/3-bedroom-houses/?maxPrice=2500")).toBe(true);
    expect(R.isRentalsPage("https://www.facebook.com/marketplace/item/1162735772865416/")).toBe(false);
    expect(R.isRentalsPage("https://www.facebook.com/marketplace/charlotte/vehicles/")).toBe(false);
    expect(R.isRentalsPage("https://www.facebook.com/groups/123")).toBe(false);
    expect(R.itemId("https://www.facebook.com/marketplace/item/1162735772865416/?ref=search")).toBe("1162735772865416");
    expect(R.itemId("https://www.facebook.com/marketplace/charlotte/houses-for-rent/")).toBe("");
    expect(R.ownersOnly("https://www.facebook.com/marketplace/charlotte/propertyrentals?isC2CListingOnly=1")).toBe(true);
    expect(R.ownersOnly("https://www.facebook.com/marketplace/charlotte/propertyrentals")).toBe(false);
  });

  it("reads each result's label", () => {
    expect(R.parseCard(LABELS[0])).toEqual({ id: "1162735772865416", url: "https://www.facebook.com/marketplace/item/1162735772865416/", title: "3 Beds 1 Bath - House", rent: 1500, city: "Charlotte", state: "NC", beds: 3, baths: 1, kind: "House", justListed: false });
    expect(R.parseCard(LABELS[1])).toMatchObject({ title: "Private room for rent", rent: 900, kind: "Room", beds: undefined });
    expect(R.parseCard(LABELS[2])).toMatchObject({ title: "Habitación privada en alquiler", kind: "Room", justListed: true });
    expect(R.parseCard(LABELS[3])).toMatchObject({ beds: 10, baths: 0, kind: "House", justListed: true });
    expect(R.parseCard(LABELS[5])).toMatchObject({ beds: 3, baths: 2.5, kind: "Townhouse" });
    expect(R.parseCard("3bedroom 2 full bath house, $1,500, Huntersville, NC, listing 4234567890123456")).toMatchObject({ beds: 3, baths: 2, kind: "House" });
    expect(R.parseCard("4 Beds 2 Baths House, $2,000, Charlotte, NC, listing 5234567890123456")).toMatchObject({ beds: 4, baths: 2, kind: "House" });
    expect(R.parseCard("Shop now, Nike shoes")).toBeNull();
    expect(R.parseCard(null)).toBeNull();
  });

  it("counts the whole houses that fit the search and the rooms", () => {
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

  it("cuts the listing out of its page: details, the whole description and the seller", () => {
    const r = R.readItem(page("PLEASE CONTACT T. R. SAMPLE REALTY AND ASK FOR DANA! Fenced yard. Lawn care included."), "3 Beds 2 Baths - House");
    expect(r.seller).toBe("Pat Lee");
    expect(r.text.startsWith("3 Beds 2 Baths - House\n$1,552 / Month")).toBe(true);
    expect(r.text).toContain("Description\nPLEASE CONTACT T. R. SAMPLE REALTY AND ASK FOR DANA! Fenced yard. Lawn care included.\n");
    expect(r.text).toContain("Seller details\nPat Lee\nJoined Facebook in 2025");
    for (const gone of ["Walk Score", "Today's picks", "Pink T-Shirt", "See less", "Vehicles", "\nMessage\n", "Location is approximate"]) expect(r.text).not.toContain(gone);
    // The title may differ from the page's: it still finds the listing by its details.
    expect(R.readItem(page("Nice home."), "Something else").text).toContain("Unit Details");
    // Before Facebook draws the listing there is nothing to read.
    expect(R.readItem("Marketplace\nBrowse all\nLoading…", "3 Beds 2 Baths - House")).toEqual({ text: "", seller: "" });
  });
});

describe("checking and saving Marketplace houses", () => {
  const card = { id: "1162735772865416", title: "3 Beds 2 Baths - House", rent: 1552, city: "Charlotte", state: "NC", beds: 3, baths: 2, kind: "House", owners: false };
  const listing = (description: string, extra: Record<string, unknown> = {}) => {
    const r = { ...card, ...extra };
    return { ...r, ...R.readItem(page(description), "3 Beds 2 Baths - House") };
  };

  it("keeps the listing's words and the seller, Marketplace ids only", () => {
    const list = readMarketListings([listing("Our family home, no pets."), { id: card.id, title: "twice" }, { id: "javascript:alert(1)", title: "bad" }]);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: card.id, seller: "Pat Lee", kind: "House", owners: false });
    expect(list[0].text).toContain("Our family home, no pets.");
    expect(readMarketListings("nope")).toEqual([]);
  });

  it("tells an owner from a realtor, broker, manager or rental company by reading the whole listing", () => {
    const judge = (description: string, extra: Record<string, unknown> = {}) => {
      const l = readMarketListings([listing(description, extra)])[0];
      return judgeMarket(l, marketRead(l), FILTERS);
    };
    expect(judge("PLEASE CONTACT T. R. SAMPLE REALTY AND ASK FOR DANA! Fenced yard.")).toMatchObject({ outcome: "agent", why: 'an agent or company: it says "REALTY"' });
    expect(judge("Call our leasing office to apply.")).toMatchObject({ outcome: "agent" });
    expect(judge("Professionally managed. Schedule a self-guided tour on Rently today.")).toMatchObject({ outcome: "agent" });
    expect(judge("Invitation Homes: apply online, pets welcome.")).toMatchObject({ outcome: "agent", why: 'an agent or company: it says "Invitation Homes"' });
    expect(judge("I'm the owner. No agents please. Quiet street, fenced yard.")).toEqual({ id: card.id, outcome: "saved" });
    expect(judge("Room for rent in my house, utilities included.")).toMatchObject({ outcome: "room" });
    expect(judge("My house, big yard.", { beds: 4, title: "4 Beds 2 Baths - House" })).toMatchObject({ outcome: "miss", why: "4 bedrooms (over 3)" });
    expect(judge("My house.", { rent: 2900 })).toMatchObject({ outcome: "miss", why: "$2,900 rent (over $2,500)" });
    expect(judgeMarket({ ...card, owners: false, kind: "House" }, marketRead({ ...card, owners: false, kind: "House" }), FILTERS)).toMatchObject({ outcome: "unread" });
  });

  it("skips a house for sale that shows up among the rentals", () => {
    const text = "3 Beds 2.5 Baths - House\n$1,067\nHome sales\n3416 Sample Ct, Charlotte, NC\nProperty Details\nHouse\n3 beds · 2 baths\nHome Location\nCharlotte, NC, 28216\nDescription\nYou deserve a quality home that you can shape to fit your personality.\nSeller information\nSeller details\nPat Lee";
    const l = readMarketListings([{ ...card, kind: "House", text, seller: "Pat Lee" }])[0];
    expect(judgeMarket(l, marketRead(l), FILTERS)).toMatchObject({ outcome: "miss", why: "for sale, not for rent" });
    const rental = text.replace("$1,067\nHome sales", "$1,067 / Month\nRentals").replace("Home Location", "Rental Location");
    const r = readMarketListings([{ ...card, kind: "House", text: rental, seller: "Pat Lee" }])[0];
    expect(judgeMarket(r, marketRead(r), FILTERS)).toMatchObject({ outcome: "saved" });
  });

  it("files only the owners, with the listing's words, once per link", () => {
    const list = readMarketListings([
      listing("I'm the owner. Quiet street, fenced yard."),
      listing("PLEASE CONTACT T. R. SAMPLE REALTY AND ASK FOR DANA!", { id: "2234567890123456" }),
      listing("Room for rent in my house.", { id: "3234567890123456", title: "Private room for rent", kind: "Room" }),
    ]);
    const s0 = { ...seed(), posts: [] };
    const r = fileMarketListings(s0, list, FILTERS, "2026-12-06T12:00:00.000Z");
    expect(r.results.map((x) => x.outcome)).toEqual(["saved", "agent", "room"]);
    expect(r.state.posts).toHaveLength(1);
    expect(r.state.posts[0]).toMatchObject({ url: marketUrl(card.id), where: "Facebook Marketplace", site: "facebook", rent: 1552, bedrooms: 3, city: "Charlotte", state: "NC", who: "owner", author: "Pat Lee", title: "3 Beds 2 Baths - House" });
    expect(r.state.posts[0].text).toMatch(/^3 Beds 2 Baths - House, \$1,552 a month, in Charlotte, NC\. From Facebook Marketplace\. Open it to see the address and message the owner\.\n\n3 Beds 2 Baths - House\n/);
    expect(r.state.posts[0].text).toContain("I'm the owner. Quiet street, fenced yard.");
    expect(marketMessage(r.results)).toBe("Saved 1 owner to Leads › Find leads. Skipped 1 agent or company, 1 room.");
    const again = fileMarketListings(r.state, list.slice(0, 1), FILTERS, "2026-12-07T12:00:00.000Z");
    expect(again.results).toEqual([{ id: card.id, outcome: "already" }]);
    expect(marketMessage(again.results)).toBe("No new owners. 1 was saved before.");
  });
});

describe("the houses the panel already checked", () => {
  const DAY = 86400000;
  const now = Date.UTC(2026, 11, 7);

  it("keeps them between visits, but not ones that didn't open, old ones, or junk", () => {
    const kept = R.keepChecked({
      "1162735772865416": { o: "saved", t: now - DAY },
      "1657305062657034": { o: "agent", t: now - 29 * DAY },
      "1000000000000001": { o: "miss", t: now - 31 * DAY },
      "1000000000000002": { o: "unread", t: now },
      "not-an-id": { o: "saved", t: now },
      "1000000000000003": { o: "saved" },
    }, now);
    expect(Object.keys(kept).sort()).toEqual(["1162735772865416", "1657305062657034"]);
    expect(kept["1657305062657034"]).toEqual({ o: "agent", t: now - 29 * DAY });
    expect(R.keepChecked(null, now)).toEqual({});
  });

  it("keeps only the newest 3000", () => {
    const raw: Record<string, { o: string; t: number }> = {};
    for (let i = 0; i < 3005; i += 1) raw[String(1000000000000000 + i)] = { o: "saved", t: now - i * 1000 };
    const kept = R.keepChecked(raw, now);
    expect(Object.keys(kept)).toHaveLength(3000);
    expect(kept["1000000000000000"]).toBeDefined();
    expect(kept["1000000000003004"]).toBeUndefined();
  });
});
