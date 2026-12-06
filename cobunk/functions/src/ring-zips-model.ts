// The ring finder: a city's ZIP codes (ZCTAs) with the Census numbers on their homes, scored A, B or C.
// The pure parts of functions/src/ring-zips.ts, with tests. The scoring itself is shared with the app:
// src/lib/ring-zips.ts.
//
// Four reads from the Census, all public:
//   1. the city's center and land area     TIGERweb Places, layer 4 (incorporated places), then layer 5
//                                          (census designated places) when the name isn't a city
//   2. the ZIPs around it                  TIGERweb ZCTAs, layer 11, within searchMiles() of the center
//   3. which city each ZIP's center is in  TIGERweb Places layer 4 again, with outlines, checked here
//   4. the homes in each ZIP               the ACS 5-year (B25034 year built, B25064 rent, B25024 houses,
//                                          B25003 renters). This one needs a free Census API key.
//   5. the ZIPs' outlines, for the map     TIGERweb ZCTAs, layer 11, as GeoJSON for exactly the ZIPs kept
// 3, 4 and 5 run side by side; 3 and 5 are left off when they fail. Without the key, or when the ACS is down, the ZIPs still come back, scored by
// distance alone. The key goes only in the ACS address: never in an error or a log.
//
// What's sent: the city and state typed, a map point, and ZIP codes. Nothing about the company.
//
// API references: https://tigerweb.geo.census.gov/tigerwebmain/TIGERweb_restmapservice.html,
// https://www.census.gov/data/developers/data-sets/acs-5year.html

import {
  MAX_RING_ZIPS, cityMilesOf, milesBetween, scoreZips, searchMiles,
  type LatLon, type RingAges, type RingCenter, type RingCitiesResult, type RingZipFacts, type RingZipsResult,
} from "../../src/lib/ring-zips";

/* ---------------- states ---------------- */

/** Two-letter postal code → the Census's 2-digit state code (FIPS). The 50 states, DC and Puerto Rico. */
export const STATE_FIPS: Record<string, string> = {
  AL: "01", AK: "02", AZ: "04", AR: "05", CA: "06", CO: "08", CT: "09", DE: "10", DC: "11", FL: "12",
  GA: "13", HI: "15", ID: "16", IL: "17", IN: "18", IA: "19", KS: "20", KY: "21", LA: "22", ME: "23",
  MD: "24", MA: "25", MI: "26", MN: "27", MS: "28", MO: "29", MT: "30", NE: "31", NV: "32", NH: "33",
  NJ: "34", NM: "35", NY: "36", NC: "37", ND: "38", OH: "39", OK: "40", OR: "41", PA: "42", RI: "44",
  SC: "45", SD: "46", TN: "47", TX: "48", UT: "49", VT: "50", VA: "51", WA: "53", WV: "54", WI: "55",
  WY: "56", PR: "72",
};

/** The Census's 2-digit state code → the postal code. */
export const FIPS_STATE: Record<string, string> = Object.fromEntries(Object.entries(STATE_FIPS).map(([p, f]) => [f, p]));

/* ---------------- what the person typed ---------------- */

// Letters, spaces, dots, dashes and apostrophes, and the brackets TIGERweb puts in a few names
// ("San Buenaventura (Ventura)"), so a suggestion picked from the list is always accepted.
const CITY_CHARS = /^\p{L}[\p{L} .'()-]*$/u;

/** "  san   bernardino " → "san bernardino"; curly apostrophes become straight ones. */
const tidy = (s: string) => s.replace(/[‘’]/g, "'").replace(/\s+/g, " ").trim();

function cityProblem(city: string): string | null {
  if (city.length < 2) return "Type the city's name.";
  if (city.length > 60) return "That city name is too long. Type just the city.";
  if (!CITY_CHARS.test(city)) return "Type the city's name with letters only (spaces, dots, dashes and apostrophes are fine).";
  return null;
}

function readState(raw: unknown): { state: string } | { problem: string } {
  const state = typeof raw === "string" ? raw.trim().toUpperCase() : "";
  if (!state) return { problem: "Pick the state." };
  if (!STATE_FIPS[state]) return { problem: "Pick the state with its two letters, like CA or TX." };
  return { state };
}

/** The city and state for ringZips, or what's wrong with them in plain words. */
export function readRingZipsInput(data: unknown): { city: string; state: string } | { problem: string } {
  const d = (data ?? {}) as Record<string, unknown>;
  const city = tidy(typeof d.city === "string" ? d.city : "");
  const problem = cityProblem(city);
  if (problem) return { problem };
  const st = readState(d.state);
  return "problem" in st ? st : { city, state: st.state };
}

/** The start of a city name for ringCities (2 letters or more), and the state if one was picked. */
export function readRingCitiesInput(data: unknown): { prefix: string; state?: string } | { problem: string } {
  const d = (data ?? {}) as Record<string, unknown>;
  const prefix = tidy(typeof d.prefix === "string" ? d.prefix : "").replace(/[%_]/g, "");
  if (prefix.length < 2) return { problem: "Type at least 2 letters of the city." };
  if (prefix.length > 60 || !CITY_CHARS.test(prefix)) return { problem: "Type the city's name with letters only." };
  if (d.state == null || d.state === "") return { prefix };
  const st = readState(d.state);
  return "problem" in st ? st : { prefix, state: st.state };
}

/* ---------------- errors ---------------- */

export type RingErrorCode = "not-found" | "unavailable" | "invalid-argument";

/** An error the person can read. ring-zips.ts turns it into an HttpsError with the same code. */
export class RingError extends Error {
  constructor(readonly code: RingErrorCode, message: string) {
    super(message);
    this.name = "RingError";
  }
}

export const notFound = (city: string, state: string) => new RingError("not-found", `We couldn't find ${city}, ${state}. Check the spelling.`);
const SLOW = "The Census map took too long to answer. Try again in a minute.";
const DOWN = "The Census map isn't answering right now. Try again in a minute.";

/* ---------------- addresses ---------------- */

export const PLACES = "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Places_CouSub_ConCity_SubMCD/MapServer";
/** Incorporated places (cities, towns, villages). */
export const CITY_LAYER = 4;
/** Census designated places: towns with no city government, like East Los Angeles. */
export const CDP_LAYER = 5;
export const ZCTAS = "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/PUMA_TAD_TAZ_UGA_ZCTA/MapServer/11";
export const ACS = "https://api.census.gov/data";
/** Each call gets this long before we give up on it. */
export const TIMEOUT_MS = 15_000;

/** A query string with every value encoded (spaces as %20). */
const qs = (params: Record<string, string | number>) =>
  Object.entries(params).map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join("&");

/** A value for a TIGERweb where clause: single quotes doubled. */
const quoted = (s: string) => `'${s.replace(/'/g, "''")}'`;

/** The place named `city` in `state`, from layer 4 (cities) or layer 5 (census designated places). */
export function placeUrl(city: string, state: string, layer: number = CITY_LAYER): string {
  return `${PLACES}/${layer}/query?${qs({
    where: `UPPER(BASENAME)=UPPER(${quoted(tidy(city))}) AND STATE='${STATE_FIPS[state]}'`,
    outFields: "NAME,BASENAME,STATE,CENTLAT,CENTLON,GEOID,AREALAND",
    returnGeometry: "false",
    f: "json",
  })}`;
}

/** A point-and-distance search on a TIGERweb layer. */
const around = (p: LatLon, miles: number) => ({
  geometry: `${p.lon},${p.lat}`,
  geometryType: "esriGeometryPoint",
  inSR: 4326,
  spatialRel: "esriSpatialRelIntersects",
  distance: miles,
  units: "esriSRUnit_StatuteMile",
});

/** The ZIPs (ZCTAs) within `miles` of the center. */
export function zctaUrl(center: LatLon, miles: number): string {
  return `${ZCTAS}/query?${qs({ ...around(center, miles), outFields: "ZCTA5,CENTLAT,CENTLON,AREALAND", returnGeometry: "false", f: "json" })}`;
}

/** The cities within `miles` of the center, with their outlines (simplified to about 200 m). */
export function cityOutlinesUrl(center: LatLon, miles: number): string {
  return `${PLACES}/${CITY_LAYER}/query?${qs({ ...around(center, miles), outFields: "BASENAME,STATE", returnGeometry: "true", outSR: 4326, maxAllowableOffset: 0.002, f: "json" })}`;
}

/** City names starting with `prefix` (any case), in one state or all of them. */
export function suggestUrl(prefix: string, state?: string): string {
  const start = tidy(prefix).replace(/[%_]/g, "");
  const inState = state && STATE_FIPS[state] ? ` AND STATE='${STATE_FIPS[state]}'` : "";
  return `${PLACES}/${CITY_LAYER}/query?${qs({
    where: `UPPER(BASENAME) LIKE UPPER(${quoted(`${start}%`)})${inState}`,
    outFields: "BASENAME,STATE",
    orderByFields: "BASENAME",
    resultRecordCount: 8,
    returnGeometry: "false",
    f: "json",
  })}`;
}

/** The housing tables for these ZIPs from one ACS 5-year vintage. */
export const ACS_FIELDS = ["B25034_001E", "B25034_002E", "B25034_003E", "B25064_001E", "B25024_001E", "B25024_002E", "B25003_001E", "B25003_003E"] as const;
export function acsUrl(year: number, zips: string[], key: string): string {
  return `${ACS}/${year}/acs/acs5?get=${ACS_FIELDS.join(",")}&for=zip%20code%20tabulation%20area:${zips.join(",")}&key=${encodeURIComponent(key)}`;
}

/** The ACS 5-year vintages to try, newest first. Each comes out in December for the year before last,
 *  so in December 2026 that's 2025 (out later this month) and then 2024. */
export const acsYears = (now: Date) => [now.getUTCFullYear() - 1, now.getUTCFullYear() - 2];

/* ---------------- reading the answers ---------------- */

type Rec = Record<string, unknown>;
type Feature = { attributes?: Rec; geometry?: { rings?: unknown } };

const featuresOf = (body: unknown): Feature[] => {
  const f = (body as { features?: unknown } | null)?.features;
  return Array.isArray(f) ? (f as Feature[]) : [];
};

/** "+33.9381301" → 33.9381301; anything else → NaN. */
const num = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN);
const round = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d;

/** The city as found: the biggest match by land area, or null when there's none. */
export function readPlace(body: unknown, state: string): RingCenter | null {
  const best = featuresOf(body)
    .map((f) => f.attributes ?? {})
    .map((a) => ({ city: String(a.BASENAME ?? ""), lat: num(a.CENTLAT), lon: num(a.CENTLON), areaLand: num(a.AREALAND) || 0 }))
    .filter((p) => p.city && Number.isFinite(p.lat) && Number.isFinite(p.lon))
    .sort((a, b) => b.areaLand - a.areaLand)[0];
  if (!best) return null;
  return { city: best.city, state, lat: best.lat, lon: best.lon, cityMiles: round(cityMilesOf(best.areaLand), 2) };
}

export type Zcta = { zip: string; lat: number; lon: number };

/** The ZIPs in a TIGERweb ZCTA answer, each once. */
export function readZctas(body: unknown): Zcta[] {
  const seen = new Set<string>();
  const out: Zcta[] = [];
  for (const f of featuresOf(body)) {
    const a = f.attributes ?? {};
    const zip = String(a.ZCTA5 ?? "");
    const lat = num(a.CENTLAT), lon = num(a.CENTLON);
    if (!/^\d{5}$/.test(zip) || !Number.isFinite(lat) || !Number.isFinite(lon) || seen.has(zip)) continue;
    seen.add(zip);
    out.push({ zip, lat, lon });
  }
  return out;
}

/** The `max` ZIPs whose centers are nearest the city's center. */
export function nearestZctas(zctas: Zcta[], center: LatLon, max = MAX_RING_ZIPS): Zcta[] {
  return zctas
    .map((z) => ({ z, miles: milesBetween(center, z) }))
    .sort((a, b) => a.miles - b.miles || a.z.zip.localeCompare(b.z.zip))
    .slice(0, max)
    .map((x) => x.z);
}

/** A city's outline: rings of [lon, lat], outer edges and holes alike. */
export type CityOutline = { city: string; state: string; rings: [number, number][][] };

/** The cities in a TIGERweb answer with outlines. Ones without a usable outline or state are left out. */
export function readCityOutlines(body: unknown): CityOutline[] {
  const out: CityOutline[] = [];
  for (const f of featuresOf(body)) {
    const a = f.attributes ?? {};
    const state = FIPS_STATE[String(a.STATE ?? "")];
    const city = String(a.BASENAME ?? "");
    const raw = f.geometry?.rings;
    const rings = Array.isArray(raw)
      ? raw
        .filter((r): r is unknown[] => Array.isArray(r))
        .map((r) => r.filter((p): p is [number, number] => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])))
        .filter((r) => r.length >= 3)
      : [];
    if (city && state && rings.length) out.push({ city, state, rings });
  }
  return out;
}

/** Whether a point is inside the outline. Even-odd over every ring, so a hole (a ring inside a ring) is outside. */
export function insideRings(p: LatLon, rings: [number, number][][]): boolean {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if (yi > p.lat !== yj > p.lat && p.lon < ((xj - xi) * (p.lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

/** The city a point sits in, or null when it's in none of them. */
export function cityAt(p: LatLon, outlines: CityOutline[]): { city: string; state: string } | null {
  const hit = outlines.find((o) => insideRings(p, o.rings));
  return hit ? { city: hit.city, state: hit.state } : null;
}

/** One ZIP's housing numbers. */
export type AcsFacts = Pick<RingZipFacts, "since2010" | "since2020" | "rent" | "houses" | "renters" | "homes">;

/** A Census number, or null for blanks and its negative "no data" codes (like -666666666). */
const count = (v: unknown): number | null => {
  const n = num(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
};
const share = (part: number | null, total: number | null) => (part == null || total == null || total <= 0 ? null : round(Math.min(1, part / total), 4));

/** The ACS answer (rows of strings, the header first) as each ZIP's numbers. */
export function readAcs(body: unknown): Map<string, AcsFacts> {
  const out = new Map<string, AcsFacts>();
  if (!Array.isArray(body) || !Array.isArray(body[0])) return out;
  const head = (body[0] as unknown[]).map(String);
  const col = (name: string) => head.indexOf(name);
  const zipCol = col("zip code tabulation area");
  if (zipCol < 0) return out;
  for (const row of body.slice(1)) {
    if (!Array.isArray(row)) continue;
    const v = (name: string) => (col(name) < 0 ? null : count(row[col(name)]));
    const zip = String(row[zipCol] ?? "");
    if (!/^\d{5}$/.test(zip)) continue;
    const built = v("B25034_001E"), since2020 = v("B25034_002E"), y2010s = v("B25034_003E");
    const rent = v("B25064_001E");
    out.set(zip, {
      since2010: since2020 == null || y2010s == null ? null : share(since2020 + y2010s, built),
      since2020: share(since2020, built),
      rent: rent == null ? null : Math.round(rent),
      houses: share(v("B25024_002E"), v("B25024_001E")),
      renters: share(v("B25003_003E"), v("B25003_001E")),
      homes: built == null ? null : Math.round(built),
    });
  }
  return out;
}

/** The cities a TIGERweb suggestion answer names, with the postal code, each once. */
export function readSuggestions(body: unknown): RingCitiesResult["cities"] {
  const seen = new Set<string>();
  const out: RingCitiesResult["cities"] = [];
  for (const f of featuresOf(body)) {
    const a = f.attributes ?? {};
    const city = String(a.BASENAME ?? "").trim();
    const state = FIPS_STATE[String(a.STATE ?? "")];
    const k = `${city.toLowerCase()}|${state}`;
    if (!city || !state || seen.has(k)) continue;
    seen.add(k);
    out.push({ city, state });
  }
  return out;
}

/* ---------------- calling the Census ---------------- */

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;
export type RingDeps = {
  fetch: Fetch;
  /** The Census API key, when there is one. */
  key?: string;
  now?: () => Date;
};

/** One TIGERweb call, its JSON, and its failures in plain words. */
async function tiger(url: string, deps: RingDeps): Promise<unknown> {
  let r: Response;
  try {
    r = await deps.fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (e) {
    throw new RingError("unavailable", (e as Error)?.name === "TimeoutError" ? SLOW : DOWN);
  }
  if (!r.ok) throw new RingError("unavailable", DOWN);
  let body: unknown;
  try {
    body = await r.json();
  } catch {
    throw new RingError("unavailable", DOWN);
  }
  if (body && typeof body === "object" && "error" in body) throw new RingError("unavailable", DOWN);
  return body;
}

/** The city's center: a city first, then a census designated place, else "we couldn't find it". */
export async function findCenter(city: string, state: string, deps: RingDeps): Promise<RingCenter> {
  for (const layer of [CITY_LAYER, CDP_LAYER]) {
    const found = readPlace(await tiger(placeUrl(city, state, layer), deps), state);
    if (found) return found;
  }
  throw notFound(tidy(city), state);
}

/** The housing numbers for these ZIPs: the newest ACS vintage that's out, or why there are none. */
export async function fetchAcs(zips: string[], deps: RingDeps): Promise<{ ages: RingAges; year?: number; facts: Map<string, AcsFacts> }> {
  const key = deps.key?.trim();
  if (!key) return { ages: "no-key", facts: new Map() };
  if (!zips.length) return { ages: "ok", facts: new Map() };
  for (const year of acsYears((deps.now ?? (() => new Date()))())) {
    let r: Response;
    try {
      r = await deps.fetch(acsUrl(year, zips, key), { redirect: "manual", headers: { Accept: "application/json" }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch {
      return { ages: "unavailable", facts: new Map() };
    }
    if (r.status === 404) continue;
    // A missing or wrong key sends you to missing_key.html or invalid_key.html.
    if (r.type === "opaqueredirect" || (r.status >= 300 && r.status < 400)) return { ages: "no-key", facts: new Map() };
    if (r.status === 204) return { ages: "ok", year, facts: new Map() };
    if (!r.ok) return { ages: "unavailable", facts: new Map() };
    const text = await r.text().catch(() => "");
    try {
      return { ages: "ok", year, facts: readAcs(JSON.parse(text)) };
    } catch {
      return { ages: /key/i.test(text) ? "no-key" : "unavailable", facts: new Map() };
    }
  }
  return { ages: "unavailable", facts: new Map() };
}

/* ---------------- the ZIPs' outlines, for the map ---------------- */

/** The most outline text kept with an answer (Firestore documents top out at 1 MiB). */
export const SHAPES_MAX = 600_000;

/** The outlines of exactly these ZIPs as GeoJSON, simplified to `offset` degrees (0.002 is about 200 m). */
export function zipShapesUrl(zips: string[], offset = 0.002): string {
  return `${ZCTAS}/query?${qs({
    where: `ZCTA5 IN (${zips.map((z) => `'${z}'`).join(",")})`,
    outFields: "ZCTA5",
    returnGeometry: "true",
    outSR: 4326,
    maxAllowableOffset: offset,
    geometryPrecision: 4,
    f: "geojson",
  })}`;
}

/** A GeoJSON FeatureCollection, as text, of the outlines of these ZIPs only, each once, with only
 *  properties.ZCTA5. Null when none of them came back. */
export function readZipShapes(body: unknown, zips: string[]): string | null {
  const want = new Set(zips);
  const seen = new Set<string>();
  const out: { type: "Feature"; properties: { ZCTA5: string }; geometry: unknown }[] = [];
  for (const f of featuresOf(body) as { properties?: Rec; geometry?: { type?: unknown; coordinates?: unknown } }[]) {
    const zip = String(f.properties?.ZCTA5 ?? "");
    const g = f.geometry;
    if (!want.has(zip) || seen.has(zip) || !g || (g.type !== "Polygon" && g.type !== "MultiPolygon") || !Array.isArray(g.coordinates)) continue;
    seen.add(zip);
    out.push({ type: "Feature", properties: { ZCTA5: zip }, geometry: { type: g.type, coordinates: g.coordinates } });
  }
  return out.length ? JSON.stringify({ type: "FeatureCollection", features: out }) : null;
}

/** The ZIPs' outlines for the map, simplified more if they're too big. Undefined when they don't
 *  come back or are still too big: the map then shows dots, and nothing else is lost. */
export async function fetchZipShapes(zips: string[], deps: RingDeps): Promise<string | undefined> {
  if (!zips.length) return undefined;
  for (const offset of [0.002, 0.005]) {
    try {
      const text = readZipShapes(await tiger(zipShapesUrl(zips, offset), deps), zips);
      if (!text) return undefined;
      if (text.length <= SHAPES_MAX) return text;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

const NO_FACTS: AcsFacts = { since2010: null, since2020: null, rent: null, houses: null, renters: null, homes: null };

/**
 * The whole ring finder for one city: its center, the ZIPs around it, the city each ZIP is in and its
 * housing numbers, scored A, B or C. Throws a RingError the person can read.
 */
export async function findRingZips(input: { city: string; state: string }, deps: RingDeps): Promise<RingZipsResult> {
  const now = (deps.now ?? (() => new Date()))();
  const center = await findCenter(input.city, input.state, deps);
  const radius = round(searchMiles(center.cityMiles), 1);
  const zctas = nearestZctas(readZctas(await tiger(zctaUrl(center, radius), deps)), center);

  // Wide enough to hold every ZIP's center, so any city a center sits in crosses the circle.
  const reach = Math.ceil(Math.max(0, ...zctas.map((z) => milesBetween(center, z))) + 0.5);
  const zips = zctas.map((z) => z.zip);
  const [outlines, acs, shapes] = await Promise.all([
    zctas.length ? tiger(cityOutlinesUrl(center, reach), deps).then(readCityOutlines).catch(() => [] as CityOutline[]) : Promise.resolve([] as CityOutline[]),
    fetchAcs(zips, deps),
    fetchZipShapes(zips, deps),
  ]);

  const facts: RingZipFacts[] = zctas.map((z) => {
    const at = cityAt(z, outlines);
    return { zip: z.zip, lat: z.lat, lon: z.lon, ...(acs.facts.get(z.zip) ?? NO_FACTS), ...(at ?? {}) };
  });
  return {
    center,
    zips: scoreZips(facts, center, center.cityMiles),
    radius,
    ages: acs.ages,
    ...(acs.year ? { acsYear: acs.year } : {}),
    ...(shapes ? { shapes } : {}),
    fetchedAt: now.toISOString(),
    cached: false,
  };
}

/** City names as you type, from TIGERweb. */
export async function suggestCities(prefix: string, state: string | undefined, deps: RingDeps): Promise<RingCitiesResult> {
  return { cities: readSuggestions(await tiger(suggestUrl(prefix, state), deps)) };
}
