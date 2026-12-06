// Facebook Marketplace rentals the helper's panel checks and saves (extension/market.js): the whole houses that fit
// the company's search. The helper opens each one and reads the whole listing (the description and the seller);
// this decides who really lists it and saves only the owners. A realtor, broker, property manager or rental company,
// or a room, is skipped with the words that gave it away. Each owner's house is filed in Leads › Find leads as a New
// find with its Marketplace link and the listing's own words, once per link. The person opens it and messages the
// owner on Facebook themselves.

import { addPastedListing } from "./ops-grow";
import type { AppState, SiteFilters } from "./types";
import { readListingText, type ListingRead, type PropertyKind } from "../../functions/src/listing-read";

export type MarketListing = {
  id: string; title: string; rent?: number; city?: string; state?: string; beds?: number; baths?: number; kind?: PropertyKind | "Room"; owners: boolean;
  /** The whole listing as the helper read it on its page; seller: the name under "Seller details". */
  text?: string; seller?: string;
};
/** What happened to one listing: saved, already (saved before), agent, room, miss (misses the search), unread. */
export type MarketOutcome = "saved" | "already" | "agent" | "room" | "miss" | "unread";
export type MarketResult = { id: string; outcome: MarketOutcome; why?: string };

/** The most listings one save files. */
export const MARKET_MAX = 40;
/** The most of a listing's words kept. */
export const MARKET_TEXT_MAX = 6000;
const KINDS: PropertyKind[] = ["House", "Townhouse", "Duplex", "Condo", "Apartment", "Manufactured"];

const num = (v: unknown, max: number) => (typeof v === "number" && Number.isFinite(v) && v > 0 && v <= max ? v : undefined);
const text = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const words = (v: unknown, max: number) => String(v ?? "").replace(/\r/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, max);

/** The listings the helper sent, cleaned: Marketplace ids only. */
export function readMarketListings(raw: unknown): MarketListing[] {
  if (!Array.isArray(raw)) return [];
  const out: MarketListing[] = [];
  const seen = new Set<string>();
  for (const r of raw.slice(0, MARKET_MAX)) {
    const o = (r && typeof r === "object" ? r : {}) as Record<string, unknown>;
    const id = text(o.id, 30);
    if (!/^\d{5,25}$/.test(id) || seen.has(id)) continue;
    seen.add(id);
    const state = text(o.state, 2).toUpperCase();
    const body = words(o.text, MARKET_TEXT_MAX);
    out.push({
      id, title: text(o.title, 200) || "Home for rent", rent: num(o.rent, 50000), city: text(o.city, 80) || undefined, state: /^[A-Z]{2}$/.test(state) ? state : undefined,
      beds: num(o.beds, 20), baths: num(o.baths, 20), kind: o.kind === "Room" ? "Room" : KINDS.includes(o.kind as PropertyKind) ? (o.kind as PropertyKind) : undefined, owners: o.owners === true,
      ...(body ? { text: body } : {}), ...(text(o.seller, 80) ? { seller: text(o.seller, 80) } : {}),
    });
  }
  return out;
}

export const marketUrl = (id: string) => `https://www.facebook.com/marketplace/item/${id}/`;

/**
 * Rental companies and the leasing tools managers use, which the general reader (listing-read.ts) doesn't know.
 * An owner renting out their own house doesn't send people to these.
 */
const COMPANY = /\b(?:invitation homes|progress residential|american homes 4 rent|ah4r|tricon|main street renewal|firstkey homes|vinebrook|home partners of america|pathlight|mynd|rently|showmojo|tenant turner|property manager|leasing (?:specialist|consultant)|self[-\s]?(?:guided\s+)?(?:tour|showing)s?)\b/i;

/** Facebook's own label on a house for sale: its category line ("Home sales") and its "Home Location" heading. */
const FOR_SALE = /(?:^|\n)\s*(?:Home sales|Homes for sale|Home Location)\s*(?:\n|$)/i;

/** What CoBunk reads in the listing: the instant reader on its whole text, with the card's facts where the text lacks them. */
export function marketRead(l: MarketListing): ListingRead {
  const r = readListingText(l.text ?? "", marketUrl(l.id));
  return {
    ...r, site: "facebook", city: r.city ?? l.city, state: r.state ?? l.state, rent: l.rent ?? r.rent,
    bedrooms: l.beds ?? r.bedrooms, bathrooms: l.baths ?? r.bathrooms, propertyType: l.kind === "Room" ? r.propertyType : l.kind ?? r.propertyType,
  };
}

const money = (n: number) => `$${n.toLocaleString("en-US")}`;

/** Whether one read listing is an owner's whole house that fits the search, and if not, why (in the listing's words). */
export function judgeMarket(l: MarketListing, r: ListingRead, f: SiteFilters): MarketResult {
  const id = l.id;
  if (!l.text || l.text.length < 40) return { id, outcome: "unread", why: "CoBunk couldn't read the listing." };
  // A house for sale that showed up among the rentals (Facebook files it under "Home sales"; its price is no rent).
  if (FOR_SALE.test(l.text)) return { id, outcome: "miss", why: "for sale, not for rent" };
  if (l.kind === "Room" || r.who === "not_house") return { id, outcome: "room", why: r.whoFrom ? `a room: it says "${r.whoFrom}"` : "a room, not a whole home" };
  const co = l.text.match(COMPANY)?.[0];
  if (r.who === "agent" || co) {
    const quote = (r.who === "agent" && r.whoFrom) || co;
    return { id, outcome: "agent", why: quote ? `an agent or company: it says "${quote}"` : "an agent or company, from how the listing reads" };
  }
  const minBeds = Number(f.minBeds) || 0;
  const maxRent = Number(f.maxRent) || 0;
  const beds = r.bedrooms;
  if (f.housesOnly !== false && r.propertyType && r.propertyType !== "House") return { id, outcome: "miss", why: `a ${r.propertyType.toLowerCase()}, not a house` };
  if (beds && minBeds && beds < minBeds) return { id, outcome: "miss", why: `${beds} bedrooms (under ${minBeds})` };
  if (beds && minBeds && f.exactBeds === true && beds > minBeds) return { id, outcome: "miss", why: `${beds} bedrooms (over ${minBeds})` };
  if (r.rent && maxRent && r.rent > maxRent) return { id, outcome: "miss", why: `${money(r.rent)} rent (over ${money(maxRent)})` };
  return { id, outcome: "saved" };
}

/** The find's words in Find leads: a line about the house, then the listing as the owner wrote it. */
export function marketText(l: MarketListing): string {
  const where = [l.city, l.state].filter(Boolean).join(", ");
  const head = [`${l.title}${l.rent ? `, ${money(l.rent)} a month` : ""}${where ? `, in ${where}` : ""}.`, `From Facebook Marketplace${l.owners ? " (listings from individuals only)" : ""}. Open it to see the address and message the owner.`].join(" ");
  return l.text ? `${head}\n\n${l.text}` : head;
}

/**
 * Files the owners' houses as New finds; the rest are only counted. `reads` may hold what the AI read for a listing
 * (helper-fn.ts asks it when the listing's own words didn't say who lists it); otherwise the instant reader decides.
 */
export function fileMarketListings(s: AppState, list: MarketListing[], f: SiteFilters, now: string, reads: Record<string, ListingRead> = {}): { state: AppState; results: MarketResult[] } {
  let state = s;
  const results: MarketResult[] = [];
  for (const l of list) {
    const r = reads[l.id] ?? marketRead(l);
    const v = judgeMarket(l, r, f);
    if (v.outcome !== "saved") { results.push(v); continue; }
    const url = marketUrl(l.id);
    if (state.posts.some((p) => p.url === url)) { results.push({ id: l.id, outcome: "already" }); continue; }
    const read: ListingRead = { ...r, who: "owner", whoFrom: r.whoFrom || (l.owners ? "Listings from individuals only" : ""), posterName: l.seller || r.posterName };
    const added = addPastedListing(state, { text: marketText(l), url, read, where: "Facebook Marketplace", title: l.title, author: l.seller || "Owner" }, now);
    if (added.duplicate) { results.push({ id: l.id, outcome: "already" }); continue; }
    state = added.state;
    results.push({ id: l.id, outcome: "saved" });
  }
  return { state, results };
}

/** The panel's line after a save. */
export function marketMessage(results: MarketResult[]): string {
  const n = (o: MarketOutcome) => results.filter((r) => r.outcome === o).length;
  const saved = n("saved"), already = n("already"), agents = n("agent"), rooms = n("room"), misses = n("miss");
  const head = saved ? `Saved ${saved} ${saved === 1 ? "owner" : "owners"} to Leads › Find leads.` : already ? "No new owners." : "No owners to save.";
  const skipped = [agents && `${agents} ${agents === 1 ? "agent or company" : "agents or companies"}`, rooms && `${rooms} ${rooms === 1 ? "room" : "rooms"}`, misses && `${misses} that miss your search`].filter(Boolean);
  return [head, already && `${already} ${already === 1 ? "was" : "were"} saved before.`, skipped.length && `Skipped ${skipped.join(", ")}.`].filter(Boolean).join(" ");
}
