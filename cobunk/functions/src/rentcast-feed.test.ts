import { describe, expect, it } from "vitest";
import { seed } from "../../src/lib/seed";
import { addSearchArea, setSiteFilters } from "../../src/lib/site-search";
import type { AppState } from "../../src/lib/types";
import { toFinds } from "./rentcast";
import { FEED_MAX_PER_ZIP, budgetToday, daysBack, dueZips, feedMark, feedParams, feedZips, fileFinds, findText } from "./rentcast-feed";

// The shape RentCast returned for Charlotte on 2026-12-06 (GET /listings/rental/long-term).
const raw = (i: number, extra: Record<string, unknown> = {}) => ({
  id: `${4100 + i}-Planters-Watch-Dr,-Charlotte,-NC-28278`, formattedAddress: `${4100 + i} Planters Watch Dr, Charlotte, NC 28278`, addressLine1: `${4100 + i} Planters Watch Dr`, addressLine2: null,
  city: "Charlotte", state: "NC", zipCode: "28278", propertyType: "Single Family", bedrooms: 3, bathrooms: 2.5, squareFootage: 1569, status: "Active", price: 2140,
  listingType: "Standard", listedDate: "2026-12-04T00:00:00.000Z", daysOnMarket: 2, ...extra,
});

function company(): AppState {
  let s = seed();
  s = { ...s, posts: [], houses: [], leads: [], activities: [] };
  s = addSearchArea(s, { city: "Charlotte", state: "NC", zip: "28278" });
  s = addSearchArea(s, { city: "Fort Mill", state: "SC", zip: "29715" });
  s = addSearchArea(s, { city: "Charlotte", state: "NC", zip: "" });
  return setSiteFilters(s, { minBeds: "3", exactBeds: true, maxRent: "2500", minSqft: "", housesOnly: true, ownersOnly: true });
}

describe("the RentCast feed", () => {
  it("asks for each pinned ZIP with the company's search", () => {
    const s = company();
    expect(feedZips(s)).toEqual(["28278", "29715"]);
    const f = { minBeds: "3", exactBeds: true, maxRent: "$2,500", minSqft: "", housesOnly: true, ownersOnly: true };
    expect(Object.fromEntries(feedParams("28278", f, 8))).toEqual({ zipCode: "28278", status: "Active", bedrooms: "3:3", price: "*:2500", propertyType: "Single Family", daysOld: "*:8", limit: "100" });
    expect(Object.fromEntries(feedParams("28278", { ...f, exactBeds: false, housesOnly: false, maxRent: "" }, 45))).toEqual({ zipCode: "28278", status: "Active", bedrooms: "3:*", daysOld: "*:30", limit: "100" });
  });

  it("spreads the monthly allowance over the month and checks the longest-waiting ZIPs", () => {
    expect(budgetToday(0, 45, "2026-12-01T12:00:00Z")).toBe(1);
    expect(budgetToday(1, 45, "2026-12-01T12:00:00Z")).toBe(0);
    expect(budgetToday(0, 45, "2026-12-06T12:00:00Z")).toBe(8);
    expect(budgetToday(44, 45, "2026-12-31T12:00:00Z")).toBe(1);
    expect(budgetToday(45, 45, "2026-12-31T12:00:00Z")).toBe(0);
    expect(dueZips(["28278", "29715", "28101"], { "28278": "2026-12-05T12:00:00Z", "29715": "2026-12-01T12:00:00Z" }, 2)).toEqual(["28101", "29715"]);
    expect(daysBack(undefined, "2026-12-06T12:00:00Z")).toBe(30);
    expect(daysBack("2026-11-29T12:00:00Z", "2026-12-06T12:00:00Z")).toBe(8);
    expect(daysBack("2026-01-01T12:00:00Z", "2026-12-06T12:00:00Z")).toBe(30);
  });

  it("files new houses as New finds, once, and leaves out agents when the search wants owners", () => {
    const now = "2026-12-06T12:00:00.000Z";
    const finds = toFinds([raw(1), raw(2, { listingAgent: { name: "Ana Diaz", phone: "7045550100" } }), raw(3)]);
    const r = fileFinds(company(), "28278", finds, now);
    expect([r.added, r.already, r.skipped]).toEqual([2, 0, 1]);
    const post = r.state.posts.find((p) => p.address === "4101 Planters Watch Dr")!;
    expect(post).toMatchObject({ where: "RentCast", city: "Charlotte", state: "NC", zip: "28278", rent: 2140, bedrooms: 3, sqft: 1569, propertyType: "House", who: "owner" });
    expect(post.text).toBe("4101 Planters Watch Dr, Charlotte, NC 28278. 3 bed · 2.5 bath · 1,569 sq ft house for rent at $2,140 a month. Listed Dec 4, from RentCast. No agent or office is listed, so it may be the owner. Look it up on Zillow or Google to reach them.");
    expect(r.state.activities[0]).toMatchObject({ id: feedMark("28278", now), kind: "system", text: "RentCast: 2 new houses for rent in ZIP 28278. They're in Leads → Find leads." });
    // The next morning, the same houses add nothing.
    const again = fileFinds(r.state, "28278", finds, "2026-12-07T12:00:00.000Z");
    expect([again.added, again.already]).toEqual([0, 2]);
    expect(again.state.activities.length).toBe(r.state.activities.length);
    // "Anyone" keeps the agent's listing, with who to call.
    const anyone = fileFinds(setSiteFilters(company(), { ownersOnly: false }), "28278", finds, now);
    expect(anyone.added).toBe(3);
    expect(anyone.state.posts.find((p) => p.address === "4102 Planters Watch Dr")).toMatchObject({ who: "agent", phone: "7045550100", author: "Ana Diaz" });
    expect(findText(finds[1])).toContain("Listed by Ana Diaz, 7045550100.");
  });

  it("adds at most a morning's worth from one ZIP", () => {
    const many = toFinds(Array.from({ length: 40 }, (_, i) => raw(i)));
    expect(fileFinds(company(), "28278", many, "2026-12-06T12:00:00.000Z").added).toBe(FEED_MAX_PER_ZIP);
  });
});
