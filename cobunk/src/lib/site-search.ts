// Leads › Find leads › Course search links: one click opens a rental search on Zillow, Facebook
// Marketplace or Craigslist, already set to the course's filters (houses only, 3+ bedrooms,
// 1,100+ sq ft, rent up to $2,000, private owners). The person browses the site themselves; CoBunk
// never fetches these pages. Pure functions with tests. Saved in settings.siteSearch.
//
// Every URL format below was confirmed by opening it in a browser on 2026-11-28 and checking that
// the site applied each filter (the filter controls showed the values and the results matched).
// A filter a site can't take in its link is left out and named in the site's notes instead.

import type { AppState, SearchArea, SiteFilters, SiteSearch } from "./types";
import { uid } from "./ops";

export type Site = "zillow" | "facebook" | "craigslist";
export const SITES: { key: Site; label: string }[] = [
  { key: "zillow", label: "Zillow" },
  { key: "facebook", label: "Facebook Marketplace" },
  { key: "craigslist", label: "Craigslist" },
];

/** The course's search: houses only, 3+ bedrooms, 1,100+ sq ft, rent up to about $2,000, private owners. */
export const COURSE_FILTERS: SiteFilters = { minBeds: "3", minSqft: "1100", maxRent: "2000", housesOnly: true, ownersOnly: true, exactBeds: false };
/** "3+ bedrooms", or "3 bedrooms" when the search wants exactly 3; "" for any. */
export const bedsText = (f: SiteFilters, word = " bedrooms") => (n(f.minBeds) ? `${n(f.minBeds)}${f.exactBeds ? "" : "+"}${word}` : "");
export const isCourse = (f: SiteFilters) => (Object.keys(COURSE_FILTERS) as (keyof SiteFilters)[]).every((k) => (f[k] ?? false) === COURSE_FILTERS[k]);

export function siteSearchOf(s: AppState): SiteSearch {
  const x = s.settings.siteSearch;
  return { filters: { ...COURSE_FILTERS, ...x?.filters }, areas: x?.areas ?? [], ...(x?.done?.length ? { done: x.done } : {}) };
}

const n = (v: string) => {
  const x = Number(v.replace(/[$,\s]/g, ""));
  return v.trim() && Number.isFinite(x) && x > 0 ? Math.round(x) : undefined;
};
const slug = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** "Riverside, CA" or "ZIP 92501". */
export const areaName = (a: Pick<SearchArea, "city" | "state" | "zip">) => (a.city.trim() ? [a.city.trim(), a.state.trim().toUpperCase()].filter(Boolean).join(", ") + (a.zip.trim() ? ` ${a.zip.trim()}` : "") : `ZIP ${a.zip.trim()}`);

/** Why an area can't be saved yet, or null. */
export function areaProblem(a: Pick<SearchArea, "city" | "state" | "zip" | "craigslist" | "facebook">): string | null {
  const zip = a.zip.trim();
  if (zip && !/^\d{5}$/.test(zip)) return "A ZIP is 5 digits.";
  // A city and state always: Zillow's link names a ZIP by its city (/riverside-ca-92501/), the form checked
  // on live Zillow on 2026-11-29. A bare ZIP couldn't be checked there.
  if (!a.city.trim()) return zip ? "Add the ZIP's city and state too, so Zillow finds it." : "Add a city and state, and a ZIP if you have one.";
  if (!/^[A-Za-z]{2}$/.test(a.state.trim())) return "Add the state's two letters, like CA.";
  if (a.craigslist?.trim() && !/^[a-z0-9]{2,30}$/i.test(craigslistSite(a.craigslist))) return "Craigslist site: just the word before .craigslist.org, like inlandempire.";
  if (a.facebook?.trim() && !/^[a-z0-9.-]{2,60}$/i.test(facebookPlace(a.facebook))) return "Facebook place: the word after /marketplace/ in a Marketplace link, like sanantonio.";
  return null;
}

/** "inlandempire" from "inlandempire", "https://inlandempire.craigslist.org/..." or "inlandempire.craigslist.org". */
export function craigslistSite(v: string) {
  const t = v.trim().toLowerCase();
  return t.match(/(?:https?:\/\/)?([a-z0-9]+)\.craigslist\.org/)?.[1] ?? t;
}
/** "sanantonio" from "sanantonio" or a Marketplace link like https://www.facebook.com/marketplace/sanantonio/propertyrentals. */
export function facebookPlace(v: string) {
  const t = v.trim();
  return t.match(/facebook\.com\/marketplace\/([^/?#]+)/i)?.[1] ?? t.replace(/^\/+|\/+$/g, "");
}

/** url null: the site can't be searched for this area yet (notes say what to add). */
export type SiteLink = { site: Site; label: string; url: string | null; notes: string[] };

/**
 * Zillow. Confirmed 2026-11-28: https://www.zillow.com/san-antonio-tx/rentals/?searchQueryState=…
 * and /78201/rentals/ for a ZIP. Zillow read every filter back into its own filterState (beds,
 * monthlyPayment, sqft, the home types and forRentByOwner) and showed them as set. The short keys
 * are Zillow's own (its page lists each filter's id and shortId): fr isForRent, mp monthlyPayment
 * (the rent), beds, sqft, frbo forRentByOwner ("For rent by owner"), and the home types tow
 * (townhomes), mf (multi-family), con (condos), apa (apartments), apco (apartments/condos/co-ops),
 * manu (manufactured), land; sf (houses) stays on. fsba, fsbo, nc, cmsn, auc and fore are the
 * for-sale toggles, off as on Zillow's own rental links.
 */
export function zillowUrl(a: SearchArea, f: SiteFilters): string {
  // The ZIP when there is one (the book searches class B ZIP codes, Chapter 2.2), else the whole city.
  // A bare ZIP in the path (/92501/rentals/) isn't enough: on 2026-11-29 Zillow ignored it and showed the
  // last place searched (San Antonio). Zillow's own ZIP pages are /{city}-{st}-{zip}/, and usersSearchTerm
  // is the words in its search box, which it searches when the path doesn't name a place it knows.
  const zip = a.zip.trim();
  const city = a.city.trim() ? `${a.city.trim()}, ${a.state.trim().toUpperCase()}` : "";
  const where = slug([a.city.trim() ? `${a.city} ${a.state}` : "", zip].filter(Boolean).join(" "));
  const term = [city, zip].filter(Boolean).join(" ");
  const fs: Record<string, unknown> = { fr: { value: true }, fsba: { value: false }, fsbo: { value: false }, nc: { value: false }, cmsn: { value: false }, auc: { value: false }, fore: { value: false } };
  if (n(f.minBeds)) fs.beds = f.exactBeds ? { min: n(f.minBeds), max: n(f.minBeds) } : { min: n(f.minBeds) };
  if (n(f.maxRent)) fs.mp = { max: n(f.maxRent) };
  if (n(f.minSqft)) fs.sqft = { min: n(f.minSqft) };
  if (f.housesOnly) for (const k of ["tow", "mf", "con", "land", "apa", "manu", "apco"]) fs[k] = { value: false };
  if (f.ownersOnly) fs.frbo = { value: true };
  return `https://www.zillow.com/${where}/rentals/?searchQueryState=${encodeURIComponent(JSON.stringify({ usersSearchTerm: term, filterState: fs }))}`;
}

/**
 * Facebook Marketplace. Confirmed 2026-11-28 by setting each filter on Marketplace and reading
 * the link it made, then opening that link fresh: /marketplace/{place}/propertyrentals with
 * maxPrice, minBedrooms, minAreaSize (its "Square feet" box), propertyType=house ("Rental type:
 * House") and isC2CListingOnly=1 ("Listings from individuals only"). The place is Facebook's own
 * name for the area (sanantonio worked; a made-up one like morenovalley dropped every filter), so
 * we don't guess it: without one, /marketplace/category/propertyrentals uses the location set in
 * the person's Marketplace, and the filters still apply.
 */
export function facebookUrl(a: SearchArea, f: SiteFilters): string {
  const place = a.facebook?.trim() ? encodeURIComponent(facebookPlace(a.facebook)) : "category";
  const q = new URLSearchParams();
  if (n(f.maxRent)) q.set("maxPrice", String(n(f.maxRent)));
  if (f.ownersOnly) q.set("isC2CListingOnly", "1");
  if (n(f.minBeds)) q.set("minBedrooms", String(n(f.minBeds)));
  if (n(f.minSqft)) q.set("minAreaSize", String(n(f.minSqft)));
  if (f.housesOnly) q.set("propertyType", "house");
  q.set("exact", "false");
  return `https://www.facebook.com/marketplace/${place}/propertyrentals?${q}`;
}

/**
 * Craigslist "apartments / housing for rent" (category apa). Confirmed 2026-11-28; the search
 * page's own form fields have these names: min_bedrooms, max_price, minSqft, housing_type=6
 * ("house"), postal and radius / search_distance (miles from a ZIP). Each was checked in the
 * filter panel and against the prices shown.
 *   a Craigslist site saved:  https://{site}.craigslist.org/search/apa?…  (with postal and search_distance for a ZIP)
 *   a ZIP:                    https://www.craigslist.org/search?cat=apa&postal=…&radius=10&…  (92501 and 78201)
 *   a city alone:             no link. Craigslist's www.craigslist.org/search/city/{city}-{st} pages aren't
 *                             reliable: riverside-ca dropped max_price once and was "Page Not Found" the next
 *                             time, while san-antonio-tx worked. The area needs a ZIP or its Craigslist site.
 * Craigslist has no "by owner" filter for rentals (its "no broker fee" box is a different thing).
 */
export function craigslistUrl(a: SearchArea, f: SiteFilters): string | null {
  const q = new URLSearchParams();
  const zip = a.zip.trim();
  const site = a.craigslist?.trim() ? craigslistSite(a.craigslist) : "";
  if (!site) q.set("cat", "apa");
  if (zip) {
    q.set("postal", zip);
    q.set(site ? "search_distance" : "radius", "10");
  }
  if (n(f.minBeds)) q.set("min_bedrooms", String(n(f.minBeds)));
  if (n(f.minBeds) && f.exactBeds) q.set("max_bedrooms", String(n(f.minBeds)));
  if (n(f.maxRent)) q.set("max_price", String(n(f.maxRent)));
  if (n(f.minSqft)) q.set("minSqft", String(n(f.minSqft)));
  if (f.housesOnly) q.set("housing_type", "6");
  if (site) return `https://${site}.craigslist.org/search/apa?${q}`;
  if (zip) return `https://www.craigslist.org/search?${q}`;
  return null;
}

/** The three links for one area, each with what to set by hand after it opens. */
export function siteLinks(a: SearchArea, f: SiteFilters): SiteLink[] {
  const fb: string[] = [];
  if (!a.facebook?.trim()) fb.push(`Searches the location set in your Marketplace. Check it says ${areaName(a)}, or add this area's Facebook place.`);
  const cl: string[] = [];
  if (f.ownersOnly) cl.push("Craigslist can't filter to owners: skip posts by agents or property managers.");
  if (n(f.minBeds) && f.exactBeds) fb.push(`Marketplace shows ${n(f.minBeds)} or more bedrooms: skip the bigger homes.`);
  const clUrl = craigslistUrl(a, f);
  if (!clUrl) cl.unshift("Add a ZIP or this area's Craigslist site (Edit) for a Craigslist link.");
  else if (a.zip.trim()) cl.push("Within 10 miles of the ZIP.");
  return [
    { site: "zillow", label: "Zillow", url: zillowUrl(a, f), notes: f.ownersOnly ? ["Uses Zillow's “For rent by owner” filter."] : [] },
    { site: "facebook", label: "Facebook Marketplace", url: facebookUrl(a, f), notes: f.ownersOnly ? ["“Listings from individuals only” is on.", ...fb] : fb },
    { site: "craigslist", label: "Craigslist", url: clUrl, notes: cl },
  ];
}

// ---------- changes (settings.siteSearch) ----------

export const MAX_AREAS = 20;

function save(s: AppState, x: SiteSearch): AppState {
  return { ...s, settings: { ...s.settings, siteSearch: x } };
}

export function setSiteFilters(s: AppState, patch: Partial<SiteFilters>): AppState {
  const x = siteSearchOf(s);
  return save(s, { ...x, filters: { ...x.filters, ...patch } });
}

const tidy = (a: Omit<SearchArea, "id">): Omit<SearchArea, "id"> => ({
  city: a.city.trim(), state: a.state.trim().toUpperCase(), zip: a.zip.trim(),
  ...(a.craigslist?.trim() ? { craigslist: craigslistSite(a.craigslist) } : {}),
  ...(a.facebook?.trim() ? { facebook: facebookPlace(a.facebook) } : {}),
});

/** Adds an area (once: the same city and ZIP again adds nothing). */
export function addSearchArea(s: AppState, a: Omit<SearchArea, "id">): AppState {
  if (areaProblem(a)) return s;
  const x = siteSearchOf(s);
  const t = tidy(a);
  if (x.areas.some((y) => areaName(y).toLowerCase() === areaName(t).toLowerCase())) return s;
  return save(s, { ...x, areas: [...x.areas, { ...t, id: uid("sa") }].slice(-MAX_AREAS) });
}

export function updateSearchArea(s: AppState, id: string, a: Omit<SearchArea, "id">): AppState {
  if (areaProblem(a)) return s;
  const x = siteSearchOf(s);
  return save(s, { ...x, areas: x.areas.map((y) => (y.id === id ? { ...tidy(a), id } : y)) });
}

/** The steps of What to look for a person ticks off. Pinning a ZIP counts by itself, so it isn't one. */
export const LOOK_STEPS = ["ring", "house", "helpers", "hunt"] as const;
export type LookStep = (typeof LOOK_STEPS)[number];

/** Ticks a step of What to look for done, or unticks it. */
export function markLookStep(s: AppState, step: LookStep, on = true): AppState {
  if (!LOOK_STEPS.includes(step)) return s;
  const x = siteSearchOf(s);
  const had = x.done ?? [];
  if (had.includes(step) === on) return s;
  return save(s, { ...x, done: on ? [...had, step] : had.filter((d) => d !== step) });
}

export function removeSearchArea(s: AppState, id: string): AppState {
  const x = siteSearchOf(s);
  return save(s, { ...x, areas: x.areas.filter((y) => y.id !== id) });
}
