// The CoBunk helper on Zillow, CoBunk's side (pure functions, tested in zillow-helper.test.ts).
//
// The Open Door, Chapter 3.1 and 3.2: search Zillow the right way, then send the landlord script to as many owners as you
// can (the course suggests 20 in 20 minutes; your daily goal is your own). The helper (extension/zillow.js) reads a listing and sends it here; CoBunk files it in Leads (once per
// home), and when Zillow says the landlord message went, marks the lead messaged so it counts in today's owners reached.

import type { AppState } from "./types";
import { addPastedListing, savePost, updatePost } from "./ops-grow";
import { logListingMessage } from "./ops-contact";
import { startFollowUps } from "./follow-ups";
import { siteSearchOf } from "./site-search";
import { withPhoto } from "./listing-photo";
import { withYearBuilt } from "./area-class";
import { BOOK_SCRIPTS } from "./book-scripts-data";
import { dayString } from "../../functions/src/rent";
import type { ListingRead, PropertyKind } from "../../functions/src/listing-read";

/** A listing as the helper reads it on Zillow (extension/zrules.js parseListing and parseSearch). */
export type ZListing = {
  zpid?: string;
  url?: string;
  address?: string;
  city?: string;
  state?: string;
  zip?: string;
  rent?: number;
  beds?: number;
  baths?: number;
  sqft?: number;
  homeType?: string;
  forRent?: boolean;
  building?: boolean;
  /** owner: listed by the property owner. manager: a property manager, management company or agent. */
  who: "owner" | "manager" | "unknown";
  whoWords?: string;
  listedByName?: string;
  /** The listing's main photo (https on *.zillowstatic.com only). */
  photo?: string;
  /** Zillow's "Built in" year (Chapter 2.2: how old the houses are tells the area's class). */
  yearBuilt?: number;
};

export type ZEvent =
  | { id: string; kind: "save"; listings: ZListing[]; at?: number }
  | { id: string; kind: "message"; listing: ZListing; leadId?: string; text: string; at?: number };

/** Brandi's landlord script for Zillow's "Ask a question" (Chapter 3.2), word for word. */
export const LANDLORD_SCRIPT = BOOK_SCRIPTS.find((b) => b.id === "bk-3-02-1")?.body ?? "";

const ZPID = /\/(\d{4,12})_zpid\b/;
export const zpidOf = (url?: string) => (url ? ZPID.exec(url)?.[1] : undefined);
export const isZillowUrl = (url?: string) => !!url && /^https:\/\/(?:www\.)?zillow\.com\//i.test(url);
const addrKey = (a?: string) => (a ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\b(street|st)\b/g, "st").replace(/\b(avenue|ave)\b/g, "ave").replace(/\b(drive|dr)\b/g, "dr").replace(/\b(road|rd)\b/g, "rd").replace(/\b(lane|ln)\b/g, "ln").replace(/\b(court|ct)\b/g, "ct").trim();

/** What the helper needs from CoBunk: the script, the company's details for her placeholders, and the search's limits. */
export function zillowConfig(s: AppState) {
  const f = siteSearchOf(s).filters;
  const n = (v: string) => Number(String(v).replace(/[$,\s]/g, "")) || undefined;
  return {
    template: LANDLORD_SCRIPT,
    vars: { company: s.org.name, yourName: s.org.ownerName, contact: "" },
    filters: { minBeds: n(f.minBeds), minSqft: n(f.minSqft), maxRent: n(f.maxRent), housesOnly: f.housesOnly, ownersOnly: f.ownersOnly, exactBeds: !!f.exactBeds },
  };
}

const KIND: Record<string, PropertyKind> = { House: "House", Townhouse: "Townhouse", Condo: "Condo", Apartment: "Apartment", Duplex: "Duplex", Manufactured: "Manufactured" };

/** The helper's listing as CoBunk's listing reader would have read it. */
export function zillowRead(l: ZListing): ListingRead {
  return {
    site: "zillow",
    address: l.address, city: l.city, state: l.state, zip: l.zip,
    rent: l.rent, bedrooms: l.beds, bathrooms: l.baths, sqft: l.sqft,
    propertyType: l.building ? "Apartment" : (l.homeType ? KIND[l.homeType] : undefined),
    who: l.who === "manager" ? "agent" : "owner",
    whoFrom: l.whoWords || "",
  };
}

/** The lead (or New find) CoBunk already has for this Zillow home: same zpid, same link or same address. */
export function findZillow(s: AppState, l: ZListing): { leadId?: string; postId?: string } {
  const z = l.zpid || zpidOf(l.url);
  const city = l.city?.toLowerCase();
  const sameAddr = (a?: string, c?: string) => !!l.address && addrKey(a) === addrKey(l.address) && (!c || !city || c.toLowerCase() === city);
  const house = s.houses.find((h) => (z && zpidOf(h.listingUrl) === z) || (l.url && h.listingUrl === l.url) || sameAddr(h.address, h.city));
  const lead = house && s.leads.find((x) => x.houseId === house.id);
  if (lead) return { leadId: lead.id };
  const post = s.posts.find((p) => (z && zpidOf(p.url) === z) || (l.url && p.url === l.url) || sameAddr(p.address, p.city));
  if (post) return { leadId: post.leadId, postId: post.id };
  return {};
}

const money = (n: number) => `$${n.toLocaleString("en-US")}`;

/** The text kept on the New find: what the helper read, in plain words. */
function summary(l: ZListing) {
  const place = [l.address, l.city, [l.state, l.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  const facts = [l.rent && `${money(l.rent)}/mo`, l.beds && `${l.beds} bd`, l.baths && `${l.baths} ba`, l.sqft && `${l.sqft.toLocaleString("en-US")} sq ft`, l.homeType].filter(Boolean).join(" · ");
  const who = l.who === "owner" ? l.whoWords || "Listed by property owner" : l.who === "manager" ? l.whoWords || "Listed by a property manager" : "Who listed it: open the listing to check";
  return [place, facts, who, "Saved from Zillow with the CoBunk helper."].filter(Boolean).join("\n");
}

/** The name the owner gets in Contacts until you learn it. */
const ownerName = (l: ZListing) => l.listedByName || (l.who === "manager" ? `Property manager for ${l.address}` : `Owner of ${l.address}`);

export type SaveOutcome = { outcome: "added" | "already" | "skipped"; leadId?: string; detail: string };

/** Files one Zillow home in Leads, once. A home already there (or with no address on Zillow) is left alone. */
export function saveZillowListing(s: AppState, l: ZListing, now: string): { state: AppState } & SaveOutcome {
  if (!l.address?.trim()) return { state: s, outcome: "skipped", detail: "Zillow doesn't show this home's address" };
  // The listing's photo and year built go on the house and the post that don't have them yet.
  const facts = (st: AppState, at: { leadId?: string; postId?: string }) => withYearBuilt(withPhoto(st, at, l.photo), at, l.yearBuilt);
  if (l.forRent === false) return { state: s, outcome: "skipped", detail: `${l.address} is not for rent` };
  const had = findZillow(s, l);
  // A home already in Leads gets the listing's photo if it has none yet.
  if (had.leadId) return { state: facts(s, { leadId: had.leadId, postId: had.postId }), outcome: "already", leadId: had.leadId, detail: `${l.address} is already in your Leads` };
  let state = s;
  let postId = had.postId;
  if (!postId) {
    const r = addPastedListing(s, { text: summary(l), url: l.url, read: zillowRead(l), author: ownerName(l), where: "Zillow" }, now);
    if (r.duplicate && r.leadId) return { state: facts(s, { leadId: r.leadId }), outcome: "already", leadId: r.leadId, detail: `${l.address} is already in your Leads` };
    state = r.state;
    postId = r.postId;
  }
  state = savePost(state, postId, { address: l.address.trim(), ownerName: ownerName(l) }, now);
  const leadId = state.posts.find((p) => p.id === postId)?.leadId;
  state = facts(state, { leadId, postId });
  return { state, outcome: "added", leadId, detail: `${l.address} added to Leads` };
}

/** A whole search page at once. */
export function saveZillowListings(s: AppState, list: ZListing[], now: string) {
  let state = s;
  const out = { added: 0, already: 0, skipped: 0, leadIds: [] as string[] };
  for (const l of list) {
    const r = saveZillowListing(state, l, now);
    state = r.state;
    out[r.outcome]++;
    if (r.leadId) out.leadIds.push(r.leadId);
  }
  const bits = [out.added && `${out.added} added to Leads`, out.already && `${out.already} already in Leads`, out.skipped && `${out.skipped} skipped (no address)`].filter(Boolean);
  return { state, ...out, detail: bits.length ? `${bits.join(", ")}.` : "Nothing to save." };
}

/** Listing messages logged for this house, newest first. */
const messagesFor = (s: AppState, houseId: string) => s.activities.filter((a) => a.kind === "listing-message" && a.houseId === houseId).sort((a, b) => b.at.localeCompare(a.at));

/**
 * Zillow said the landlord message went: the lead is marked messaged (it counts in today's owners reached, see outreachToday
 * in leads.ts) and the day 2 and day 5 nudges are set, as for any first message. A home not yet in Leads is saved
 * first. The same message reported twice in 30 minutes is logged once.
 */
export function markZillowMessaged(s: AppState, i: { listing?: ZListing; leadId?: string; text: string }, now: string): { state: AppState; outcome: "marked" | "already" | "missing"; leadId?: string } {
  let state = s;
  let leadId = i.leadId && s.leads.some((l) => l.id === i.leadId) ? i.leadId : undefined;
  if (!leadId && i.listing) {
    const r = saveZillowListing(state, i.listing, now);
    state = r.state;
    leadId = r.leadId;
  }
  const lead = leadId ? state.leads.find((l) => l.id === leadId) : undefined;
  if (!lead) return { state: s, outcome: "missing" };
  const last = messagesFor(state, lead.houseId)[0];
  if (last && new Date(now).getTime() - new Date(last.at).getTime() < 30 * 60_000) return { state, outcome: "already", leadId };
  state = logListingMessage(state, { personId: lead.personId, houseId: lead.houseId, body: i.text || LANDLORD_SCRIPT }, now);
  const post = state.posts.find((p) => p.leadId === lead.id);
  if (post && post.status !== "messaged") state = updatePost(state, post.id, { status: "messaged" });
  state = startFollowUps(state, { leadId: lead.id, via: "listing-message" }, now);
  return { state, outcome: "marked", leadId };
}

/** One event from the helper, applied. The result goes back to the helper (and to the Zillow panel). */
export function applyZillowEvent(s: AppState, e: ZEvent, now: string): { state: AppState; result: { outcome: string; detail: string; leadIds?: string[] } } {
  if (e.kind === "save") {
    const r = saveZillowListings(s, Array.isArray(e.listings) ? e.listings : [], now);
    return { state: r.state, result: { outcome: r.added ? "saved" : r.already ? "already" : "skipped", detail: r.detail, leadIds: r.leadIds } };
  }
  if (e.kind === "message") {
    const r = markZillowMessaged(s, { listing: e.listing, leadId: e.leadId, text: e.text }, now);
    const where = e.listing?.address ?? "this home";
    if (r.outcome === "missing") return { state: s, result: { outcome: "failed", detail: `CoBunk could not find ${where} in Leads` } };
    return { state: r.state, result: { outcome: r.outcome, detail: r.outcome === "marked" ? `Marked ${where} messaged. It counts in today's owners.` : `${where} was already marked messaged.`, leadIds: r.leadId ? [r.leadId] : [] } };
  }
  return { state: s, result: { outcome: "failed", detail: "Unknown event" } };
}

export type ZRow = { leadId: string; houseId: string; address: string; url: string; sub: string; who: ZListing["who"]; messagedAt?: string };

/**
 * The send list: Zillow homes in Leads that haven't had the landlord script yet (owners first), then the ones
 * messaged today. Homes whose owner answered, or that are in a deal, are left out.
 */
export function zillowQueue(s: AppState, now: string): { toMessage: ZRow[]; messagedToday: ZRow[] } {
  const today = dayString(new Date(now));
  const toMessage: ZRow[] = [];
  const messagedToday: ZRow[] = [];
  for (const lead of s.leads) {
    if (lead.status !== "new" && lead.status !== "no_answer") continue;
    const h = s.houses.find((x) => x.id === lead.houseId);
    if (!h || !isZillowUrl(h.listingUrl) || !zpidOf(h.listingUrl)) continue;
    const post = s.posts.find((p) => p.leadId === lead.id);
    const who: ZListing["who"] = post?.who === "agent" ? "manager" : post?.whoFrom ? "owner" : "unknown";
    const last = messagesFor(s, h.id)[0];
    const row: ZRow = {
      leadId: lead.id, houseId: h.id, address: h.address, url: h.listingUrl!, who, messagedAt: last?.at,
      sub: [h.bedrooms && `${h.bedrooms} bd`, h.askingRent && `${money(h.askingRent)}/mo`, who === "owner" ? "Owner" : who === "manager" ? "Property manager" : "Who listed it: not checked"].filter(Boolean).join(" · "),
    };
    if (!last) toMessage.push(row);
    else if (dayString(new Date(last.at)) === today) messagedToday.push(row);
  }
  const rank = (r: ZRow) => (r.who === "owner" ? 0 : r.who === "unknown" ? 1 : 2);
  toMessage.sort((a, b) => rank(a) - rank(b));
  return { toMessage, messagedToday };
}

/** You sent it yourself on Zillow (the helper couldn't see it go). */
export function markSentByHand(s: AppState, leadId: string, now: string): AppState {
  return markZillowMessaged(s, { leadId, text: LANDLORD_SCRIPT }, now).state;
}
