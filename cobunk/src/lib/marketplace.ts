// Facebook Marketplace rentals the helper's panel saves (extension/market.js): the whole houses that fit the
// company's search, read from the results' own labels. When the search wants private owners the panel saves only
// with Marketplace's "Listings from individuals only" on. Each is filed in Leads › Find leads as a New find with its
// Marketplace link, once per link. The person opens it and messages the owner on Facebook themselves.

import { addPastedListing } from "./ops-grow";
import type { AppState } from "./types";
import type { ListingRead, PropertyKind } from "../../functions/src/listing-read";

export type MarketListing = { id: string; title: string; rent?: number; city?: string; state?: string; beds?: number; baths?: number; kind?: PropertyKind; owners: boolean };

/** The most listings one save files. */
export const MARKET_MAX = 40;
const KINDS: PropertyKind[] = ["House", "Townhouse", "Duplex", "Condo", "Apartment", "Manufactured"];

const num = (v: unknown, max: number) => (typeof v === "number" && Number.isFinite(v) && v > 0 && v <= max ? v : undefined);
const text = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** The listings the helper sent, cleaned: Marketplace ids only, rooms left out. */
export function readMarketListings(raw: unknown): MarketListing[] {
  if (!Array.isArray(raw)) return [];
  const out: MarketListing[] = [];
  const seen = new Set<string>();
  for (const r of raw.slice(0, MARKET_MAX)) {
    const o = (r && typeof r === "object" ? r : {}) as Record<string, unknown>;
    const id = text(o.id, 30);
    if (!/^\d{5,25}$/.test(id) || seen.has(id)) continue;
    if (o.kind === "Room") continue;
    seen.add(id);
    const state = text(o.state, 2).toUpperCase();
    out.push({
      id, title: text(o.title, 200) || "Home for rent", rent: num(o.rent, 50000), city: text(o.city, 80) || undefined, state: /^[A-Z]{2}$/.test(state) ? state : undefined,
      beds: num(o.beds, 20), baths: num(o.baths, 20), kind: KINDS.includes(o.kind as PropertyKind) ? (o.kind as PropertyKind) : undefined, owners: o.owners === true,
    });
  }
  return out;
}

export const marketUrl = (id: string) => `https://www.facebook.com/marketplace/item/${id}/`;

/** The find's words in Find leads. */
export function marketText(l: MarketListing): string {
  const where = [l.city, l.state].filter(Boolean).join(", ");
  return [`${l.title}${l.rent ? `, $${l.rent.toLocaleString("en-US")} a month` : ""}${where ? `, in ${where}` : ""}.`, `From Facebook Marketplace${l.owners ? " (listings from individuals only)" : ""}. Open it to see the address and message the owner.`].join(" ");
}

/** Files the listings as New finds. Returns how many were new. */
export function fileMarketListings(s: AppState, list: MarketListing[], now: string): { state: AppState; added: number; already: number } {
  let state = s;
  let added = 0, already = 0;
  for (const l of list) {
    const url = marketUrl(l.id);
    if (state.posts.some((p) => p.url === url)) { already += 1; continue; }
    const read: ListingRead = { site: "facebook", city: l.city, state: l.state, rent: l.rent, bedrooms: l.beds, bathrooms: l.baths, propertyType: l.kind, who: "owner", whoFrom: l.owners ? "Listings from individuals only" : "" };
    const r = addPastedListing(state, { text: marketText(l), url, read, where: "Facebook Marketplace", title: l.title, author: l.owners ? "Owner" : "Facebook seller" }, now);
    if (r.duplicate) { already += 1; continue; }
    state = r.state;
    added += 1;
  }
  return { state, added, already };
}
