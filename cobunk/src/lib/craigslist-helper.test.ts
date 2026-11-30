// The CoBunk helper on Craigslist, CoBunk's side: listings into Leads once, a sent outreach email counted, and the
// open room written up for rooms & shares.
import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import { outreachToday } from "./leads";
import { addSearchArea } from "./site-search";
import { openRooms } from "./fb-posting";
import {
  OUTSIDE_SCRIPT, applyCraigslistEvent, clTitle, craigslistAddress, craigslistConfig, craigslistPostJob, craigslistQueue, craigslistRooms,
  craigslistSiteFor, findCraigslist, helperNewer, markCraigslistSent, recordCraigslistPost, saveCraigslistListing, type CListing,
} from "./craigslist-helper";
import type { AppState } from "./types";

const NOW = new Date("2026-11-29T15:00:00").toISOString();
const LATER = new Date("2026-11-29T15:45:00").toISOString();
const TODAY = "2026-11-27";
const clean = (): AppState => ({ ...seed(), activities: [], messages: [], tasks: [] });

const peach: CListing = {
  postId: "7891234567", url: "https://www.craigslist.org/view/d/houston-3br-2ba-house-clear-lake/7891234567", title: "3BR 2BA house near Clear Lake",
  address: "1107 Peachford Ln", area: "Clear Lake", city: "Houston", state: "TX", zip: "77062", rent: 1795, beds: 3, baths: 2, sqft: 1811, homeType: "House",
  who: "owner", whoWords: "I am the owner", poster: "Dana",
};

describe("Brandi's outreach script", () => {
  it("is the Launch Pack's script for landlords outside Zillow, with its subject", () => {
    expect(OUTSIDE_SCRIPT.subject).toBe("Quick question about your rental property");
    expect(OUTSIDE_SCRIPT.body.startsWith("Hi [Owner’s Name],\nMy name is [Your Name]")).toBe(true);
    expect(OUTSIDE_SCRIPT.body.endsWith("[Your Full Name]\n[Your Contact Info]")).toBe(true);
    expect(craigslistConfig()).toEqual({ template: OUTSIDE_SCRIPT.body, subject: OUTSIDE_SCRIPT.subject });
  });
});

describe("saving Craigslist listings to Leads", () => {
  it("adds the house with its rent, beds, baths, link and who posted it", () => {
    const r = saveCraigslistListing(clean(), peach, NOW);
    expect(r.outcome).toBe("added");
    const lead = r.state.leads.find((l) => l.id === r.leadId)!;
    const house = r.state.houses.find((h) => h.id === lead.houseId)!;
    expect(house).toMatchObject({ address: "1107 Peachford Ln", bedrooms: 3, bathrooms: 2, askingRent: 1795, listingUrl: peach.url });
    expect(r.state.people.find((p) => p.id === lead.personId)?.name).toBe("Dana");
    expect(r.state.posts.find((p) => p.leadId === lead.id)).toMatchObject({ site: "craigslist", who: "owner", url: peach.url });
  });

  it("skips a house already in Leads, by its link or its street address", () => {
    const first = saveCraigslistListing(clean(), peach, NOW);
    for (const again of [peach, { ...peach, url: "https://houston.craigslist.org/hou/apa/d/x/7891234567.html", address: "1107 peachford lane" }]) {
      const r = saveCraigslistListing(first.state, again, LATER);
      expect(r.outcome).toBe("already");
      expect(r.leadId).toBe(first.leadId);
      expect(r.state).toBe(first.state);
    }
    expect(findCraigslist(first.state, { who: "unknown", url: peach.url })).toEqual({ leadId: first.leadId });
  });

  it("keeps the listing's photo on the house and the post, and fills it in later if it was missing", () => {
    const pic = "https://images.craigslist.org/00a0a_kQx1_600x450.jpg";
    const houseOf = (s: AppState, leadId?: string) => s.houses.find((h) => h.id === s.leads.find((l) => l.id === leadId)?.houseId)!;
    const r = saveCraigslistListing(clean(), { ...peach, photo: pic }, NOW);
    expect(houseOf(r.state, r.leadId).photo).toBe(pic);
    expect(r.state.posts.find((p) => p.leadId === r.leadId)?.photo).toBe(pic);
    const bare = saveCraigslistListing(clean(), peach, NOW);
    const later = saveCraigslistListing(bare.state, { ...peach, photo: pic }, LATER);
    expect(later.outcome).toBe("already");
    expect(houseOf(later.state, bare.leadId).photo).toBe(pic);
    const bad = saveCraigslistListing(clean(), { ...peach, photo: "https://evil.example/x.jpg" }, NOW);
    expect(houseOf(bad.state, bad.leadId).photo).toBeUndefined();
  });

  it("files a post with no street address under its title and area, and a company's post under the company", () => {
    const noStreet = { ...peach, address: undefined, poster: undefined, who: "unknown" as const };
    expect(craigslistAddress(noStreet)).toBe("3BR 2BA house near Clear Lake (Clear Lake)");
    const r = saveCraigslistListing(clean(), noStreet, NOW);
    expect(r.outcome).toBe("added");
    const lead = r.state.leads.find((l) => l.id === r.leadId)!;
    expect(r.state.people.find((p) => p.id === lead.personId)?.name).toBe("Owner of 3BR 2BA house near Clear Lake (Clear Lake)");
    const co = saveCraigslistListing(clean(), { ...peach, poster: "GMG Residential", who: "manager" }, NOW);
    expect(co.state.posts.find((p) => p.leadId === co.leadId)?.who).toBe("agent");
  });

  it("skips a listing with no link", () => {
    const s = clean();
    expect(saveCraigslistListing(s, { ...peach, url: undefined }, NOW)).toMatchObject({ outcome: "skipped", state: s });
  });
});

describe("the outreach email (counts in today's owners)", () => {
  it("logs it once, sets the follow-ups, and counts it", () => {
    const s = clean();
    const before = outreachToday(s, NOW).count;
    const r = applyCraigslistEvent(s, { id: "e1", site: "craigslist", kind: "message", listing: peach, text: "Hi Dana, …" }, NOW);
    expect(r.result.outcome).toBe("marked");
    expect(r.result.detail).toMatch(/counts in today's owners/);
    expect(outreachToday(r.state, NOW).count).toBe(before + 1);
    expect(r.state.activities.filter((a) => a.kind === "listing-message")).toHaveLength(1);
    expect(r.state.tasks.length).toBeGreaterThan(0);
    const again = applyCraigslistEvent(r.state, { id: "e2", site: "craigslist", kind: "message", listing: peach, text: "Hi Dana, …" }, NOW);
    expect(again.result.outcome).toBe("already");
    expect(again.state.activities.filter((a) => a.kind === "listing-message")).toHaveLength(1);
  });

  it("lists the Craigslist houses still to email, and the ones emailed today", () => {
    const saved = applyCraigslistEvent(clean(), { id: "e1", site: "craigslist", kind: "save", listings: [peach] }, NOW);
    expect(saved.result).toMatchObject({ outcome: "saved", detail: "1107 Peachford Ln added to Leads." });
    let q = craigslistQueue(saved.state, NOW);
    expect(q.toMessage.map((r) => r.address)).toEqual(["1107 Peachford Ln"]);
    expect(q.toMessage[0].sub).toBe("3 br · $1,795/mo");
    const sent = markCraigslistSent(saved.state, saved.result.leadIds![0], NOW);
    q = craigslistQueue(sent, LATER);
    expect(q.toMessage).toEqual([]);
    expect(q.messagedToday.map((r) => r.address)).toEqual(["1107 Peachford Ln"]);
    expect(sent.activities.find((a) => a.kind === "listing-message")?.text).toContain("Hi [Owner’s Name]");
  });
});

describe("posting a room (Chapter 5.5)", () => {
  const withArea = (s: AppState, craigslist = "houston") => {
    const h = s.houses.find((x) => x.id === openRooms(s, TODAY)[0].houseId)!;
    const next = addSearchArea(s, { city: h.city, state: h.state || "CA", zip: "", craigslist });
    expect(next).not.toBe(s);
    return { s: next, h };
  };

  it("writes each open room from the real room, with the site for its city", () => {
    const { s, h } = withArea(seed());
    const rooms = craigslistRooms(s, TODAY);
    expect(rooms.length).toBeGreaterThan(0);
    const r = rooms.find((x) => x.houseId === h.id)!;
    expect(r.site).toBe("houston");
    expect(r.draft.title.length).toBeLessThanOrEqual(70);
    expect(r.draft.price).toBeGreaterThan(0);
    expect(r.draft.text).not.toContain(h.address);
    const job = craigslistPostJob(s, r, "cj-test1")!;
    expect(job).toMatchObject({ id: "cj-test1", kind: "cl-post", site: "houston", price: r.draft.price, bedrooms: h.bedrooms, bathrooms: h.bathrooms });
    expect(job.area).not.toMatch(/^\d/);
  });

  it("says what's missing when the area has no Craigslist site", () => {
    const s = seed();
    const r = craigslistRooms(s, TODAY)[0];
    expect(r.site).toBeNull();
    expect(r.problem).toMatch(/Craigslist site/);
    expect(craigslistPostJob(s, r, "cj-test1")).toBeNull();
    expect(craigslistSiteFor(withArea(s, "https://sfbay.craigslist.org/").s, r.houseId)).toBe("sfbay");
  });

  it("keeps titles to Craigslist's 70 characters, cut at a word", () => {
    expect(clTitle("Private room  in a  shared home")).toBe("Private room in a shared home");
    const long = clTitle("Private furnished room in a clean shared home near the medical center, utilities included");
    expect(long.length).toBeLessThanOrEqual(70);
    expect(long.endsWith(" ")).toBe(false);
    expect("Private furnished room in a clean shared home near the medical center, utilities included".startsWith(long)).toBe(true);
  });

  it("puts a note on the house when it's published", () => {
    const s = clean();
    const h = s.houses[0];
    const next = recordCraigslistPost(s, { houseId: h.id, title: "Private room", url: "https://houston.craigslist.org/roo/d/x/7890000000.html" }, NOW);
    expect(next.activities[0]).toMatchObject({ kind: "note", houseId: h.id, text: 'Posted "Private room" on Craigslist (rooms & shares): https://houston.craigslist.org/roo/d/x/7890000000.html.' });
  });

  it("knows a helper new enough for Craigslist", () => {
    expect(helperNewer("1.2.0", "1.2.0")).toBe(true);
    expect(helperNewer("1.10.0", "1.2.0")).toBe(true);
    expect(helperNewer("1.1.9", "1.2.0")).toBe(false);
    expect(helperNewer(undefined, "1.2.0")).toBe(false);
  });
});
