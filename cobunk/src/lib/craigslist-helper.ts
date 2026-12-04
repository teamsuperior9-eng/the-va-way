// The CoBunk helper on Craigslist, CoBunk's side (pure functions, tested in craigslist-helper.test.ts).
//
// The Open Door uses Craigslist twice:
//   Chapter 3.2  a house for rent on Craigslist goes into Leads, and its owner gets Brandi's outreach script for
//                landlords outside Zillow, word for word, sent from the person's own email. It counts in today's owners reached.
//   Chapter 5.5  the open room is posted on Craigslist (rooms & shares), written from the real room like the
//                Facebook posts. The person adds their contact details and presses publish.

import type { AppState, ID } from "./types";
import { addPastedListing, savePost } from "./ops-grow";
import { LP_FILES } from "./launch-pack-data";
import { siteSearchOf, craigslistSite, craigslistUrl, areaName } from "./site-search";
import { housePhotos, postFlags, streetArea, topics, writePost } from "./fb-posting";
import { markZillowMessaged } from "./zillow-helper";
import { activity } from "./ops";
import { withPhoto } from "./listing-photo";
import { dayString } from "../../functions/src/rent";
import type { ListingRead, PropertyKind } from "../../functions/src/listing-read";

/** A listing as the helper reads it on Craigslist (extension/crules.js parseListing). */
export type CListing = {
  postId?: string;
  url?: string;
  title?: string;
  address?: string;
  area?: string;
  city?: string;
  state?: string;
  zip?: string;
  rent?: number;
  beds?: number;
  baths?: number;
  sqft?: number;
  homeType?: string;
  who: "owner" | "manager" | "unknown";
  whoWords?: string;
  poster?: string;
  /** The listing's main photo (https on images.craigslist.org only). */
  photo?: string;
};

export type CEvent =
  | { id: string; site: "craigslist"; kind: "save"; listings: CListing[] }
  | { id: string; site: "craigslist"; kind: "message"; listing: CListing; text: string };

/** Brandi's outreach script for landlords outside Zillow (Chapter 3.2 › Reach landlords outside Zillow), word for word. */
const LP46 = LP_FILES.find((f) => f.id === "46")?.pieces?.[0];
export const OUTSIDE_SCRIPT = { subject: LP46?.subject ?? "", body: LP46?.body ?? "" };

/** What the helper needs for Craigslist replies (it fills the placeholders from the listing and the company's details). */
export const craigslistConfig = () => ({ template: OUTSIDE_SCRIPT.body, subject: OUTSIDE_SCRIPT.subject });

export const isCraigslistUrl =(url?: string) => { try { return !!url && /(?:^|\.)craigslist\.org$/.test(new URL(url).hostname); } catch { return false; } };
const addrKey = (a?: string) => (a ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\b(street)\b/g, "st").replace(/\b(avenue)\b/g, "ave").replace(/\b(drive)\b/g, "dr").replace(/\b(lane)\b/g, "ln").replace(/\b(road)\b/g, "rd").trim();

/** The address a Craigslist house is filed under: its street address, or (when the post doesn't give one) its title and area. */
export function craigslistAddress(l: CListing): string {
  if (l.address?.trim()) return l.address.trim();
  const t = (l.title ?? "").trim().slice(0, 70);
  return [t || "House on Craigslist", l.area && `(${l.area})`].filter(Boolean).join(" ");
}

const KIND: Record<string, PropertyKind> = { House: "House", Townhouse: "Townhouse", Condo: "Condo", Apartment: "Apartment", Duplex: "Duplex", Manufactured: "Manufactured" };
export function craigslistRead(l: CListing): ListingRead {
  return {
    site: "craigslist", address: craigslistAddress(l), city: l.city || l.area, state: l.state, zip: l.zip,
    rent: l.rent, bedrooms: l.beds, bathrooms: l.baths, sqft: l.sqft, propertyType: l.homeType ? KIND[l.homeType] : undefined,
    who: l.who === "manager" ? "agent" : "owner", whoFrom: l.whoWords || "", posterName: l.poster,
  };
}

/** The lead (or New find) CoBunk already has for this Craigslist post: same link, or same street address. */
export function findCraigslist(s: AppState, l: CListing): { leadId?: string; postId?: string } {
  const addr = l.address ? addrKey(l.address) : "";
  const house = s.houses.find((h) => (l.url && h.listingUrl === l.url) || (addr && addrKey(h.address) === addr));
  const lead = house && s.leads.find((x) => x.houseId === house.id);
  if (lead) return { leadId: lead.id };
  const post = s.posts.find((p) => (l.url && p.url === l.url) || (addr && addrKey(p.address) === addr));
  return post ? { leadId: post.leadId, postId: post.id } : {};
}

const ownerName = (l: CListing, address: string) => l.poster || (l.who === "manager" ? `Property manager for ${address}` : `Owner of ${address}`);

/** Files one Craigslist house in Leads, once. */
export function saveCraigslistListing(s: AppState, l: CListing, now: string): { state: AppState; outcome: "added" | "already" | "skipped"; leadId?: string; detail: string } {
  if (!l.url) return { state: s, outcome: "skipped", detail: "No link to this Craigslist post" };
  const address = craigslistAddress(l);
  const had = findCraigslist(s, l);
  // A house already in Leads gets the listing's photo if it has none yet.
  if (had.leadId) return { state: withPhoto(s, { leadId: had.leadId, postId: had.postId }, l.photo), outcome: "already", leadId: had.leadId, detail: `${address} is already in your Leads` };
  let state = s;
  let postId = had.postId;
  if (!postId) {
    const money = (n: number) => `$${n.toLocaleString("en-US")}`;
    const text = [l.title, [l.rent && `${money(l.rent)}/mo`, l.beds && `${l.beds} br`, l.baths && `${l.baths} ba`, l.sqft && `${l.sqft.toLocaleString("en-US")} sq ft`, l.area].filter(Boolean).join(" · "), l.whoWords, "Saved from Craigslist with the CoBunk helper."].filter(Boolean).join("\n");
    const r = addPastedListing(s, { text, url: l.url, read: craigslistRead(l), author: ownerName(l, address), where: "Craigslist", title: l.title }, now);
    if (r.duplicate && r.leadId) return { state: withPhoto(s, { leadId: r.leadId }, l.photo), outcome: "already", leadId: r.leadId, detail: `${address} is already in your Leads` };
    state = r.state;
    postId = r.postId;
  }
  state = savePost(state, postId, { address, ownerName: ownerName(l, address) }, now);
  const leadId = state.posts.find((p) => p.id === postId)?.leadId;
  state = withPhoto(state, { leadId, postId }, l.photo);
  return { state, outcome: "added", leadId, detail: `${address} added to Leads` };
}

/** One event from the helper on Craigslist, applied. */
export function applyCraigslistEvent(s: AppState, e: CEvent, now: string): { state: AppState; result: { outcome: string; detail: string; leadIds?: string[] } } {
  if (e.kind === "save") {
    let state = s;
    const ids: string[] = [];
    const out = { added: 0, already: 0, skipped: 0 };
    let detail = "";
    for (const l of Array.isArray(e.listings) ? e.listings : []) {
      const r = saveCraigslistListing(state, l, now);
      state = r.state;
      out[r.outcome]++;
      detail = r.detail;
      if (r.leadId) ids.push(r.leadId);
    }
    return { state, result: { outcome: out.added ? "saved" : out.already ? "already" : "skipped", detail: detail ? `${detail}.` : "Nothing to save.", leadIds: ids } };
  }
  if (e.kind === "message") {
    const saved = saveCraigslistListing(s, e.listing, now);
    if (!saved.leadId) return { state: s, result: { outcome: "failed", detail: "CoBunk could not file this Craigslist post" } };
    const r = markZillowMessaged(saved.state, { leadId: saved.leadId, text: e.text || OUTSIDE_SCRIPT.body }, now);
    const where = craigslistAddress(e.listing);
    return { state: r.state, result: { outcome: r.outcome, detail: r.outcome === "marked" ? `Logged your email to ${where}. It counts in today's owners.` : `${where} was already logged.`, leadIds: [saved.leadId] } };
  }
  return { state: s, result: { outcome: "failed", detail: "Unknown event" } };
}

/** You sent it from your email and CoBunk didn't hear (or you sent it without the helper). */
export function markCraigslistSent(s: AppState, leadId: string, now: string): AppState {
  return markZillowMessaged(s, { leadId, text: OUTSIDE_SCRIPT.body }, now).state;
}

export type CRow = { leadId: string; address: string; url: string; sub: string };

/** Craigslist houses in Leads that haven't had the script yet, and the ones sent today. */
export function craigslistQueue(s: AppState, now: string): { toMessage: CRow[]; messagedToday: CRow[] } {
  const today = dayString(new Date(now));
  const toMessage: CRow[] = [];
  const messagedToday: CRow[] = [];
  for (const lead of s.leads) {
    if (lead.status !== "new" && lead.status !== "no_answer") continue;
    const h = s.houses.find((x) => x.id === lead.houseId);
    if (!h || !isCraigslistUrl(h.listingUrl)) continue;
    const last = s.activities.filter((a) => a.kind === "listing-message" && a.houseId === h.id).sort((a, b) => b.at.localeCompare(a.at))[0];
    const row = { leadId: lead.id, address: h.address, url: h.listingUrl!, sub: [h.bedrooms && `${h.bedrooms} br`, h.askingRent && `$${h.askingRent.toLocaleString("en-US")}/mo`].filter(Boolean).join(" · ") };
    if (!last) toMessage.push(row);
    else if (dayString(new Date(last.at)) === today) messagedToday.push(row);
  }
  return { toMessage, messagedToday };
}

/** The company's Craigslist searches (areas with a Craigslist site or a ZIP). */
export function craigslistSearches(s: AppState): { label: string; url: string }[] {
  const ss = siteSearchOf(s);
  return ss.areas.map((a) => ({ label: areaName(a), url: craigslistUrl(a, ss.filters) })).filter((x): x is { label: string; url: string } => !!x.url);
}

// ---- posting a room (Chapter 5.5) ----------------------------------------------------------------------------------

export type ClPostJob = { id: string; kind: "cl-post"; site: string; title: string; text: string; price: number; area?: string; zip?: string; bedrooms?: number; bathrooms?: number; images?: { name: string; type: string; base64: string }[] };

/** The Craigslist site (like "houston") for a house: the area with its city, or the only area with a site. */
export function craigslistSiteFor(s: AppState, houseId?: ID): string | null {
  const areas = siteSearchOf(s).areas.filter((a) => a.craigslist?.trim());
  const h = s.houses.find((x) => x.id === houseId);
  const match = h && areas.find((a) => a.city.trim().toLowerCase() === h.city.trim().toLowerCase() || (a.zip && a.zip === h.zip));
  const a = match ?? (areas.length === 1 ? areas[0] : undefined);
  return a ? craigslistSite(a.craigslist!) : null;
}

/** A title Craigslist takes (70 characters), cut at a word. */
export function clTitle(t: string): string {
  const s = t.replace(/\s+/g, " ").trim();
  if (s.length <= 70) return s;
  const cut = s.slice(0, 70);
  return cut.slice(0, Math.max(cut.lastIndexOf(" "), 40)).replace(/[\s,.;:–-]+$/, "");
}

export type ClRoom = { houseId: ID; label: string; draft: { title: string; text: string; price?: number }; site: string | null; flags: string[]; photos: number; problem: string | null };

/** Today's open rooms to post on Craigslist, each written from the real room (the same writer as Marketplace). */
export function craigslistRooms(s: AppState, today: string): ClRoom[] {
  return topics(s, today).filter((t) => t.kind === "rooms_open" && t.houseId).map((t) => {
    const d = writePost(s, t, "marketplace", today, 1);
    const draft = { title: clTitle(d.title ?? t.label), text: d.text, price: d.price };
    const site = craigslistSiteFor(s, t.houseId);
    const flags = postFlags(s, draft, "marketplace").map((f) => f.text);
    const problem = !site ? "Add this area's Craigslist site (like houston) under Leads › Find leads › Search the rental sites." : !draft.price ? "This room has no rent set yet." : flags.length ? "Fix the flagged words first." : null;
    return { houseId: t.houseId!, label: t.label, draft, site, flags, photos: housePhotos(s, t.houseId).length, problem };
  });
}

/** The job the helper runs: the room post, the general area (street, not the house number) and the room's details. */
export function craigslistPostJob(s: AppState, room: ClRoom, id: string): Omit<ClPostJob, "images"> | null {
  if (!room.site || !room.draft.price) return null;
  const h = s.houses.find((x) => x.id === room.houseId);
  return {
    id, kind: "cl-post", site: room.site, title: room.draft.title, text: room.draft.text, price: room.draft.price,
    area: h ? `${streetArea(h.address)}, ${h.city}`.slice(0, 60) : undefined, zip: h?.zip, bedrooms: h?.bedrooms, bathrooms: h?.bathrooms,
  };
}

/** The room went up on Craigslist (the helper saw the "posted" page): a note on the house. */
export function recordCraigslistPost(s: AppState, i: { houseId: ID; title: string; url?: string }, now: string): AppState {
  return activity(s, { at: now, kind: "note", text: `Posted "${i.title}" on Craigslist (rooms & shares)${i.url ? `: ${i.url}` : ""}.`, houseId: i.houseId });
}

/** True when the helper's version is `want` or newer. */
export function helperNewer(v: string | undefined, want: string): boolean {
  const a = (v ?? "0").split(".").map(Number);
  const b = want.split(".").map(Number);
  for (let i = 0; i < 3; i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  return true;
}
