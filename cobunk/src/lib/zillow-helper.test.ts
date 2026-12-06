// The CoBunk helper on Zillow, CoBunk's side: listings into Leads once, and a sent landlord script counted.
import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import { outreachToday } from "./leads";
import { LANDLORD_SCRIPT, applyZillowEvent, findZillow, markSentByHand, markZillowMessaged, saveZillowListing, zillowConfig, zillowQueue, type ZListing } from "./zillow-helper";
import type { AppState } from "./types";

const NOW = new Date("2026-11-29T15:00:00").toISOString();
const LATER = new Date("2026-11-29T15:45:00").toISOString();
const clean = (): AppState => ({ ...seed(), activities: [], messages: [], tasks: [] });

const birch: ZListing = {
  zpid: "27846512", url: "https://www.zillow.com/homedetails/1234-Birch-Ln-Houston-TX-77008/27846512_zpid/",
  address: "1234 Birch Ln", city: "Houston", state: "TX", zip: "77008", rent: 1850, beds: 3, baths: 2, sqft: 1420, homeType: "House",
  forRent: true, building: false, who: "owner", whoWords: "Listed by property owner",
};

describe("saving Zillow listings to Leads", () => {
  it("adds the home with its rent, beds, baths, link and who listed it", () => {
    const r = saveZillowListing(clean(), birch, NOW);
    expect(r.outcome).toBe("added");
    const lead = r.state.leads.find((l) => l.id === r.leadId)!;
    const house = r.state.houses.find((h) => h.id === lead.houseId)!;
    expect(house).toMatchObject({ address: "1234 Birch Ln", city: "Houston", state: "TX", zip: "77008", bedrooms: 3, bathrooms: 2, askingRent: 1850, source: "listing", listingUrl: birch.url });
    expect(r.state.people.find((p) => p.id === lead.personId)?.name).toBe("Owner of 1234 Birch Ln");
    const post = r.state.posts.find((p) => p.leadId === lead.id)!;
    expect(post).toMatchObject({ site: "zillow", who: "owner", whoFrom: "Listed by property owner", sqft: 1420, url: birch.url });
  });

  it("skips a home already in Leads, by its Zillow id, link or address", () => {
    const first = saveZillowListing(clean(), birch, NOW);
    for (const again of [birch, { ...birch, url: undefined }, { ...birch, zpid: undefined, url: undefined, address: "1234 birch lane" }]) {
      const r = saveZillowListing(first.state, again, LATER);
      expect(r.outcome).toBe("already");
      expect(r.leadId).toBe(first.leadId);
      expect(r.state).toBe(first.state);
    }
    expect(findZillow(first.state, { who: "unknown", url: birch.url })).toEqual({ leadId: first.leadId });
  });

  it("keeps the listing's photo on the house and the post, and fills it in later if it was missing", () => {
    const pic = "https://photos.zillowstatic.com/fp/8a1b2c3d-cc_ft_1536.jpg";
    const r = saveZillowListing(clean(), { ...birch, photo: pic }, NOW);
    const houseOf = (s: AppState, leadId?: string) => s.houses.find((h) => h.id === s.leads.find((l) => l.id === leadId)?.houseId)!;
    expect(houseOf(r.state, r.leadId).photo).toBe(pic);
    expect(r.state.posts.find((p) => p.leadId === r.leadId)?.photo).toBe(pic);
    const bare = saveZillowListing(clean(), birch, NOW);
    expect(houseOf(bare.state, bare.leadId).photo).toBeUndefined();
    const later = saveZillowListing(bare.state, { ...birch, photo: pic }, LATER);
    expect(later.outcome).toBe("already");
    expect(houseOf(later.state, bare.leadId).photo).toBe(pic);
    const other = "https://photos.zillowstatic.com/fp/ffff-cc_ft_1536.jpg";
    expect(houseOf(saveZillowListing(later.state, { ...birch, photo: other }, LATER).state, bare.leadId).photo).toBe(pic);
    const bad = saveZillowListing(clean(), { ...birch, photo: "https://evil.example/x.jpg" }, NOW);
    expect(houseOf(bad.state, bad.leadId).photo).toBeUndefined();
  });

  it("names a property manager, and skips a home with no address", () => {
    const r = saveZillowListing(clean(), { ...birch, who: "manager", whoWords: "Listed by Bayou City Leasing LLC", listedByName: "Bayou City Leasing LLC" }, NOW);
    expect(r.state.people.find((p) => p.id === r.state.leads.find((l) => l.id === r.leadId)?.personId)?.name).toBe("Bayou City Leasing LLC");
    expect(r.state.posts.find((p) => p.leadId === r.leadId)?.who).toBe("agent");
    expect(saveZillowListing(clean(), { ...birch, address: undefined }, NOW).outcome).toBe("skipped");
  });

  it("saves a search page at once and says what happened", () => {
    const s = saveZillowListing(clean(), birch, NOW).state;
    const r = applyZillowEvent(s, { id: "ze-1", kind: "save", listings: [birch, { ...birch, zpid: "27990011", url: "https://www.zillow.com/homedetails/88-Oak-St-Houston-TX-77009/27990011_zpid/", address: "88 Oak St", who: "unknown" }, { who: "unknown" }] }, NOW);
    expect(r.result).toMatchObject({ outcome: "saved", detail: "1 added to Leads, 1 already in Leads, 1 skipped (no address)." });
  });
});

describe("the landlord message and today's owners", () => {
  it("hands the helper the book's script and the company's details", () => {
    const c = zillowConfig(clean());
    expect(c.template).toBe("Hi, I run an organization that houses veterans. This property looks perfect for our needs. Are you open to an organization being the leaseholder?");
    expect(c.vars.company).toBe(seed().org.name);
    expect(c.filters).toEqual({ minBeds: 3, minSqft: 1100, maxRent: 2000, housesOnly: true, ownersOnly: true, exactBeds: false });
  });

  it("marks the lead messaged, counts it in today's owners and sets the nudges, once", () => {
    const s0 = clean();
    const before = outreachToday(s0, NOW).count;
    const r = markZillowMessaged(s0, { listing: birch, text: LANDLORD_SCRIPT }, NOW);
    expect(r.outcome).toBe("marked");
    expect(outreachToday(r.state, NOW).count).toBe(before + 1);
    expect(outreachToday(r.state, NOW).leadIds).toContain(r.leadId);
    expect(r.state.posts.find((p) => p.leadId === r.leadId)?.status).toBe("messaged");
    expect(r.state.activities.filter((a) => a.kind === "listing-message")).toHaveLength(1);
    expect(r.state.tasks.filter((t) => t.followUp?.leadId === r.leadId)).toHaveLength(2);
    // The same message reported twice is logged once.
    const twice = markZillowMessaged(r.state, { listing: birch, text: LANDLORD_SCRIPT }, new Date("2026-11-29T15:05:00").toISOString());
    expect(twice.outcome).toBe("already");
    expect(twice.state.activities.filter((a) => a.kind === "listing-message")).toHaveLength(1);
  });

  it("lists the Zillow homes still to message, owners first, then today's", () => {
    let s = saveZillowListing(clean(), { ...birch, who: "unknown", whoWords: "" }, NOW).state;
    const oak = saveZillowListing(s, { ...birch, zpid: "27990011", url: "https://www.zillow.com/homedetails/88-Oak-St-Houston-TX-77009/27990011_zpid/", address: "88 Oak St" }, NOW);
    s = oak.state;
    let q = zillowQueue(s, NOW);
    expect(q.toMessage.map((r) => r.address)).toEqual(["88 Oak St", "1234 Birch Ln"]);
    s = markSentByHand(s, oak.leadId!, NOW);
    q = zillowQueue(s, LATER);
    expect(q.toMessage.map((r) => r.address)).toEqual(["1234 Birch Ln"]);
    expect(q.messagedToday.map((r) => r.address)).toEqual(["88 Oak St"]);
  });
});
