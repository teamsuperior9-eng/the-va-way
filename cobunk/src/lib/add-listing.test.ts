import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import { addPastedListing, markPostMessaged, savePost } from "./ops-grow";
import { postDraft } from "./grow";
import { leadRows } from "./leads";

const NOW = "2026-11-28T15:00:00.000Z";
const ZILLOW = `4521 Magnolia Ave, Riverside, CA 92506
$1,950/mo
4 bd 2 ba 1,620 sqft
Listed by property owner
Dana Whitlock`;
const AGENT = `1180 Pine Crest Dr, Moreno Valley, CA 92557
$1,900/mo
3 bds 2 ba 1,400 sqft
Listed by management company`;

describe("Add a listing", () => {
  it("files a Zillow listing as a New find with its link and a first message", () => {
    const s0 = seed();
    const url = "https://www.zillow.com/homedetails/4521-Magnolia-Ave/1_zpid/";
    const a = addPastedListing(s0, { text: ZILLOW, url }, NOW);
    expect(a.duplicate).toBe(false);
    const p = a.state.posts.find((x) => x.id === a.postId)!;
    expect(p).toMatchObject({ site: "zillow", url, where: "Zillow", address: "4521 Magnolia Ave", city: "Riverside", state: "CA", zip: "92506", rent: 1950, bedrooms: 4, sqft: 1620, author: "Dana Whitlock", who: "owner", status: "new" });
    expect(p.draft).toMatch(/^Hi Dana, I saw your 4-bedroom in Riverside\. I'm not an agent\./);
    expect(p.draft).not.toMatch(/\bonly\b|guarantee/i);
    const row = leadRows(a.state).find((r) => r.post?.id === a.postId)!;
    expect(row).toMatchObject({ stage: "found", source: "listing" });

    // Once per link, once per address.
    expect(addPastedListing(a.state, { text: "anything", url }, NOW)).toMatchObject({ duplicate: true, postId: a.postId });
    expect(addPastedListing(a.state, { text: ZILLOW, url: "https://www.zillow.com/other/2_zpid/" }, NOW)).toMatchObject({ duplicate: true, postId: a.postId });

    // Make it a lead: the link stays on the house (House.listingUrl).
    const s = savePost(a.state, a.postId, { address: p.address! }, NOW);
    const lead = s.leads.find((l) => l.id === s.posts.find((x) => x.id === a.postId)!.leadId)!;
    expect(s.houses.find((h) => h.id === lead.houseId)).toMatchObject({ address: "4521 Magnolia Ave", city: "Riverside", state: "CA", zip: "92506", source: "listing", listingUrl: url, askingRent: 1950, bathrooms: 2 });
    // The same house pasted again from another site opens the lead.
    expect(addPastedListing(s, { text: "4521 Magnolia Ave, Riverside, CA 92506. 4 bed house $1,950", url: "https://inlandempire.craigslist.org/apa/d/x/1.html" }, NOW)).toMatchObject({ duplicate: true, leadId: lead.id });
    const m = markPostMessaged(s, a.postId, NOW);
    expect(m.activities[0].text).toMatch(/on Zillow/);
  });

  it("marks a management company's listing as an agent and doesn't write the owner message", () => {
    const a = addPastedListing(seed(), { text: AGENT, url: "https://www.zillow.com/homedetails/x/3_zpid/" }, NOW);
    const p = a.state.posts.find((x) => x.id === a.postId)!;
    expect(p).toMatchObject({ who: "agent", author: "Agent or office" });
    expect(p.whoFrom).toMatch(/management company/i);
    expect(p.draft).not.toMatch(/not an agent/);
    expect(p.draft).toMatch(/Would the owner consider/);
  });

  it("keeps Facebook posts working, and skips single rooms", () => {
    const a = addPastedListing(seed(), { text: "3 bed house for rent by owner, $1,600. Text 555-010-7777", url: "https://www.facebook.com/marketplace/item/9/", author: "Ann B.", where: "Marketplace" }, NOW);
    const p = a.state.posts.find((x) => x.id === a.postId)!;
    expect(p).toMatchObject({ site: "facebook", where: "Marketplace", author: "Ann B.", who: "owner", rent: 1600, phone: "555-010-7777" });
    expect(leadRows(a.state).find((r) => r.post?.id === a.postId)!.source).toBe("facebook");
    const room = addPastedListing(seed(), { text: "Renting one room in my house, $650" }, NOW);
    expect(room.state.posts.find((x) => x.id === room.postId)!.status).toBe("skipped");
  });

  it("says just Hi when the listing names no one", () => {
    expect(postDraft(seed(), { who: "owner", bedrooms: 3, area: "Perris", author: "Owner" })).toMatch(/^Hi, I saw your 3-bedroom in Perris\./);
  });
});
