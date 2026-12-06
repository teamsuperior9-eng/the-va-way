// Find partners, the server side: reads the public directories for places near a city or ZIP code and
// turns each record into a FoundPlace (lib/partner-finder.ts). Used by app/api/partners/find/route.ts.
//
//   SAMHSA treatment locator   findtreatment.gov/locator/exportsAsJson/v2 (by point and radius)
//   CMS hospital list          data.cms.gov provider data, Hospital General Information (by state)
//   NPI Registry               npiregistry.cms.hhs.gov/api (organizations, by taxonomy and ZIP prefix)
//   IRS nonprofit list         irs.gov/pub/irs-soi/eo_{state}.csv (by NTEE code), kept for a day
//   VA Facilities API          api.va.gov va_facilities v1 (by point and radius), when VA_API_KEY is set (server/va-facilities.ts);
//                              without it, VA clinics come from the VA's public CSV list (data.va.gov) instead
// Missing phones are checked against the NPI Registry and the organization's website when one is known.
//
// places.json: the Census Bureau's 2024 Gazetteer (cities, towns, counties and ZIP code areas, with their
// centers), for turning "Bronx, NY" or "10451" into a point. CMS, NPI and IRS records are placed at their ZIP
// code's center, so their distances are close, not exact.

import placesData from "./places.json";
import {
  dedupe, kindWords, milesBetween, placeKey, tidyName, tidyPhone,
  type FinderCategory, type FinderCenter, type FinderQuery, type FinderResult, type FoundPlace,
} from "@/lib/partner-finder";
import { PDF_ORGS } from "./pdf-directory";
import { COMMUNITY_ORGS } from "./community-directory";
import { VA_NO_KEY_NOTE, vaFacilities, vaKey, vaWanted, withoutCmsVaCopies } from "./va-facilities";

type Pt = [number, number];
const DATA = placesData as unknown as { places: Record<string, Record<string, Pt>>; counties: Record<string, Record<string, Pt>>; zips: Record<string, Pt> };
const TIMEOUT = 15_000;
const PER_CATEGORY = 60;
/** A plain client name: some directories turn away requests without one. Nothing about the company. */
const UA = "CoBunk/1.0 (partner finder)";

const BOROUGHS: Record<string, string> = { brooklyn: "Kings County", manhattan: "New York County", "staten island": "Richmond County", queens: "Queens County", bronx: "Bronx County", "the bronx": "Bronx County" };

/** "Bronx" + NY, "Lebanon" + PA or "10451": the point to search around, or null if it isn't a place we know. */
export function locate(where: string, state: string): FinderCenter | null {
  const w = where.trim().replace(/\s+/g, " ");
  if (/^\d{5}$/.test(w)) {
    const z = DATA.zips[w];
    return z ? { label: `ZIP ${w}`, lat: z[0], lng: z[1] } : null;
  }
  const st = state.toUpperCase();
  const name = w.replace(/,\s*[A-Za-z]{2}$/, "").trim();
  const low = name.toLowerCase().replace(/^st\.?\s/, "saint ");
  const same = (k: string) => k.toLowerCase().replace(/^st\.?\s/, "saint ") === low;
  if (st === "NY" && BOROUGHS[low]) {
    const c = DATA.counties.NY?.[BOROUGHS[low]];
    if (c) return { label: `${tidyName(name.toUpperCase())}, NY`, lat: c[0], lng: c[1] };
  }
  const places = DATA.places[st] ?? {};
  const p = Object.keys(places).find(same);
  if (p) return { label: `${p}, ${st}`, lat: places[p][0], lng: places[p][1] };
  const counties = DATA.counties[st] ?? {};
  const c = Object.keys(counties).find((k) => same(k) || same(k.replace(/ (County|Parish|Borough|Census Area|Municipality)$/, "")));
  return c ? { label: `${c}, ${st}`, lat: counties[c][0], lng: counties[c][1] } : null;
}

/** The ZIP code areas whose centers are within this many miles. */
function zipsNear(center: FinderCenter, miles: number): string[] {
  return Object.entries(DATA.zips).filter(([, z]) => milesBetween(center, { lat: z[0], lng: z[1] }) <= miles).map(([k]) => k);
}

const zipPoint = (zip: string) => {
  const z = DATA.zips[zip.slice(0, 5)];
  return z ? { lat: z[0], lng: z[1] } : undefined;
};

/** Distance from the center, by the place's own point or else its ZIP code's. */
function place(center: FinderCenter, radius: number, p: Omit<FoundPlace, "miles" | "milesApprox">): FoundPlace | null {
  const own = p.lat != null && p.lng != null ? { lat: p.lat, lng: p.lng } : undefined;
  const pt = own ?? zipPoint(p.zip);
  if (!pt) return null;
  const miles = Math.round(milesBetween(center, pt) * 10) / 10;
  if (miles > radius) return null;
  return { ...p, lat: pt.lat, lng: pt.lng, miles, ...(own ? {} : { milesApprox: true }) };
}

async function getJson(url: string, wait = TIMEOUT): Promise<unknown> {
  const r = await fetch(url, { signal: AbortSignal.timeout(wait), headers: { Accept: "application/json", "User-Agent": UA }, cache: "no-store" });
  if (!r.ok) throw new Error(`${r.status}`);
  return r.json();
}

const str = (x: unknown) => (typeof x === "string" ? x.trim() : "");
const titleish = (s: string) => tidyName(s);
const site = (s: string) => (s && !/^https?:\/\//i.test(s) ? `https://${s}` : s) || undefined;

/** A name reduced to the words that identify it (no Inc, LLC, The, or punctuation). */
const nameWords = (s: string) => s.toLowerCase().replace(/&/g, " and ").replace(/\b(inc|llc|corp|corporation|the|co)\b/g, " ").replace(/[^a-z0-9]+/g, " ").trim().split(/\s+/).filter(Boolean);
/** Every word in the search appears in the organization's name. */
const matchesName = (query: string | undefined, value: string) => {
  const words = nameWords(query ?? "");
  if (!words.length) return true;
  const have = new Set(nameWords(value));
  return words.every((w) => have.has(w));
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// ---------- SAMHSA ----------

type SamhsaRow = { name1?: string; name2?: string; street1?: string; street2?: string; city?: string; state?: string; zip?: string; phone?: string; website?: string; latitude?: string; longitude?: string; services?: { f2?: string; f3?: string }[] };

async function samhsa(center: FinderCenter, radius: number, today: string, queryName?: string): Promise<FoundPlace[]> {
  const out: FoundPlace[] = [];
  for (let page = 1; page <= 3; page++) {
    const url = `https://findtreatment.gov/locator/exportsAsJson/v2?sAddr=${center.lat},${center.lng}&limitType=2&limitValue=${Math.round(radius * 1609.34)}&pageSize=100&page=${page}&sort=0`;
    const j = (await getJson(url)) as { totalPages?: number; rows?: SamhsaRow[] };
    for (const r of j.rows ?? []) {
      const svc = (code: string) => str(r.services?.find((s) => s.f2 === code)?.f3);
      const care = svc("TC");
      const setting = svc("SET");
      const display = [str(r.name1), str(r.name2)].filter(Boolean).join(" — ");
      if (!matchesName(queryName, display)) continue;
      const kinds = care.split(";").map((x) => x.trim()).filter(Boolean);
      const tags = [
        ...(/mental health/i.test(care) ? ["Mental health services"] : []),
        ...(/substance use/i.test(care) ? ["Substance-use treatment"] : []),
        ...(/outpatient/i.test(setting) ? ["Outpatient"] : []),
        ...(/residential/i.test(setting) ? ["Residential"] : []),
        ...(/transitional housing|halfway|sober/i.test(setting + care) ? ["Transitional housing"] : []),
        ...(/case management/i.test(svc("ANC") + svc("SRV")) ? ["Case management"] : []),
      ];
      const p = place(center, radius, {
        id: `samhsa:${placeKeyId(display, str(r.zip))}`, name: display, category: "treatment", type: kinds[0] ?? "Treatment program",
        address: [str(r.street1), str(r.street2)].filter(Boolean).join(", "), city: str(r.city), state: str(r.state), zip: str(r.zip).slice(0, 5),
        phone: tidyPhone(str(r.phone)), website: site(str(r.website)), lat: Number(r.latitude) || undefined, lng: Number(r.longitude) || undefined,
        about: kinds.slice(0, 2).join("; ") || undefined, tags, source: "SAMHSA", checkedOn: today,
      });
      if (p) out.push(p);
    }
    if (!j.totalPages || page >= j.totalPages) break;
  }
  return out;
}

const placeKeyId = (name: string, zip: string) => `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 60)}-${zip.slice(0, 5)}`;

// ---------- CMS hospitals ----------

type CmsRow = { facility_id?: string; facility_name?: string; address?: string; citytown?: string; state?: string; zip_code?: string; telephone_number?: string; hospital_type?: string; hospital_ownership?: string; emergency_services?: string };

/** CMS lists the whole state; each record is still kept only when it falls inside the chosen distance. */
async function cms(center: FinderCenter, radius: number, state: string, want: Set<FinderCategory>, today: string, queryName?: string): Promise<FoundPlace[]> {
  const qs = new URLSearchParams({ "conditions[0][property]": "state", "conditions[0][value]": state, "conditions[0][operator]": "=", limit: "500" });
  const j = (await getJson(`https://data.cms.gov/provider-data/api/1/datastore/query/xubh-q36u/0?${qs}`, 45_000)) as { results?: CmsRow[] };
  const out: FoundPlace[] = [];
  for (const r of j.results ?? []) {
    const type = str(r.hospital_type);
    const va = /veterans/i.test(`${r.hospital_ownership} ${type}`);
    const category: FinderCategory = va ? "va" : "hospital";
    if ((want.size && !want.has(category)) || /children/i.test(type)) continue;
    if (!matchesName(queryName, str(r.facility_name))) continue;
    const rec = {
      id: `cms:${str(r.facility_id)}`, name: titleish(str(r.facility_name)), category, type: type || "Hospital",
      address: titleish(str(r.address)), city: titleish(str(r.citytown)), state: str(r.state), zip: str(r.zip_code).slice(0, 5),
      phone: tidyPhone(str(r.telephone_number)), tags: [...(r.emergency_services === "Yes" ? ["Emergency room"] : []), ...(va ? ["VA"] : [])],
      about: va ? "VA medical center. Ask for the social work office or the HUD-VASH team." : "Ask for case management or the discharge planners.",
      source: "CMS" as const, checkedOn: today,
    };
    const p = place(center, radius, rec);
    if (p) out.push(p);
  }
  return out;
}

// ---------- VA outpatient clinics ----------
// The VA's public facility list (data.va.gov cg9c-gfgn). CMS has the medical centers; this has the
// community-based outpatient clinics, with their own addresses and coordinates.

type VaRow = { station_id: string; division: string; name: string; type: string; address: string; city: string; state: string; latitude: string; longitude: string; postal_code: string };
let vaCache: { at: number; rows: VaRow[] } | null = null;

async function vaRows(): Promise<VaRow[]> {
  if (vaCache && Date.now() - vaCache.at < 24 * 3600_000) return vaCache.rows;
  const r = await fetch("https://www.data.va.gov/api/views/cg9c-gfgn/rows.csv?accessType=DOWNLOAD", { signal: AbortSignal.timeout(45_000), headers: { "User-Agent": UA }, cache: "no-store" });
  if (!r.ok) throw new Error(`${r.status}`);
  const text = await r.text();
  const lines = text.split(/\r?\n/).filter(Boolean);
  const head = splitCsv(lines[0] ?? "").map((h) => h.trim());
  const col = (cells: string[], k: string) => cells[head.indexOf(k)] ?? "";
  const rows: VaRow[] = [];
  for (const line of lines.slice(1)) {
    const cells = splitCsv(line);
    if (col(cells, "division") !== "Veterans Health Administration" || col(cells, "type") !== "Outpatient Clinic") continue;
    rows.push({
      station_id: col(cells, "station_id"), division: col(cells, "division"), name: col(cells, "name").replace(/&amp;/g, "&"), type: col(cells, "type"),
      address: col(cells, "address"), city: col(cells, "city"), state: col(cells, "state"), latitude: col(cells, "latitude"), longitude: col(cells, "longitude"), postal_code: col(cells, "postal_code"),
    });
  }
  vaCache = { at: Date.now(), rows };
  return rows;
}

function vaRecord(r: VaRow, today: string): Omit<FoundPlace, "miles" | "milesApprox"> {
  const station = r.station_id.replace(/\s+/g, "");
  return {
    id: `va:${station}:${placeKeyId(r.name, r.postal_code)}`, name: titleish(r.name), category: "va", type: "Outpatient clinic",
    address: titleish(r.address), city: titleish(r.city), state: r.state, zip: r.postal_code.slice(0, 5),
    website: station ? `https://www.va.gov/find-locations/facility/vha_${station}` : undefined,
    lat: Number(r.latitude) || undefined, lng: Number(r.longitude) || undefined,
    tags: ["VA clinic", "Outpatient clinic"],
    about: "VA outpatient clinic (CBOC). Ask for the social work office or the HUD-VASH team.",
    source: "VA", checkedOn: today,
  };
}

async function vaClinics(center: FinderCenter, radius: number, state: string, want: Set<FinderCategory>, today: string, queryName?: string): Promise<FoundPlace[]> {
  if (want.size && !want.has("va")) return [];
  const out: FoundPlace[] = [];
  for (const r of await vaRows()) {
    if (state && r.state !== state) continue;
    if (!matchesName(queryName, r.name)) continue;
    const p = place(center, radius, vaRecord(r, today));
    if (p) out.push(p);
  }
  return out;
}

async function vaByName(queryName: string, state: string, want: Set<FinderCategory>, today: string): Promise<FoundPlace[]> {
  if (want.size && !want.has("va")) return [];
  const out: FoundPlace[] = [];
  for (const r of await vaRows()) {
    if (state && r.state !== state) continue;
    if (!matchesName(queryName, r.name)) continue;
    out.push({ ...vaRecord(r, today), miles: undefined });
  }
  return out;
}

// ---------- NPI Registry ----------

type NpiRow = {
  number?: string;
  basic?: { organization_name?: string; authorized_official_first_name?: string; authorized_official_last_name?: string; authorized_official_title_or_position?: string; authorized_official_telephone_number?: string };
  addresses?: { address_purpose?: string; address_1?: string; address_2?: string; city?: string; state?: string; postal_code?: string; telephone_number?: string }[];
  taxonomies?: { desc?: string; primary?: boolean }[];
};

/** A phone from NPI rows, only when the organization or its address clearly matches. */
export function phoneFromNpiRows(rows: NpiRow[], name: string, city: string, zip: string): string | undefined {
  const wanted = placeKey(name);
  const words = nameWords(name);
  if (!wanted || !words.length) return undefined;
  let best: { score: number; phone: string } | undefined;
  for (const r of rows) {
    const org = str(r.basic?.organization_name);
    if (!org) continue;
    const addresses = r.addresses ?? [];
    const a = addresses.find((x) => x.address_purpose === "LOCATION" && x.telephone_number) ?? addresses.find((x) => x.telephone_number);
    const phone = tidyPhone(str(a?.telephone_number));
    if (!phone || !/^\(\d{3}\) \d{3}-\d{4}/.test(phone)) continue;
    const sameZip = !!zip && str(a?.postal_code).slice(0, 5) === zip.slice(0, 5);
    const sameCity = !!city && str(a?.city).toLowerCase() === city.toLowerCase();
    const exact = placeKey(org) === wanted;
    const shared = words.filter((w) => nameWords(org).includes(w)).length;
    // A phone is only useful when it belongs to an address in the searched city or ZIP.
    if (!sameZip && !sameCity) continue;
    // A different legal name needs at least two shared identifying words.
    if (!exact && shared < 2) continue;
    const score = (exact ? 8 : 0) + (sameZip ? 4 : 0) + (sameCity ? 2 : 0) + shared;
    if (!best || score > best.score) best = { score, phone };
  }
  return best?.phone;
}

const npiPhoneCache = new Map<string, { at: number; phone?: string }>();

/** Look up a missing phone in the NPI Registry by organization name and ZIP, then city. */
export async function npiPhone(name: string, city: string, state: string, zip: string): Promise<string | undefined> {
  if (!state || (!zip && !city)) return undefined;
  const cacheKey = `${placeKey(name)}|${state}|${zip.slice(0, 5)}|${city.toLowerCase()}`;
  const had = npiPhoneCache.get(cacheKey);
  if (had && Date.now() - had.at < 7 * 24 * 3600_000) return had.phone;
  const scopes = [zip ? { postal_code: zip.slice(0, 5) } : null, city ? { city } : null].filter(Boolean) as { postal_code?: string; city?: string }[];
  for (const scope of scopes) {
    try {
      const qs = new URLSearchParams({ version: "2.1", enumeration_type: "NPI-2", organization_name: `${name}*`, state, limit: "20", ...scope });
      const j = (await getJson(`https://npiregistry.cms.hhs.gov/api/?${qs}`, 7000)) as { results?: NpiRow[] };
      const phone = phoneFromNpiRows(j.results ?? [], name, city, zip);
      if (phone) {
        npiPhoneCache.set(cacheKey, { at: Date.now(), phone });
        return phone;
      }
    } catch {
      // Best effort: another public source can still fill the phone.
    }
  }
  npiPhoneCache.set(cacheKey, { at: Date.now() });
  return undefined;
}

async function npi(center: FinderCenter, radius: number, state: string, today: string, queryName?: string): Promise<FoundPlace[]> {
  const prefixes = Array.from(new Set(zipsNear(center, radius).map((z) => z.slice(0, 3)))).slice(0, 8);
  const out: FoundPlace[] = [];
  for (const pre of prefixes) {
    const url = `https://npiregistry.cms.hhs.gov/api/?version=2.1&enumeration_type=NPI-2&taxonomy_description=${encodeURIComponent("Case Management")}&state=${state}&postal_code=${pre}*&limit=200${queryName ? `&organization_name=${encodeURIComponent(`${queryName}*`)}` : ""}`;
    const j = (await getJson(url)) as { results?: NpiRow[] };
    for (const r of j.results ?? []) {
      const a = r.addresses?.find((x) => x.address_purpose === "LOCATION") ?? r.addresses?.[0];
      const b = r.basic ?? {};
      if (!a || !b.organization_name) continue;
      // Children's early intervention agencies list case management too; their clients aren't ours.
      if ((r.taxonomies ?? []).some((t) => t.primary && /early intervention|pediatric/i.test(str(t.desc))) || /\b(baby|babies|kids|children|pediatric)\b/i.test(b.organization_name)) continue;
      if (!matchesName(queryName, b.organization_name)) continue;
      const who = [b.authorized_official_first_name, b.authorized_official_last_name].filter(Boolean).map((x) => tidyName(String(x))).join(" ");
      const kinds = (r.taxonomies ?? []).map((t) => str(t.desc)).filter(Boolean);
      const p = place(center, radius, {
        id: `npi:${str(r.number)}`, name: titleish(b.organization_name), category: "services", type: "Case management agency",
        address: titleish([a.address_1, a.address_2].filter(Boolean).join(", ")), city: titleish(str(a.city)), state: str(a.state), zip: str(a.postal_code).slice(0, 5),
        phone: tidyPhone(str(a.telephone_number)), tags: Array.from(new Set(kinds)).slice(0, 3),
        contact: who ? { name: who, title: b.authorized_official_title_or_position ? tidyName(b.authorized_official_title_or_position) : undefined, phone: tidyPhone(str(b.authorized_official_telephone_number)) } : undefined,
        source: "NPI", checkedOn: today,
      });
      if (p) out.push(p);
    }
  }
  return out;
}

// ---------- OpenStreetMap / Nominatim ----------

type NominatimRow = {
  place_id?: number;
  osm_type?: string;
  osm_id?: number;
  lat?: string;
  lon?: string;
  display_name?: string;
  name?: string;
  class?: string;
  type?: string;
  address?: Record<string, string>;
  extratags?: Record<string, string>;
};

const osmCategory = (r: NominatimRow, want: Set<FinderCategory>): FinderCategory => {
  const kind = `${str(r.class)} ${str(r.type)}`;
  if (/hospital/i.test(kind)) return "hospital";
  if (/clinic|doctor|health|medical/i.test(kind)) return "services";
  if (/social_facility|shelter|housing|homeless/i.test(kind)) return "shelter";
  if (/place_of_worship|church|synagogue|mosque|temple/i.test(kind)) return "faith";
  if (/school|college|university|training|education/i.test(kind)) return "jobs";
  if (/government|public|office/i.test(kind)) return "services";
  if (want.size === 1) return [...want][0];
  return "services";
};

async function nominatimSearch(query: string, limit: number): Promise<NominatimRow[]> {
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(query)}&addressdetails=1&extratags=1&countrycodes=us&limit=${limit}`;
  const j = (await getJson(url, 20_000)) as NominatimRow[];
  return Array.isArray(j) ? j : [];
}

function osmPlace(r: NominatimRow, today: string, category: FinderCategory, fallbackState = ""): Omit<FoundPlace, "miles" | "milesApprox"> | null {
  const name = str(r.name) || str(r.display_name).split(",")[0].trim();
  if (!name) return null;
  const a = r.address ?? {};
  const tags = r.extratags ?? {};
  const state = str(a["ISO3166-2-lvl4"]).split("-").pop() || (str(a.state).length === 2 ? str(a.state) : fallbackState);
  return {
    id: `osm:${str(r.osm_type) || "node"}:${r.osm_id ?? r.place_id ?? name}`,
    name: titleish(name), category, type: titleish(str(r.type) || str(r.class) || "Organization"),
    address: titleish([str(a.house_number), str(a.road)].filter(Boolean).join(" ")),
    city: titleish(str(a.city) || str(a.town) || str(a.village) || str(a.hamlet) || str(a.suburb)),
    state, zip: str(a.postcode).slice(0, 5),
    phone: tidyPhone(tags.phone || tags["contact:phone"]),
    website: site(tags.website || tags["contact:website"] || tags.url || ""),
    lat: Number(r.lat) || undefined, lng: Number(r.lon) || undefined,
    tags: Array.from(new Set([str(r.class), str(r.type)].filter(Boolean))).slice(0, 3),
    source: "OSM", checkedOn: today,
  };
}

/** A name search in OpenStreetMap, bounded to the area when there is one. */
async function nominatim(center: FinderCenter | null, radius: number, queryName: string, want: Set<FinderCategory>, today: string, fallbackState = ""): Promise<FoundPlace[]> {
  const q = center ? `${queryName}, ${center.label}` : queryName;
  const rows = await nominatimSearch(q, 20);
  const out: FoundPlace[] = [];
  for (const r of rows) {
    const category = osmCategory(r, want);
    if (want.size && !want.has(category)) continue;
    if (!matchesName(queryName, str(r.name) || str(r.display_name))) continue;
    const rec = osmPlace(r, today, category, fallbackState);
    if (!rec) continue;
    if (center) {
      const p = place(center, radius, rec);
      if (p) out.push(p);
    } else out.push({ ...rec, miles: undefined });
  }
  return out;
}

// ---------- Name search across the directories ----------

async function cmsByName(queryName: string, want: Set<FinderCategory>, today: string): Promise<FoundPlace[]> {
  const qs = new URLSearchParams({
    "conditions[0][property]": "facility_name", "conditions[0][value]": `%${queryName}%`,
    "conditions[0][operator]": "like", limit: "50",
  });
  const j = (await getJson(`https://data.cms.gov/provider-data/api/1/datastore/query/xubh-q36u/0?${qs}`, 45_000)) as { results?: CmsRow[] };
  const out: FoundPlace[] = [];
  for (const r of j.results ?? []) {
    const type = str(r.hospital_type);
    const va = /veterans/i.test(`${r.hospital_ownership} ${type}`);
    const category: FinderCategory = va ? "va" : "hospital";
    if (want.size && !want.has(category)) continue;
    if (/children/i.test(type) || !matchesName(queryName, str(r.facility_name))) continue;
    out.push({
      id: `cms:${str(r.facility_id)}`, name: titleish(str(r.facility_name)), category, type: type || "Hospital",
      address: titleish(str(r.address)), city: titleish(str(r.citytown)), state: str(r.state), zip: str(r.zip_code).slice(0, 5),
      phone: tidyPhone(str(r.telephone_number)), tags: [...(r.emergency_services === "Yes" ? ["Emergency room"] : []), ...(va ? ["VA"] : [])],
      about: va ? "VA medical center. Ask for the social work office or the HUD-VASH team." : "Ask for case management or the discharge planners.",
      source: "CMS", checkedOn: today,
    });
  }
  return out;
}

async function npiByName(queryName: string, today: string): Promise<FoundPlace[]> {
  const url = `https://npiregistry.cms.hhs.gov/api/?version=2.1&enumeration_type=NPI-2&organization_name=${encodeURIComponent(`${queryName}*`)}&limit=200`;
  const j = (await getJson(url)) as { results?: NpiRow[] };
  const out: FoundPlace[] = [];
  for (const r of j.results ?? []) {
    const a = r.addresses?.find((x) => x.address_purpose === "LOCATION") ?? r.addresses?.[0];
    const b = r.basic ?? {};
    if (!a || !b.organization_name || !matchesName(queryName, b.organization_name)) continue;
    if ((r.taxonomies ?? []).some((t) => t.primary && /early intervention|pediatric/i.test(str(t.desc))) || /\b(baby|babies|kids|children|pediatric)\b/i.test(b.organization_name)) continue;
    const who = [b.authorized_official_first_name, b.authorized_official_last_name].filter(Boolean).map((x) => tidyName(String(x))).join(" ");
    out.push({
      id: `npi:${str(r.number)}`, name: titleish(b.organization_name), category: "services", type: "Case management agency",
      address: titleish([a.address_1, a.address_2].filter(Boolean).join(", ")), city: titleish(str(a.city)), state: str(a.state), zip: str(a.postal_code).slice(0, 5),
      phone: tidyPhone(str(a.telephone_number)), tags: Array.from(new Set((r.taxonomies ?? []).map((t) => str(t.desc)).filter(Boolean))).slice(0, 3),
      contact: who ? { name: who, title: b.authorized_official_title_or_position ? tidyName(b.authorized_official_title_or_position) : undefined, phone: tidyPhone(str(b.authorized_official_telephone_number)) } : undefined,
      source: "NPI", checkedOn: today,
    });
  }
  return out;
}

async function irsByName(queryName: string, state: string, want: Set<FinderCategory>, today: string): Promise<FoundPlace[]> {
  if (!state) return [];
  const out: FoundPlace[] = [];
  for (const r of await irsState(state)) {
    if (want.size && !want.has(r.category)) continue;
    if (!matchesName(queryName, r.name)) continue;
    out.push({
      id: `irs:${r.ein}`, name: titleish(r.name), category: r.category, type: r.type,
      address: titleish(r.street), city: titleish(r.city), state: r.state, zip: r.zip, tags: [], source: "IRS", checkedOn: today,
    });
  }
  return out;
}

// ---------- Enrichment: fill missing website/phone from OpenStreetMap ----------

const detailCache = new Map<string, { at: number; website?: string; phone?: string }>();

async function enrichOne(p: FoundPlace): Promise<void> {
  const key = `${nameWords(p.name).join(" ")}|${p.city.toLowerCase()}|${p.state}`;
  const had = detailCache.get(key);
  if (had && Date.now() - had.at < 7 * 24 * 3600_000) {
    if (!p.website && had.website) p.website = had.website;
    if (!p.phone && had.phone) p.phone = had.phone;
    return;
  }
  try {
    const rows = await nominatimSearch(`${p.name}, ${p.city}, ${p.state}`, 1);
    const tags = rows[0]?.extratags ?? {};
    const website = site(tags.website || tags["contact:website"] || tags.url || "");
    const phone = tidyPhone(tags.phone || tags["contact:phone"]);
    detailCache.set(key, { at: Date.now(), website, phone });
    if (!p.website && website) p.website = website;
    if (!p.phone && phone) p.phone = phone;
  } catch {
    // Enrichment is best-effort; the official result is still useful without it.
  }
}

/** A phone number written on the organization's own public page. */
export function phoneInHtml(html: string): string | undefined {
  const text = html
    .replace(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi, " $1 ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&");
  const candidates = [
    text.match(/["']telephone["']\s*:\s*["']([^"']+)["']/i)?.[1],
    html.match(/property=["']og:phone_number["'][^>]*content=["']([^"']+)["']/i)?.[1],
    html.match(/content=["']([^"']+)["'][^>]*property=["']og:phone_number["']/i)?.[1],
    html.match(/href=["']tel:([^"']+)["']/i)?.[1],
    text.match(/\(?\b[2-9]\d{2}\)?[\s.\-]\d{3}[\s.\-]\d{4}\b/)?.[0],
    text.match(/\b[2-9]\d{2}[\s.\-]\d{3}[\s.\-]\d{4}\b/)?.[0],
  ];
  for (const c of candidates) {
    const phone = tidyPhone(c?.replace(/^tel:/i, "").replace(/%2B/gi, "+").trim());
    if (phone && /\(\d{3}\) \d{3}-\d{4}/.test(phone)) return phone;
  }
  return undefined;
}

const webPhoneCache = new Map<string, { at: number; phone?: string }>();

async function phoneFromWebsite(url: string): Promise<string | undefined> {
  const had = webPhoneCache.get(url);
  if (had && Date.now() - had.at < 7 * 24 * 3600_000) return had.phone;
  try {
    const r = await fetch(url, {
      signal: AbortSignal.timeout(7000),
      headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml" },
      redirect: "follow",
      cache: "no-store",
    });
    if (!r.ok || !/text\/html|application\/xhtml/i.test(r.headers.get("content-type") ?? "")) return undefined;
    const phone = phoneInHtml((await r.text()).slice(0, 300_000));
    webPhoneCache.set(url, { at: Date.now(), phone });
    return phone;
  } catch {
    webPhoneCache.set(url, { at: Date.now() });
    return undefined;
  }
}

/** Fill missing phones from the NPI Registry; a few names at a time, never the whole list at once. */
async function addNpiPhones(places: FoundPlace[]): Promise<void> {
  const todo = places
    .filter((p) => !p.phone && p.state && (p.zip || p.city) && p.source !== "PDF" && p.source !== "COMMUNITY")
    .slice(0, 24);
  for (let i = 0; i < todo.length; i += 4) {
    await Promise.all(todo.slice(i, i + 4).map(async (p) => {
      const phone = await npiPhone(p.name, p.city, p.state, p.zip);
      if (phone) p.phone = phone;
    }));
  }
}

/** Fill missing phones from the organization's website; a few pages at a time, never the whole list at once. */
async function addWebsitePhones(places: FoundPlace[]): Promise<void> {
  const todo = places
    .filter((p) => !p.phone && p.website && !["VA", "PDF", "COMMUNITY", "OSM"].includes(p.source))
    .slice(0, 16);
  for (let i = 0; i < todo.length; i += 4) {
    await Promise.all(todo.slice(i, i + 4).map(async (p) => {
      const phone = await phoneFromWebsite(p.website!);
      if (phone) p.phone = phone;
    }));
  }
}

async function enrichPlaces(places: FoundPlace[], max = 8): Promise<FoundPlace[]> {
  let n = 0;
  for (const p of places) {
    if (n >= max) break;
    if (p.website && p.phone) continue;
    if (p.source === "OSM" || p.source === "PDF" || p.source === "COMMUNITY" || p.source === "VA") continue;
    await enrichOne(p);
    n++;
    if (n < max) await sleep(1100);
  }
  await addNpiPhones(places);
  await addWebsitePhones(places);
  return places;
}

// ---------- IRS nonprofits ----------

/** NTEE codes for each kind of place (the IRS's National Taxonomy of Exempt Entities). */
const NTEE: [RegExp, FinderCategory, string][] = [
  [/^W3/, "veterans", "Veterans organization"],
  [/^(L4|L8|P85)/, "shelter", "Shelter or housing program"],
  [/^I4[034]/, "reentry", "Reentry program"],
  [/^J(2|3)/, "jobs", "Job training program"],
  [/^P(2|6)/, "services", "Human services agency"],
  [/^X/, "faith", "Church or faith group"],
];

type IrsRow = { ein: string; name: string; street: string; city: string; state: string; zip: string; category: FinderCategory; type: string; ntee: string };
const irsCache = new Map<string, { at: number; rows: IrsRow[] }>();

function splitCsv(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { out.push(cur); cur = ""; } else cur += ch;
  }
  out.push(cur);
  return out;
}

/** One state's nonprofits of the kinds we look for, read line by line and kept for a day. */
async function irsState(state: string): Promise<IrsRow[]> {
  const had = irsCache.get(state);
  if (had && Date.now() - had.at < 24 * 3600_000) return had.rows;
  const r = await fetch(`https://www.irs.gov/pub/irs-soi/eo_${state.toLowerCase()}.csv`, { signal: AbortSignal.timeout(60_000), headers: { "User-Agent": UA }, cache: "no-store" });
  if (!r.ok || !r.body) throw new Error(`${r.status}`);
  const rows: IrsRow[] = [];
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  let head: string[] | null = null;
  const take = (line: string) => {
    if (!line.trim()) return;
    const cells = splitCsv(line);
    if (!head) { head = cells; return; }
    const col = (k: string) => cells[head!.indexOf(k)] ?? "";
    const ntee = col("NTEE_CD");
    const hit = NTEE.find(([re]) => re.test(ntee));
    if (!hit || col("STATUS") === "") return;
    rows.push({ ein: col("EIN"), name: col("NAME"), street: col("STREET"), city: col("CITY"), state: col("STATE"), zip: col("ZIP").slice(0, 5), category: hit[1], type: hit[2], ntee });
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i: number;
    while ((i = buf.indexOf("\n")) >= 0) { take(buf.slice(0, i).replace(/\r$/, "")); buf = buf.slice(i + 1); }
  }
  take(buf);
  irsCache.set(state, { at: Date.now(), rows });
  return rows;
}

async function irs(center: FinderCenter, radius: number, states: string[], want: Set<FinderCategory>, today: string, queryName?: string): Promise<FoundPlace[]> {
  const out: FoundPlace[] = [];
  for (const st of states) {
    for (const r of await irsState(st)) {
      if (want.size && !want.has(r.category)) continue;
      if (!matchesName(queryName, r.name)) continue;
      const p = place(center, radius, {
        id: `irs:${r.ein}`, name: titleish(r.name), category: r.category, type: r.type,
        address: titleish(r.street), city: titleish(r.city), state: r.state, zip: r.zip, tags: [], source: "IRS", checkedOn: today,
      });
      if (p) out.push(p);
    }
  }
  return out;
}

// ---------- Partner PDF directory ----------

const PDF_CATEGORIES: FinderCategory[] = ["va", "shelter", "services"];
const COMMUNITY_CATEGORIES: FinderCategory[] = ["furniture", "food", "clothing", "benefits"];

/** The organizations named in the project PDFs, matched to the buyer's state and city. */
function pdfDirectory(state: string, want: Set<FinderCategory>, queryName?: string): FoundPlace[] {
  return PDF_ORGS
    .filter((o) => (!state || o.state === state) && (!want.size || want.has(o.category)) && matchesName(queryName, o.name))
    .map((o) => {
      const pt = locate(o.city, o.state);
      return {
        id: `pdf:${o.id}`, name: o.name, category: o.category, type: o.type,
        address: "", city: o.city, state: o.state, zip: "",
        phone: tidyPhone(o.phone), lat: pt?.lat, lng: pt?.lng,
        about: o.note, tags: [o.askFor], askFor: o.askFor,
        statewide: true, source: "PDF" as const, checkedOn: "",
      };
    });
}

/** A national resource that a live directory also found; the live local record wins. */
function communityDirectory(state: string, want: Set<FinderCategory>, queryName?: string): FoundPlace[] {
  return COMMUNITY_ORGS
    .filter((o) => (o.scope === "nationwide" || !state || o.state === state) && (!want.size || want.has(o.category)) && matchesName(queryName, o.name))
    .map((o) => ({
      id: `community:${o.id}`, name: o.name, category: o.category, type: o.type,
      address: "", city: o.scope === "nationwide" ? "Most U.S. cities" : o.city ?? "", state: o.scope === "nationwide" ? "" : o.state ?? "", zip: "",
      about: o.note, tags: [o.type], askFor: o.askFor,
      nationwide: o.scope === "nationwide", statewide: o.scope === "local", source: "COMMUNITY" as const, checkedOn: "",
    }));
}

/** A live directory result already has this organization; the PDF or national copy adds no new place. */
function withoutDirectoryDuplicates(places: FoundPlace[]): FoundPlace[] {
  const live = places.filter((p) => p.source !== "PDF" && p.source !== "COMMUNITY");
  const liveNames = new Set(live.map((p) => placeKey(p.name)));
  const livePlaces = new Set(live.map((p) => `${placeKey(p.name)}|${p.state}`));
  return [
    ...live,
    ...places.filter((p) => p.source === "PDF" && !livePlaces.has(`${placeKey(p.name)}|${p.state}`)),
    ...places.filter((p) => p.source === "COMMUNITY" && !liveNames.has(placeKey(p.name))),
  ];
}

/** Cap each kind so one directory cannot flood the page. */
function keepNearest(places: FoundPlace[]): FoundPlace[] {
  const kept: FoundPlace[] = [];
  const count = new Map<FinderCategory, number>();
  for (const p of places) {
    const n = count.get(p.category) ?? 0;
    if (n >= PER_CATEGORY) continue;
    count.set(p.category, n + 1);
    kept.push(p);
  }
  return kept;
}

/** Center the map on the results themselves when there is no searched place. */
function centerOf(places: FoundPlace[]): FinderCenter {
  const pts = places.filter((p) => p.lat != null && p.lng != null);
  if (!pts.length) return { label: "Name search", lat: 0, lng: 0 };
  return {
    label: "Name search",
    lat: pts.reduce((sum, p) => sum + (p.lat ?? 0), 0) / pts.length,
    lng: pts.reduce((sum, p) => sum + (p.lng ?? 0), 0) / pts.length,
  };
}

/** A name search can run without a place. It uses the name-aware sources, then fills missing details. */
async function findByName(q: FinderQuery, queryName: string, today: string): Promise<FinderResult> {
  const want = new Set(q.categories);
  const notes: string[] = [];
  const irsKinds: FinderCategory[] = ["veterans", "shelter", "reentry", "services", "jobs", "faith"];
  const jobs: [string, FinderCategory[], Promise<FoundPlace[]>][] = [
    ["OpenStreetMap", [], nominatim(null, 0, queryName, want, today, q.state)],
    ["CMS hospital list", ["va", "hospital"], cmsByName(queryName, want, today)],
    ["NPI Registry", ["services"], npiByName(queryName, today)],
    ["Partner PDFs", PDF_CATEGORIES, Promise.resolve(pdfDirectory(q.state ?? "", want, queryName))],
    ["Community resources", COMMUNITY_CATEGORIES, Promise.resolve(communityDirectory(q.state ?? "", want, queryName))],
  ];
  if (q.state) jobs.push(["IRS nonprofit list", irsKinds, irsByName(queryName, q.state, want, today)]);
  // The VA Facilities API searches a state, not a name: its places in the state are matched by name here.
  const vaKinds = vaWanted(want);
  const key = vaKey();
  if (vaKinds.length && key && q.state) jobs.push(["VA facility directory", vaKinds, vaFacilities({ state: q.state }, vaKinds, today, key).then((r) => (r ?? []).filter((p) => matchesName(queryName, p.name)))]);
  else if (vaKinds.includes("va")) jobs.push(["VA facility directory", ["va"], vaByName(queryName, q.state ?? "", want, today)]);
  if (vaKinds.length && !key) notes.push(VA_NO_KEY_NOTE);
  const got = await Promise.allSettled(jobs.map(([, , p]) => p));
  const all: FoundPlace[] = [];
  got.forEach((g, i) => {
    if (g.status === "fulfilled") all.push(...g.value);
    else notes.push(`The ${jobs[i][0]} didn't answer just now, so those matches are missing. Try again in a minute.`);
  });
  const places = keepNearest(await enrichPlaces(dedupe(withoutCmsVaCopies(withoutDirectoryDuplicates(all))), 6));
  if (places.some((p) => p.source === "PDF")) notes.push("Partner PDF contacts are listed by city and state, not by street address; some are shown for the whole state.");
  if (places.some((p) => p.source === "COMMUNITY")) notes.push("Everyday-needs resources are national networks; use Find site or Look it up to reach the branch near you.");
  if (places.some((p) => p.source === "VA")) notes.push("VA clinics come from the VA facility directory; call the clinic to confirm the right social-work contact.");
  if (places.some((p) => p.referralDesk)) notes.push("Referral desk: a Vet Center, or a VA place that lists a homeless program or social work office. Start there.");
  if (!places.length) notes.push(`No public directory matched "${queryName}". Check the spelling, try fewer words, or add a city or ZIP.`);
  if (want.has("treatment")) notes.push("Treatment programs are searched by area. Add a city or ZIP to include SAMHSA.");
  return { center: centerOf(places), places, notes, nameOnly: true, queryName };
}

/** Runs the search. Each directory is asked only for the kinds of places it has; one that fails is named in `notes`. */
export async function findPlaces(q: FinderQuery, today: string): Promise<FinderResult | { error: string }> {
  const queryName = q.name?.trim() ?? "";
  if (!q.where.trim()) {
    if (!queryName) return { error: "Type a city or a ZIP code, or search an organization name." };
    return findByName(q, queryName, today);
  }
  const center = locate(q.where, q.state);
  if (!center) return { error: /^\d{5}$/.test(q.where.trim()) ? "We don't know that ZIP code. Try a city instead." : `We couldn't find "${q.where.trim()}" in ${q.state}. Check the spelling, or try a ZIP code.` };
  const state = q.state;
  const want = new Set(q.categories);
  const notes: string[] = [];
  const irsKinds: FinderCategory[] = ["veterans", "shelter", "reentry", "services", "jobs", "faith"];
  // Each directory, the kinds of places it gives, and the search.
  const jobs: [string, FinderCategory[], Promise<FoundPlace[]>][] = [];
  if (!want.size || want.has("treatment")) jobs.push(["SAMHSA treatment locator", ["treatment"], samhsa(center, q.radius, today, queryName)]);
  if (!want.size || want.has("va") || want.has("hospital")) jobs.push(["CMS hospital list", ["va", "hospital"], cms(center, q.radius, state, want, today, queryName)]);
  // The VA's own facility list when its key is set (clinics, medical centers, Vet Centers, benefits offices);
  // without the key, the clinics from the VA's public CSV list, and one line saying the rest is skipped.
  const vaKinds = vaWanted(want);
  const key = vaKey();
  const failed = new Set<FinderCategory>();
  if (vaKinds.length && key) jobs.push(["VA facility directory", vaKinds, vaFacilities({ center, radius: q.radius }, vaKinds, today, key).then((r) => (r ?? []).filter((p) => matchesName(queryName, p.name)))]);
  else if (vaKinds.includes("va")) jobs.push(["VA facility directory", ["va"], vaClinics(center, q.radius, state, want, today, queryName)]);
  if (vaKinds.length && !key) {
    notes.push(VA_NO_KEY_NOTE);
    vaKinds.filter((c) => c !== "va").forEach((c) => failed.add(c));
  }
  if (!want.size || want.has("services")) jobs.push(["NPI Registry", ["services"], npi(center, q.radius, state, today, queryName)]);
  if (!want.size || irsKinds.some((c) => want.has(c))) jobs.push(["IRS nonprofit list", irsKinds, irs(center, q.radius, [state], want, today, queryName)]);
  if (queryName) jobs.push(["OpenStreetMap", [], nominatim(center, q.radius, queryName, want, today, state)]);
  const got = await Promise.allSettled(jobs.map(([, , p]) => p));
  const all: FoundPlace[] = [];
  got.forEach((g, i) => {
    if (g.status === "fulfilled") all.push(...g.value);
    else {
      notes.push(`The ${jobs[i][0]} didn't answer just now, so those places are missing. Try again in a minute.`);
      jobs[i][1].forEach((c) => failed.add(c));
    }
  });
  const places = await enrichPlaces(dedupe(withoutCmsVaCopies(withoutDirectoryDuplicates(all))), 8);
  const kept = keepNearest(places);
  if (kept.length < places.length) notes.push(`Showing the nearest ${PER_CATEGORY} of each kind. Make the distance smaller to see a closer list.`);
  // A kind you asked for with nothing inside the distance says so, without quietly adding a far result.
  for (const c of q.categories) {
    if (failed.has(c) || kept.some((p) => p.category === c)) continue;
    notes.push(`No ${kindWords(c)} within ${q.radius} miles of ${center.label}. Try a bigger distance.`);
  }
  if (kept.some((p) => p.source === "IRS")) notes.push("The IRS list has no phone numbers or websites. OpenStreetMap and the NPI Registry fill them when they can.");
  if (kept.some((p) => p.source === "VA")) notes.push("VA clinics come from the VA facility directory; call the clinic to confirm the right social-work contact.");
  if (kept.some((p) => p.referralDesk)) notes.push("Referral desk: a Vet Center, or a VA place that lists a homeless program or social work office. Start there.");
  return { center, places: kept, notes };
}
