// What a housing voucher pays, from HUD's Fair Market Rents (FMR) API. Pure functions with tests
// (hud-fmr-model.test.ts); the calls and the cache are in hud-fmr.ts.
//
// How a ZIP becomes the voucher amounts:
//   1. HUD's USPS crosswalk (type 2, zip-county) says which county the ZIP is in, by share of homes.
//      In New England, FMRs are set by town, so we ask for the town instead (type 11, zip-countysub).
//   2. fmr/data/{entityid} gives that county's (or town's) FMRs. entityid is the 5-digit county
//      FIPS + "99999", or the town's 10-digit code.
//   3. Where HUD sets Small Area FMRs (smallarea_status "1"), basicdata is a list by ZIP, with an
//      "MSA level" row for the metro. We take the ZIP's own row, else the metro row. Otherwise
//      basicdata is one row: the metro's FMR for a metro county, or the county's own.
//
// Docs: https://www.huduser.gov/portal/dataset/fmr-api.html and /uspszip-api.html.

export const HUD_BASE = "https://www.huduser.gov/hudapi/public";

/** The amounts for a studio and 1 to 4 bedrooms, in dollars a month. */
export type FmrRents = [number, number, number, number, number];

/** What a voucher pays near one ZIP, and which HUD figure it is. */
export type VoucherRent = {
  zip: string;
  /** HUD's fiscal year for the figures (FY2027 starts October 1, 2026). */
  year: number;
  /** zip: a Small Area FMR for this ZIP. metro: the metro area's FMR. county: the county's (or town's) own. */
  kind: "zip" | "metro" | "county";
  /** HUD's name for the area: "Riverside County, CA", "Washington-Arlington-Alexandria, DC-VA-MD HUD Metro FMR Area". */
  area: string;
  rents: FmrRents;
};

/** What the app gets back. configured: false when there's no HUD token yet. */
export type VoucherAnswer = { configured: boolean; problem?: string; rents: Record<string, VoucherRent | null> };

/** States where HUD sets FMRs by town, not county. */
export const TOWN_STATES = new Set(["CT", "MA", "ME", "NH", "RI", "VT"]);

export const MAX_ZIPS = 60;

/** A token that means "none yet": empty, or a placeholder set so the functions can deploy. */
export const hasToken = (t: string | undefined | null) => !!t && !/^(none|unset|-)?$/i.test(t.trim());

/** HUD's fiscal year on a day: FMRs for a year take effect October 1 of the year before. */
export const fiscalYear = (now: Date) => now.getUTCFullYear() + (now.getUTCMonth() >= 9 ? 1 : 0);

/** The ZIPs worth asking about: 5 digits, each once, at most MAX_ZIPS. */
export function cleanZips(x: unknown): string[] {
  if (!Array.isArray(x)) return [];
  const out = new Set<string>();
  for (const z of x) {
    const m = typeof z === "string" ? /^(\d{5})(?:-\d{4})?$/.exec(z.trim()) : null;
    if (m && m[1] !== "00000") out.add(m[1]);
    if (out.size >= MAX_ZIPS) break;
  }
  return [...out];
}

export const crosswalkUrl = (zip: string, town: boolean) => `${HUD_BASE}/usps?type=${town ? 11 : 2}&query=${zip}`;
export const fmrUrl = (entityId: string, year?: number) => `${HUD_BASE}/fmr/data/${entityId}${year ? `?year=${year}` : ""}`;

type Rec = Record<string, unknown>;
const rec = (x: unknown): Rec => (x && typeof x === "object" && !Array.isArray(x) ? (x as Rec) : {});
const num = (x: unknown) => {
  const n = typeof x === "number" ? x : typeof x === "string" ? Number(x.replace(/[$,\s]/g, "")) : NaN;
  return Number.isFinite(n) && n > 0 ? Math.round(n) : NaN;
};

/** The places a ZIP falls in, most homes first: [{ geoid, state }]. The docs show data as an object or a one-item list. */
export function readCrosswalk(body: unknown): { geoid: string; state?: string; share: number }[] {
  const d = rec(body).data;
  const data = Array.isArray(d) ? rec(d[0]) : rec(d);
  const results = Array.isArray(data.results) ? data.results : [];
  return results
    .map((r) => {
      const o = rec(r);
      const geoid = String(o.geoid ?? o.county ?? o.county_sub ?? "").trim();
      const share = typeof o.res_ratio === "number" ? o.res_ratio : Number(o.res_ratio ?? o.tot_ratio ?? 0) || 0;
      return { geoid, state: typeof o.state === "string" ? o.state.toUpperCase() : undefined, share };
    })
    .filter((r) => /^\d{5}$|^\d{10}$/.test(r.geoid))
    .sort((a, b) => b.share - a.share);
}

/** The FMR entity for a crosswalk place: a county's FIPS + 99999, or a New England town's 10-digit code as is. */
export const entityOf = (geoid: string) => (geoid.length === 5 ? `${geoid}99999` : geoid);

function rentsOf(row: Rec): FmrRents | null {
  const r = [row["Efficiency"], row["One-Bedroom"], row["Two-Bedroom"], row["Three-Bedroom"], row["Four-Bedroom"]].map(num);
  return r.every((n) => !Number.isNaN(n)) ? (r as FmrRents) : null;
}

/** Reads fmr/data/{entityid} for one ZIP. Null when there are no amounts in it. */
export function readFmr(body: unknown, zip: string): VoucherRent | null {
  const data = rec(rec(body).data);
  const basic = data.basicdata;
  const name = (x: unknown) => (typeof x === "string" ? x.trim() : "");
  const yearOf = (row: Rec) => Number(name(data.year) || name(row.year)) || 0;
  if (Array.isArray(basic)) {
    const rows = basic.map(rec);
    const own = rows.find((r) => String(r.zip_code ?? "").trim() === zip);
    const msa = rows.find((r) => /msa/i.test(String(r.zip_code ?? "")));
    const ownRents = own ? rentsOf(own) : null;
    if (own && ownRents) return { zip, year: yearOf(own), kind: "zip", area: `ZIP ${zip}`, rents: ownRents };
    const msaRents = msa ? rentsOf(msa) : null;
    if (msa && msaRents) return { zip, year: yearOf(msa), kind: "metro", area: name(data.area_name) || name(data.metro_name) || "the metro area", rents: msaRents };
    return null;
  }
  const row = rec(basic);
  const rents = rentsOf(row);
  if (!rents) return null;
  const metro = name(data.metro_status) === "1";
  const area = metro ? name(data.area_name) || name(data.metro_name) : name(data.town_name) ? `${name(data.town_name)}, ${name(data.county_name)}` : name(data.county_name) || name(data.area_name);
  return { zip, year: yearOf(row), kind: metro ? "metro" : "county", area: area || "this county", rents };
}

/** HUD's answer in plain words, for a status that isn't 200. */
export function hudProblem(status: number): string {
  if (status === 401) return "HUD didn't accept the token. Make a new one at huduser.gov and save it as HUD_API_TOKEN.";
  if (status === 403) return "The HUD token isn't set up for the Fair Market Rents and USPS crosswalk data. Add both to your HUD User account.";
  if (status === 429) return "HUD asked us to slow down. Try again in a minute.";
  if (status >= 500) return "HUD's data service isn't answering right now. Try again later.";
  return `HUD said no (${status}).`;
}

/** How long a cached answer is good for: a full year's figures until the year ends; a stand-in or a "no data" for a week. */
export const CACHE_DAYS = { fallback: 7, none: 30 } as const;

export type CacheDoc = { zip: string; forYear: number; rent: VoucherRent | null; checkedAt: string; /** Last year's figures, because this year's weren't out yet. */ fallback?: boolean };

export function cacheFresh(doc: CacheDoc | undefined, now: Date): boolean {
  if (!doc) return false;
  const age = (now.getTime() - Date.parse(doc.checkedAt)) / 86_400_000;
  if (!Number.isFinite(age)) return false;
  if (!doc.rent) return age < CACHE_DAYS.none;
  if (doc.fallback) return age < CACHE_DAYS.fallback;
  return true;
}

// ---------- the lookup, with its calls and cache passed in (hud-fmr.ts gives it HUD and Firestore) ----------

/** One GET to HUD: the status and the JSON body ({} when there's none). */
export type HudGet = (url: string) => Promise<{ status: number; body: unknown }>;
export type FmrDeps = {
  get: HudGet;
  readCache: (zip: string, year: number) => Promise<CacheDoc | undefined>;
  writeCache: (doc: CacheDoc) => Promise<void>;
  now: Date;
};

/** A HUD answer that stops the whole lookup (a bad token, HUD down), not just one ZIP. */
export class HudStop extends Error {}

const found = (s: number) => s >= 200 && s < 300;
const missing = (s: number) => s === 400 || s === 404;

/** One ZIP: the crosswalk, then the FMR for this year (or last year's, until this year's is out). Area answers are shared across ZIPs. */
async function lookupZip(zip: string, year: number, deps: FmrDeps, areas: Map<string, Promise<{ status: number; body: unknown }>>): Promise<CacheDoc> {
  const ask = (url: string) => {
    if (!areas.has(url)) areas.set(url, deps.get(url));
    return areas.get(url)!;
  };
  const checkedAt = deps.now.toISOString();
  const none: CacheDoc = { zip, forYear: year, rent: null, checkedAt };
  // The county first; a New England ZIP asks again for its town.
  let cw = await ask(crosswalkUrl(zip, false));
  if (missing(cw.status)) return none;
  if (!found(cw.status)) throw new HudStop(hudProblem(cw.status));
  let place = readCrosswalk(cw.body)[0];
  if (place?.state && TOWN_STATES.has(place.state)) {
    cw = await ask(crosswalkUrl(zip, true));
    if (found(cw.status)) place = readCrosswalk(cw.body)[0] ?? place;
  }
  if (!place) return none;
  for (const [y, fallback] of [[year, false], [year - 1, true]] as const) {
    const r = await ask(fmrUrl(entityOf(place.geoid), y));
    if (missing(r.status)) continue;
    if (!found(r.status)) throw new HudStop(hudProblem(r.status));
    const rent = readFmr(r.body, zip);
    if (rent) return { zip, forYear: year, rent: { ...rent, year: rent.year || y }, checkedAt, ...(fallback ? { fallback: true } : {}) };
  }
  return none;
}

/**
 * What a voucher pays for each ZIP. Without a token: configured false, and nothing is asked.
 * Cached answers come from Firestore; new ones are saved there. A bad token or HUD being down
 * stops the lookup and says so in problem; the ZIPs found before then are still returned.
 */
export async function voucherRentsFor(zipsIn: unknown, token: string | undefined, deps: FmrDeps): Promise<VoucherAnswer> {
  if (!hasToken(token)) return { configured: false, rents: {} };
  const zips = cleanZips(zipsIn);
  const year = fiscalYear(deps.now);
  const rents: Record<string, VoucherRent | null> = {};
  const areas = new Map<string, Promise<{ status: number; body: unknown }>>();
  for (const zip of zips) {
    const cached = await deps.readCache(zip, year);
    if (cached && cacheFresh(cached, deps.now)) { rents[zip] = cached.rent; continue; }
    try {
      const doc = await lookupZip(zip, year, deps, areas);
      rents[zip] = doc.rent;
      await deps.writeCache(doc);
    } catch (e) {
      if (e instanceof HudStop) return { configured: true, problem: e.message, rents };
      throw e;
    }
  }
  return { configured: true, rents };
}
