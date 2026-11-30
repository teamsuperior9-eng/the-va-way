// Find partners, the server side: reads the public directories for places near a city or ZIP code and
// turns each record into a FoundPlace (lib/partner-finder.ts). Used by app/api/partners/find/route.ts.
//
//   SAMHSA treatment locator   findtreatment.gov/locator/exportsAsJson/v2 (by point and radius)
//   CMS hospital list          data.cms.gov provider data, Hospital General Information (by state)
//   NPI Registry               npiregistry.cms.hhs.gov/api (organizations, by taxonomy and ZIP prefix)
//   IRS nonprofit list         irs.gov/pub/irs-soi/eo_{state}.csv (by NTEE code), kept for a day
//
// places.json: the Census Bureau's 2024 Gazetteer (cities, towns, counties and ZIP code areas, with their
// centers), for turning "Bronx, NY" or "10451" into a point. CMS, NPI and IRS records are placed at their ZIP
// code's center, so their distances are close, not exact.

import placesData from "./places.json";
import {
  dedupe, kindWords, milesBetween, tidyName, tidyPhone,
  type FinderCategory, type FinderCenter, type FinderQuery, type FinderResult, type FoundPlace,
} from "@/lib/partner-finder";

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

// ---------- SAMHSA ----------

type SamhsaRow = { name1?: string; name2?: string; street1?: string; street2?: string; city?: string; state?: string; zip?: string; phone?: string; website?: string; latitude?: string; longitude?: string; services?: { f2?: string; f3?: string }[] };

async function samhsa(center: FinderCenter, radius: number, today: string): Promise<FoundPlace[]> {
  const out: FoundPlace[] = [];
  for (let page = 1; page <= 3; page++) {
    const url = `https://findtreatment.gov/locator/exportsAsJson/v2?sAddr=${center.lat},${center.lng}&limitType=2&limitValue=${Math.round(radius * 1609.34)}&pageSize=100&page=${page}&sort=0`;
    const j = (await getJson(url)) as { totalPages?: number; rows?: SamhsaRow[] };
    for (const r of j.rows ?? []) {
      const svc = (code: string) => str(r.services?.find((s) => s.f2 === code)?.f3);
      const care = svc("TC");
      const setting = svc("SET");
      const name = [str(r.name1), str(r.name2)].filter(Boolean).join(" — ");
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
        id: `samhsa:${placeKeyId(name, str(r.zip))}`, name, category: "treatment", type: kinds[0] ?? "Treatment program",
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

/** CMS lists the whole state, so it also keeps the nearest VA medical center and hospital past the distance, in `nearest`. */
async function cms(center: FinderCenter, radius: number, state: string, want: Set<FinderCategory>, today: string, nearest: Map<FinderCategory, FoundPlace>): Promise<FoundPlace[]> {
  const qs = new URLSearchParams({ "conditions[0][property]": "state", "conditions[0][value]": state, "conditions[0][operator]": "=", limit: "500" });
  const j = (await getJson(`https://data.cms.gov/provider-data/api/1/datastore/query/xubh-q36u/0?${qs}`, 45_000)) as { results?: CmsRow[] };
  const out: FoundPlace[] = [];
  for (const r of j.results ?? []) {
    const type = str(r.hospital_type);
    const va = /veterans/i.test(`${r.hospital_ownership} ${type}`);
    const category: FinderCategory = va ? "va" : "hospital";
    if (!want.has(category) || /children/i.test(type)) continue;
    const rec = {
      id: `cms:${str(r.facility_id)}`, name: titleish(str(r.facility_name)), category, type: type || "Hospital",
      address: titleish(str(r.address)), city: titleish(str(r.citytown)), state: str(r.state), zip: str(r.zip_code).slice(0, 5),
      phone: tidyPhone(str(r.telephone_number)), tags: [...(r.emergency_services === "Yes" ? ["Emergency room"] : []), ...(va ? ["VA"] : [])],
      about: va ? "VA medical center. Ask for the social work office or the HUD-VASH team." : "Ask for case management or the discharge planners.",
      source: "CMS" as const, checkedOn: today,
    };
    const p = place(center, radius, rec);
    if (p) out.push(p);
    else {
      const far = place(center, Infinity, rec);
      const had = nearest.get(category);
      if (far && (!had || (far.miles ?? 0) < (had.miles ?? 0))) nearest.set(category, { ...far, beyond: true });
    }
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

async function npi(center: FinderCenter, radius: number, state: string, today: string): Promise<FoundPlace[]> {
  const prefixes = Array.from(new Set(zipsNear(center, radius).map((z) => z.slice(0, 3)))).slice(0, 8);
  const out: FoundPlace[] = [];
  for (const pre of prefixes) {
    const url = `https://npiregistry.cms.hhs.gov/api/?version=2.1&enumeration_type=NPI-2&taxonomy_description=${encodeURIComponent("Case Management")}&state=${state}&postal_code=${pre}*&limit=200`;
    const j = (await getJson(url)) as { results?: NpiRow[] };
    for (const r of j.results ?? []) {
      const a = r.addresses?.find((x) => x.address_purpose === "LOCATION") ?? r.addresses?.[0];
      const b = r.basic ?? {};
      if (!a || !b.organization_name) continue;
      // Children's early intervention agencies list case management too; their clients aren't ours.
      if ((r.taxonomies ?? []).some((t) => t.primary && /early intervention|pediatric/i.test(str(t.desc))) || /\b(baby|babies|kids|children|pediatric)\b/i.test(b.organization_name)) continue;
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

async function irs(center: FinderCenter, radius: number, states: string[], want: Set<FinderCategory>, today: string): Promise<FoundPlace[]> {
  const out: FoundPlace[] = [];
  for (const st of states) {
    for (const r of await irsState(st)) {
      if (!want.has(r.category)) continue;
      const p = place(center, radius, {
        id: `irs:${r.ein}`, name: titleish(r.name), category: r.category, type: r.type,
        address: titleish(r.street), city: titleish(r.city), state: r.state, zip: r.zip, tags: [], source: "IRS", checkedOn: today,
      });
      if (p) out.push(p);
    }
  }
  return out;
}

/** Runs the search. Each directory is asked only for the kinds of places it has; one that fails is named in `notes`. */
export async function findPlaces(q: FinderQuery, today: string): Promise<FinderResult | { error: string }> {
  const center = locate(q.where, q.state);
  if (!center) return { error: /^\d{5}$/.test(q.where.trim()) ? "We don't know that ZIP code. Try a city instead." : `We couldn't find "${q.where.trim()}" in ${q.state}. Check the spelling, or try a ZIP code.` };
  const state = q.state;
  const want = new Set(q.categories);
  const notes: string[] = [];
  const nearest = new Map<FinderCategory, FoundPlace>();
  // Each directory, the kinds of places it gives, and the search.
  const jobs: [string, FinderCategory[], Promise<FoundPlace[]>][] = [];
  if (want.has("treatment")) jobs.push(["SAMHSA treatment locator", ["treatment"], samhsa(center, q.radius, today)]);
  if (want.has("va") || want.has("hospital")) jobs.push(["CMS hospital list", ["va", "hospital"], cms(center, q.radius, state, want, today, nearest)]);
  if (want.has("services")) jobs.push(["NPI Registry", ["services"], npi(center, q.radius, state, today)]);
  const irsKinds: FinderCategory[] = ["veterans", "shelter", "reentry", "services", "jobs", "faith"];
  if (irsKinds.some((c) => want.has(c))) jobs.push(["IRS nonprofit list", irsKinds, irs(center, q.radius, [state], want, today)]);
  const got = await Promise.allSettled(jobs.map(([, , p]) => p));
  const all: FoundPlace[] = [];
  const failed = new Set<FinderCategory>();
  got.forEach((g, i) => {
    if (g.status === "fulfilled") all.push(...g.value);
    else {
      notes.push(`The ${jobs[i][0]} didn't answer just now, so those places are missing. Try again in a minute.`);
      jobs[i][1].forEach((c) => failed.add(c));
    }
  });
  const places = dedupe(all);
  const kept: FoundPlace[] = [];
  const count = new Map<FinderCategory, number>();
  for (const p of places) {
    const n = count.get(p.category) ?? 0;
    if (n >= PER_CATEGORY) continue;
    count.set(p.category, n + 1);
    kept.push(p);
  }
  if (kept.length < places.length) notes.push(`Showing the nearest ${PER_CATEGORY} of each kind. Make the distance smaller to see a closer list.`);
  // A kind you asked for with nothing inside the distance says so, and shows the nearest one when the list has it.
  for (const c of q.categories) {
    if (failed.has(c) || kept.some((p) => p.category === c)) continue;
    const far = nearest.get(c);
    if (far) {
      kept.push(far);
      notes.push(`No ${kindWords(c)} within ${q.radius} miles of ${center.label}. The nearest is ${far.name}, about ${Math.round(far.miles ?? 0)} miles away, so it's shown.`);
    } else notes.push(`No ${kindWords(c)} within ${q.radius} miles of ${center.label}. Try a bigger distance.`);
  }
  if (kept.some((p) => p.source === "IRS")) notes.push("The IRS list has no phone numbers or websites. Use Look it up to find them.");
  return { center, places: kept, notes };
}
