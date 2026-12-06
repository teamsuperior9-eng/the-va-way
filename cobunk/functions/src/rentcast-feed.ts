// The RentCast feed: every morning, houses newly listed for rent in a company's pinned ZIPs (Leads ›
// What to look for) come into Leads › Find leads as New finds, the way a Zillow alert's listings do.
// Pure functions with tests (rentcast-feed.test.ts); rentcast-feed-fn.ts runs them on a schedule.
//
// One RentCast request is one ZIP. The API key's plan has a monthly allowance shared by every company,
// so each day spends only its share of it, on the ZIPs that waited longest, and asks for what was
// listed since that ZIP was last checked. Checked 2026-12-06 against the live API: Charlotte had 500+
// active 3-bedroom houses under $2,500, listed a median 24 days, so a ZIP every week or so misses little.

import type { AppState, SiteFilters } from "../../src/lib/types";
import { addPastedListing } from "../../src/lib/ops-grow";
import { siteSearchOf } from "../../src/lib/site-search";
import type { ListingRead, PropertyKind } from "./listing-read";
import type { RentalFind } from "./rentcast";

/** Requests a ZIP's search asks for at most. Each search is one request whatever the size. */
export const FEED_PAGE = 100;
/** New finds one ZIP can add in a morning, so a first look at a busy ZIP doesn't bury Find leads. */
export const FEED_MAX_PER_ZIP = 25;
const DAY = 86_400_000;

const n = (v: string) => {
  const x = Number(String(v).replace(/[$,\s]/g, ""));
  return String(v).trim() && Number.isFinite(x) && x > 0 ? Math.round(x) : undefined;
};

/** The company's pinned ZIPs, once each. */
export function feedZips(s: AppState): string[] {
  return [...new Set(siteSearchOf(s).areas.map((a) => a.zip.trim()).filter((z) => /^\d{5}$/.test(z)))];
}

/** The query string for GET /listings/rental/long-term: one ZIP, the company's search, listed in the last `days` days. */
export function feedParams(zip: string, f: SiteFilters, days: number): URLSearchParams {
  const p = new URLSearchParams({ zipCode: zip, status: "Active" });
  const beds = n(f.minBeds);
  if (beds) p.set("bedrooms", f.exactBeds ? `${beds}:${beds}` : `${beds}:*`);
  if (n(f.maxRent)) p.set("price", `*:${n(f.maxRent)}`);
  if (f.housesOnly) p.set("propertyType", "Single Family");
  p.set("daysOld", `*:${Math.max(1, Math.min(30, Math.ceil(days)))}`);
  p.set("limit", String(FEED_PAGE));
  return p;
}

/** How many days back to ask for: since the ZIP was last checked, and a day more; 30 the first time. */
export function daysBack(last: string | undefined, now: string): number {
  if (!last) return 30;
  const d = (Date.parse(now) - Date.parse(last)) / DAY;
  return Number.isFinite(d) ? Math.max(1, Math.min(30, Math.ceil(d) + 1)) : 30;
}

/** Requests today may spend: this month's allowance spread evenly over its days, less what's used. */
export function budgetToday(used: number, limit: number, now: string): number {
  const d = new Date(now);
  const days = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  return Math.max(0, Math.min(limit - used, Math.floor((limit * d.getUTCDate()) / days) - used));
}

/** The ZIPs to check, the ones never checked first, then the longest waiting. */
export function dueZips(zips: string[], last: Record<string, string>, take: number): string[] {
  return [...zips].sort((a, b) => (last[a] ?? "").localeCompare(last[b] ?? "")).slice(0, Math.max(0, take));
}

const KIND: Record<string, PropertyKind> = { "Single Family": "House", Townhouse: "Townhouse", Condo: "Condo", Manufactured: "Manufactured", "Multi-Family": "Duplex", Apartment: "Apartment" };

/** Why a find misses the company's search (RentCast already applied beds, rent and type), or null. */
export function feedMiss(x: RentalFind, f: SiteFilters): string | null {
  if (x.sqft && n(f.minSqft) && x.sqft < n(f.minSqft)!) return "too small";
  if (f.ownersOnly && x.contact) return "listed by an agent or office";
  return null;
}

const money = (v: number) => `$${v.toLocaleString("en-US")}`;
const day = (iso?: string) => (iso ? new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }) : "");

/** The find's words in Find leads. */
export function findText(x: RentalFind): string {
  const bits = [x.bedrooms ? `${x.bedrooms} bed` : "", x.bathrooms ? `${x.bathrooms} bath` : "", x.sqft ? `${x.sqft.toLocaleString("en-US")} sq ft` : ""].filter(Boolean).join(" · ");
  const kind = (x.propertyType && KIND[x.propertyType]?.toLowerCase()) || "home";
  const where = [x.city, [x.state, x.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  const who = x.contact
    ? `Listed by ${[x.contact.name, x.contact.phone, x.contact.email].filter(Boolean).join(", ")}${x.office && x.contact.kind === "agent" ? ` (${x.office})` : ""}.`
    : "No agent or office is listed, so it may be the owner. Look it up on Zillow or Google to reach them.";
  return [`${x.address}${where ? `, ${where}` : ""}.`, `${bits ? `${bits} ` : ""}${kind} for rent${x.rent ? ` at ${money(x.rent)} a month` : ""}.`, x.listedOn ? `Listed ${day(x.listedOn)}, from RentCast.` : "From RentCast.", who].join(" ");
}

export const feedMark = (zip: string, now: string) => `a-rentcast-${zip}-${now.slice(0, 10)}`;

/** Files a ZIP's finds as New finds: once per address, and not when the house is already in Leads. */
export function fileFinds(s: AppState, zip: string, finds: RentalFind[], now: string): { state: AppState; added: number; already: number; skipped: number } {
  const f = siteSearchOf(s).filters;
  let state = s;
  let added = 0, already = 0, skipped = 0;
  for (const x of finds) {
    if (added >= FEED_MAX_PER_ZIP) break;
    if (feedMiss(x, f)) { skipped += 1; continue; }
    const read: ListingRead = {
      site: "other", address: x.address, city: x.city || undefined, state: x.state || undefined, zip: x.zip, rent: x.rent, bedrooms: x.bedrooms, bathrooms: x.bathrooms, sqft: x.sqft,
      propertyType: x.propertyType ? KIND[x.propertyType] : undefined, who: x.contact ? "agent" : "owner", whoFrom: "",
      ...(x.contact?.phone ? { phone: x.contact.phone } : {}), ...(x.contact?.email ? { email: x.contact.email } : {}), ...(x.contact?.name ? { posterName: x.contact.name } : {}),
    };
    const r = addPastedListing(state, { text: findText(x), read, where: "RentCast" }, now);
    if (r.duplicate) { already += 1; continue; }
    state = r.state;
    added += 1;
  }
  if (added) {
    const text = `RentCast: ${added} new house${added === 1 ? "" : "s"} for rent in ZIP ${zip}${already ? ` (${already} already in CoBunk)` : ""}. They're in Leads → Find leads.`;
    state = { ...state, activities: [{ id: feedMark(zip, now), orgId: state.org.id, at: now, kind: "system", text }, ...state.activities.filter((a) => a.id !== feedMark(zip, now))] };
  }
  return { state, added, already, skipped };
}
