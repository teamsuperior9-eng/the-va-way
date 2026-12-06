// The ring finder (Leads › What to look for, step 1): type a city, see its ZIP codes as the book's rings.
// The Open Door, Chapter 2.2: class A is the core downtown, brand new; class B the ring right outside it,
// houses 5 to 10 years old; class C beyond, older. Real cities aren't circles, so each ZIP is scored on the
// age of its homes first (the Census: share built 2010 or later), and on its distance from downtown second.
//
// Shared by the app and the server: the server (functions/src/ring-zips.ts) reads the Census and scores
// each ZIP from the city's center; the app scores them again when the person says "this ZIP is downtown".
// No imports, so both sides can use it.

export type RingClass = "A" | "B" | "C";

/** What the Census says about one ZIP code (a ZCTA). Shares run 0 to 1; null when the Census has no number. */
export type RingZipFacts = {
  zip: string;
  lat: number;
  lon: number;
  /** Share of homes built 2010 or later (B25034): the class B signal. */
  since2010: number | null;
  /** Share built 2020 or later (B25034): brand new, the class A signal. */
  since2020: number | null;
  /** Median gross rent in dollars (B25064). */
  rent: number | null;
  /** Share of homes that are single-family, detached (B25024). */
  houses: number | null;
  /** Share of occupied homes that are rented (B25003). */
  renters: number | null;
  /** Homes in the ZIP (B25034 total). A ZIP with very few has shares too shaky to score on. */
  homes: number | null;
  /** The city and state the ZIP's center sits in, when it's in a city (TIGERweb places). */
  city?: string;
  state?: string;
};

/** One ZIP, scored from a downtown. */
export type RingZip = RingZipFacts & {
  /** Straight-line miles from downtown. */
  miles: number;
  /** Compass bearing from downtown, degrees clockwise from north (0 to 360). */
  bearing: number;
  cls: RingClass;
};

export type LatLon = { lat: number; lon: number };

/** The city as found: its name, its center, and its rough radius in miles (from its land area). */
export type RingCenter = { city: string; state: string; lat: number; lon: number; cityMiles: number };

/** Whether the Census housing numbers came back: they need a free Census API key on the server. */
export type RingAges = "ok" | "no-key" | "unavailable";

export type RingZipsInput = { orgId: string; city: string; state: string };
export type RingZipsResult = {
  center: RingCenter;
  /** Nearest first. Scored from center. */
  zips: RingZip[];
  /** Miles searched around the center. */
  radius: number;
  ages: RingAges;
  /** The ACS 5-year vintage the numbers came from, like 2024. */
  acsYear?: number;
  /**
   * Each ZIP's outline for the map: GeoJSON FeatureCollection text (TIGERweb, simplified), one Feature per ZIP
   * with properties.ZCTA5. Text, not objects, because Firestore can't keep arrays inside arrays.
   * Missing when the outlines didn't load; the map then shows dots.
   */
  shapes?: string;
  /** ISO time the Census was read (the result is kept 30 days, or 1 day without the housing numbers). */
  fetchedAt: string;
  cached: boolean;
};

export type RingCitiesInput = { orgId: string; prefix: string; state?: string };
export type RingCitiesResult = { cities: { city: string; state: string }[] };

/* ---------------- geometry ---------------- */

const RAD = Math.PI / 180;
const EARTH_MILES = 3958.8;

/** Great-circle miles between two points. */
export function milesBetween(a: LatLon, b: LatLon): number {
  const dLat = (b.lat - a.lat) * RAD, dLon = (b.lon - a.lon) * RAD;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_MILES * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Compass bearing from a to b, degrees clockwise from north, 0 to 360. */
export function bearingFrom(a: LatLon, b: LatLon): number {
  const y = Math.sin((b.lon - a.lon) * RAD) * Math.cos(b.lat * RAD);
  const x = Math.cos(a.lat * RAD) * Math.sin(b.lat * RAD) - Math.sin(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.cos((b.lon - a.lon) * RAD);
  return (Math.atan2(y, x) / RAD + 360) % 360;
}

/** A city's rough radius in miles, from its land area in square meters (TIGERweb AREALAND). */
export function cityMilesOf(areaLandM2: number | null | undefined): number {
  const sqMi = (Number(areaLandM2) || 0) / 2_589_988;
  return sqMi > 0 ? clamp(Math.sqrt(sqMi / Math.PI), 1.5, 25) : 6;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The rings in miles for a city this size: the core (class A) and the outer edge of the class B ring. */
export function ringBands(cityMiles: number): { core: number; ring: number } {
  return { core: Math.max(1.5, 0.4 * cityMiles), ring: clamp(1.6 * cityMiles, 5, 20) };
}

/** How far around the city to look for ZIPs, in miles. */
export const searchMiles = (cityMiles: number) => clamp(2.5 * cityMiles, 8, 25);

/** At most this many ZIPs come back, nearest first. */
export const MAX_RING_ZIPS = 60;

/* ---------------- scoring ---------------- */

/** Below this many homes a ZIP's shares are too shaky to score on (a campus, a PO box ZIP). */
export const FEW_HOMES = 300;
/** A ZIP is brand new (class A by age) when at least this share went up in 2020 or later... */
export const A_NEW = 0.1;

/** Where "new" and "old" fall for this city: the 60th and 30th percentile of the share built since 2010. */
export function ageCuts(shares: number[]): { lo: number; hi: number } {
  const s = shares.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!s.length) return { lo: 0.07, hi: 0.15 };
  const q = (p: number) => s[Math.round(p * (s.length - 1))];
  const hi = Math.max(0.08, q(0.6));
  return { lo: Math.min(hi, Math.max(0.04, q(0.3))), hi };
}

/** The share built since 2010 if it's worth scoring on, else null. */
const ageOf = (z: Pick<RingZipFacts, "since2010" | "homes">) => (z.since2010 == null || (z.homes != null && z.homes < FEW_HOMES) ? null : z.since2010);

/**
 * A ZIP's class. Age first: mostly brand new (and inside the B ring) is A, newer than most of the area is B,
 * older than most is C. Distance second: when the age is in between, or unknown, the ring it sits in decides.
 * Brand-new suburbs past the B ring stay B: the newer ring, not the core.
 */
export function classify(
  z: Pick<RingZipFacts, "since2010" | "since2020" | "homes"> & { miles: number },
  bands: { core: number; ring: number },
  cuts: { lo: number; hi: number },
): RingClass {
  const byDistance: RingClass = z.miles <= bands.core ? "A" : z.miles <= bands.ring ? "B" : "C";
  const n10 = ageOf(z);
  if (n10 == null) return byDistance;
  const n20 = z.since2020 ?? 0;
  if (n10 >= cuts.hi && n20 >= A_NEW && n20 >= n10 * 0.5 && z.miles <= bands.ring) return "A";
  if (n10 >= cuts.hi) return "B";
  if (n10 < cuts.lo) return "C";
  return byDistance;
}

/** Every ZIP scored from a downtown, nearest first. The app calls this again when you pick a new downtown. */
export function scoreZips(facts: RingZipFacts[], center: LatLon, cityMiles: number): RingZip[] {
  const bands = ringBands(cityMiles);
  const cuts = ageCuts(facts.map(ageOf).filter((x): x is number => x != null));
  return facts
    .map((f) => {
      const miles = milesBetween(center, f);
      // Classed on the exact miles: a ZIP just past a ring's edge mustn't round onto it.
      return { ...f, miles: round(miles, 1), bearing: round(bearingFrom(center, f), 1), cls: classify({ ...f, miles }, bands, cuts) };
    })
    .sort((a, b) => a.miles - b.miles || a.zip.localeCompare(b.zip));
}

const round = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d;

/** The ZIPs ticked to begin with: class B, the newest first, at most `max`. */
export function preTicked(zips: RingZip[], max = 10): string[] {
  return zips
    .filter((z) => z.cls === "B")
    .sort((a, b) => (b.since2010 ?? -1) - (a.since2010 ?? -1) || a.miles - b.miles)
    .slice(0, max)
    .map((z) => z.zip);
}

/** A ZIP's card: "92506 · 3.4 mi · 38% built since 2010 · rent $1,850 · 71% houses". Missing numbers are left out. */
export function zipLine(z: RingZip): string {
  const pct = (v: number | null) => (v == null ? null : `${Math.round(v * 100)}%`);
  return [
    z.zip,
    `${z.miles.toFixed(1)} mi`,
    pct(z.since2010) && `${pct(z.since2010)} built since 2010`,
    z.rent != null && z.rent > 0 && `rent $${z.rent.toLocaleString("en-US")}`,
    pct(z.houses) && `${pct(z.houses)} houses`,
  ].filter(Boolean).join(" · ");
}

/** A city's key for the cache and for comparing: "ca-riverside". */
export const cityKey = (city: string, state: string) =>
  `${state.trim().toLowerCase()}-${city.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
