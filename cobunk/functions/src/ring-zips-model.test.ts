// Every Census answer here is made up for the tests, in the shape the live services send (checked
// against TIGERweb in December 2026). No test reaches the network: fetch is a stand-in.
import { describe, expect, it, vi } from "vitest";
import {
  ACS_FIELDS, CDP_LAYER, FIPS_STATE, RingError, STATE_FIPS, acsUrl, acsYears, cityAt, fetchAcs, findCenter, findRingZips, insideRings,
  nearestZctas, placeUrl, readAcs, readCityOutlines, readPlace, readRingCitiesInput, readRingZipsInput, readSuggestions, readZctas,
  SHAPES_MAX, fetchZipShapes, readZipShapes, suggestCities, suggestUrl, zctaUrl, zipShapesUrl, type Fetch,
} from "./ring-zips-model";
import { MAX_RING_ZIPS } from "../../src/lib/ring-zips";

const KEY = "k3y-for-tests-0001";
const NOW = () => new Date("2026-12-06T12:00:00Z");

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const features = (rows: Record<string, unknown>[]) => ({ features: rows.map((attributes) => ({ attributes })) });

const RIVERSIDE = { NAME: "Riverside city", BASENAME: "Riverside", STATE: "06", CENTLAT: "+33.9500000", CENTLON: "-117.4000000", GEOID: "0662000", AREALAND: 210174379 };

const ZCTAS = features([
  { ZCTA5: "92508", CENTLAT: "+33.8900000", CENTLON: "-117.3300000", AREALAND: 28407501 },
  { ZCTA5: "92501", CENTLAT: "+33.9700000", CENTLON: "-117.3900000", AREALAND: 18250412 },
  { ZCTA5: "92509", CENTLAT: "+34.0000000", CENTLON: "-117.5000000", AREALAND: 70112093 },
  { ZCTA5: "92507", CENTLAT: "+33.9700000", CENTLON: "-117.3300000", AREALAND: 24876150 },
  { ZCTA5: "92506", CENTLAT: "+33.9300000", CENTLON: "-117.3700000", AREALAND: 41830644 },
]);

const box = (w: number, s: number, e: number, n: number): [number, number][] => [[w, s], [w, n], [e, n], [e, s], [w, s]];
// Riverside with an unincorporated pocket (a hole) around 92507's center, and Jurupa Valley to the northwest.
const OUTLINES = {
  features: [
    { attributes: { BASENAME: "Riverside", STATE: "06" }, geometry: { rings: [box(-117.48, 33.85, -117.28, 33.99), box(-117.35, 33.95, -117.31, 33.98)] } },
    { attributes: { BASENAME: "Jurupa Valley", STATE: "06" }, geometry: { rings: [box(-117.56, 33.99, -117.45, 34.05)] } },
  ],
};

// The ZIPs' outlines as TIGERweb sends them in GeoJSON: one more ZIP than was kept, and an extra property.
const square = (lon: number, lat: number, d = 0.01) => [[[lon - d, lat - d], [lon + d, lat - d], [lon + d, lat + d], [lon - d, lat + d], [lon - d, lat - d]]];
const SHAPES = {
  type: "FeatureCollection",
  features: [
    ...["92501:-117.39:33.97", "92506:-117.37:33.93", "92507:-117.33:33.97", "92508:-117.33:33.89", "92509:-117.5:34"].map((s) => {
      const [zip, lon, lat] = s.split(":");
      return { type: "Feature", id: Number(zip), geometry: { type: "Polygon", coordinates: square(Number(lon), Number(lat)) }, properties: { ZCTA5: zip, AREALAND: 1000 } };
    }),
    { type: "Feature", id: 92570, geometry: { type: "Polygon", coordinates: square(-117.25, 33.8) }, properties: { ZCTA5: "92570" } },
  ],
};

const ACS_HEAD = [...ACS_FIELDS, "zip code tabulation area"];
//               homes   2020+   2010s  rent    units   houses  occupied renters
const ACS_ROWS = [
  ACS_HEAD,
  ["9000", "200", "400", "1450", "9000", "3500", "8500", "5100", "92501"],
  ["15000", "300", "900", "2100", "15000", "11000", "14200", "4000", "92506"],
  ["10000", "150", "350", "-666666666", "10000", "6400", "0", "0", "92507"],
  ["12000", "2500", "1500", "2350", "12000", "9100", "11600", "3100", "92508"],
  ["20000", "1200", "2800", "1980", "20000", "15800", "19100", "5300", "92509"],
];

type Route = (url: string) => Response | Promise<Response>;
/** A fetch that answers each Census address from the routes, and records every call. */
function census(routes: Partial<Record<"city" | "cdp" | "zctas" | "shapes" | "outlines" | "acs2025" | "acs2024" | "suggest", Route>>) {
  const calls: string[] = [];
  const fetch = vi.fn(async (url: string) => {
    calls.push(url);
    const route =
      url.includes("api.census.gov/data/2025/") ? routes.acs2025
      : url.includes("api.census.gov/data/2024/") ? routes.acs2024
      : url.includes("/MapServer/11/query") && url.includes("f=geojson") ? routes.shapes
      : url.includes("/MapServer/11/query") ? routes.zctas
      : url.includes(`/MapServer/${CDP_LAYER}/query`) ? routes.cdp
      : url.includes("/MapServer/4/query") && url.includes("returnGeometry=true") ? routes.outlines
      : url.includes("/MapServer/4/query") && url.includes("LIKE") ? routes.suggest
      : url.includes("/MapServer/4/query") ? routes.city
      : undefined;
    if (!route) throw new Error(`No route for ${url}`);
    return route(url);
  });
  return { fetch: fetch as unknown as Fetch, calls };
}

const fullCensus = (over: Parameters<typeof census>[0] = {}) =>
  census({
    city: () => json(features([RIVERSIDE])),
    zctas: () => json(ZCTAS),
    shapes: () => json(SHAPES),
    outlines: () => json(OUTLINES),
    acs2025: () => new Response("Not found", { status: 404 }),
    acs2024: () => json(ACS_ROWS),
    ...over,
  });

describe("state codes", () => {
  it("knows all 50 states, DC and Puerto Rico, both ways", () => {
    expect(Object.keys(STATE_FIPS)).toHaveLength(52);
    expect(STATE_FIPS.CA).toBe("06");
    expect(STATE_FIPS.DC).toBe("11");
    expect(STATE_FIPS.WY).toBe("56");
    expect(STATE_FIPS.PR).toBe("72");
    expect(FIPS_STATE["06"]).toBe("CA");
    expect(FIPS_STATE["48"]).toBe("TX");
    expect(new Set(Object.values(STATE_FIPS)).size).toBe(52);
  });
});

describe("what the person typed", () => {
  it("tidies the city and reads the state in any case", () => {
    expect(readRingZipsInput({ orgId: "o1", city: "  san   bernardino ", state: "ca" })).toEqual({ city: "san bernardino", state: "CA" });
    expect(readRingZipsInput({ city: "Coeur d’Alene", state: "ID" })).toEqual({ city: "Coeur d'Alene", state: "ID" });
    expect(readRingZipsInput({ city: "Española", state: "NM" })).toEqual({ city: "Española", state: "NM" });
    expect(readRingZipsInput({ city: "Winston-Salem", state: "NC" })).toEqual({ city: "Winston-Salem", state: "NC" });
    expect(readRingZipsInput({ city: "San Buenaventura (Ventura)", state: "CA" })).toEqual({ city: "San Buenaventura (Ventura)", state: "CA" });
  });

  it("says plainly what's wrong", () => {
    expect(readRingZipsInput({ city: "R", state: "CA" })).toEqual({ problem: "Type the city's name." });
    expect(readRingZipsInput({ state: "CA" })).toEqual({ problem: "Type the city's name." });
    expect(readRingZipsInput({ city: "x".repeat(61), state: "CA" })).toMatchObject({ problem: expect.stringContaining("too long") });
    expect(readRingZipsInput({ city: "Riverside'; DROP", state: "CA" })).toMatchObject({ problem: expect.stringContaining("letters only") });
    expect(readRingZipsInput({ city: "92501", state: "CA" })).toMatchObject({ problem: expect.stringContaining("letters only") });
    expect(readRingZipsInput({ city: "Riverside" })).toEqual({ problem: "Pick the state." });
    expect(readRingZipsInput({ city: "Riverside", state: "ZZ" })).toMatchObject({ problem: expect.stringContaining("two letters") });
  });

  it("needs 2 letters to suggest cities, and drops wildcards", () => {
    expect(readRingCitiesInput({ prefix: "R" })).toEqual({ problem: "Type at least 2 letters of the city." });
    expect(readRingCitiesInput({ prefix: "Ri%_" })).toEqual({ prefix: "Ri" });
    expect(readRingCitiesInput({ prefix: "rive", state: "ca" })).toEqual({ prefix: "rive", state: "CA" });
    expect(readRingCitiesInput({ prefix: "rive", state: "" })).toEqual({ prefix: "rive" });
    expect(readRingCitiesInput({ prefix: "rive", state: "QQ" })).toMatchObject({ problem: expect.any(String) });
  });
});

describe("addresses", () => {
  it("looks the city up by name in any case, with quotes doubled", () => {
    const url = placeUrl("Coeur d'Alene", "ID");
    expect(url.startsWith("https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Places_CouSub_ConCity_SubMCD/MapServer/4/query?")).toBe(true);
    expect(url).not.toContain(" ");
    const where = new URL(url).searchParams.get("where");
    expect(where).toBe("UPPER(BASENAME)=UPPER('Coeur d''Alene') AND STATE='16'");
    expect(new URL(placeUrl("East Los Angeles", "CA", CDP_LAYER)).pathname).toContain("/MapServer/5/query");
  });

  it("searches ZIPs around the center by distance in miles", () => {
    const p = new URL(zctaUrl({ lat: 33.95, lon: -117.4 }, 12.7)).searchParams;
    expect(p.get("geometry")).toBe("-117.4,33.95");
    expect(p.get("distance")).toBe("12.7");
    expect(p.get("units")).toBe("esriSRUnit_StatuteMile");
    expect(p.get("inSR")).toBe("4326");
    expect(p.get("outFields")).toBe("ZCTA5,CENTLAT,CENTLON,AREALAND");
  });

  it("suggests cities by the start of the name, in one state or all", () => {
    const p = new URL(suggestUrl("Coeur d'A%_", "ID")).searchParams;
    expect(p.get("where")).toBe("UPPER(BASENAME) LIKE UPPER('Coeur d''A%') AND STATE='16'");
    expect(p.get("orderByFields")).toBe("BASENAME");
    expect(p.get("resultRecordCount")).toBe("8");
    expect(new URL(suggestUrl("rive")).searchParams.get("where")).toBe("UPPER(BASENAME) LIKE UPPER('rive%')");
  });

  it("asks the ACS for every ZIP at once", () => {
    expect(acsUrl(2024, ["92501", "92506"], KEY)).toBe(
      `https://api.census.gov/data/2024/acs/acs5?get=B25034_001E,B25034_002E,B25034_003E,B25064_001E,B25024_001E,B25024_002E,B25003_001E,B25003_003E&for=zip%20code%20tabulation%20area:92501,92506&key=${KEY}`,
    );
    expect(acsYears(NOW())).toEqual([2025, 2024]);
  });
});

describe("reading TIGERweb", () => {
  it("reads the signed center and keeps the biggest place by land area", () => {
    const small = { ...RIVERSIDE, NAME: "Riverside town", CENTLAT: "+40.1000000", CENTLON: "-75.0000000", AREALAND: 2_000_000 };
    const got = readPlace(features([small, RIVERSIDE]), "CA")!;
    expect(got).toMatchObject({ city: "Riverside", state: "CA", lat: 33.95, lon: -117.4 });
    expect(got.cityMiles).toBeCloseTo(5.08, 2);
  });

  it("finds nothing in an empty answer", () => {
    expect(readPlace({ features: [] }, "CA")).toBeNull();
    expect(readPlace({}, "CA")).toBeNull();
    expect(readPlace(features([{ BASENAME: "Riverside", CENTLAT: "", CENTLON: "-117.4" }]), "CA")).toBeNull();
  });

  it("reads each ZIP once and skips broken ones", () => {
    const got = readZctas(features([
      { ZCTA5: "92501", CENTLAT: "+33.9700000", CENTLON: "-117.3900000" },
      { ZCTA5: "92501", CENTLAT: "+33.9700000", CENTLON: "-117.3900000" },
      { ZCTA5: "9250", CENTLAT: "+33.9", CENTLON: "-117.3" },
      { ZCTA5: "92506", CENTLAT: null, CENTLON: "-117.3" },
    ]));
    expect(got).toEqual([{ zip: "92501", lat: 33.97, lon: -117.39 }]);
  });

  it("keeps only the nearest ZIPs", () => {
    const many = Array.from({ length: 70 }, (_, i) => ({ zip: String(90000 + i), lat: 34 + i * 0.01, lon: -117 }));
    const got = nearestZctas(many.slice().reverse(), { lat: 34, lon: -117 });
    expect(got).toHaveLength(MAX_RING_ZIPS);
    expect(got[0].zip).toBe("90000");
    expect(got.at(-1)!.zip).toBe(String(90000 + MAX_RING_ZIPS - 1));
  });

  it("names the city a ZIP's center sits in, and none inside a hole", () => {
    const outlines = readCityOutlines(OUTLINES);
    expect(outlines.map((o) => `${o.city}, ${o.state}`)).toEqual(["Riverside, CA", "Jurupa Valley, CA"]);
    expect(cityAt({ lat: 33.97, lon: -117.39 }, outlines)).toEqual({ city: "Riverside", state: "CA" });
    expect(cityAt({ lat: 33.97, lon: -117.33 }, outlines)).toBeNull();
    expect(cityAt({ lat: 34.0, lon: -117.5 }, outlines)).toEqual({ city: "Jurupa Valley", state: "CA" });
    expect(cityAt({ lat: 35, lon: -117.4 }, outlines)).toBeNull();
    expect(insideRings({ lat: 1, lon: 1 }, [box(0, 0, 2, 2)])).toBe(true);
    expect(insideRings({ lat: 3, lon: 1 }, [box(0, 0, 2, 2)])).toBe(false);
  });

  it("leaves out outlines with no state it knows or no rings", () => {
    expect(readCityOutlines({ features: [
      { attributes: { BASENAME: "Nowhere", STATE: "99" }, geometry: { rings: [box(0, 0, 1, 1)] } },
      { attributes: { BASENAME: "Flat", STATE: "06" }, geometry: { rings: [[[0, 0], [1, 1]]] } },
      { attributes: { BASENAME: "Bare", STATE: "06" } },
    ] })).toEqual([]);
  });

  it("reads city suggestions with the postal code, each once", () => {
    expect(readSuggestions(features([
      { BASENAME: "Riverbank", STATE: "06" },
      { BASENAME: "Riverside", STATE: "06" },
      { BASENAME: "Riverside", STATE: "06" },
      { BASENAME: "Riverside", STATE: "41" },
      { BASENAME: "Riverton", STATE: "99" },
    ]))).toEqual([{ city: "Riverbank", state: "CA" }, { city: "Riverside", state: "CA" }, { city: "Riverside", state: "OR" }]);
  });
});

describe("the ZIPs' outlines", () => {
  it("asks for exactly the kept ZIPs as GeoJSON", () => {
    const p = new URL(zipShapesUrl(["92501", "92506"])).searchParams;
    expect(p.get("where")).toBe("ZCTA5 IN ('92501','92506')");
    expect(p.get("f")).toBe("geojson");
    expect(p.get("outSR")).toBe("4326");
    expect(p.get("maxAllowableOffset")).toBe("0.002");
    expect(p.get("geometryPrecision")).toBe("4");
    expect(new URL(zipShapesUrl(["92501"], 0.005)).searchParams.get("maxAllowableOffset")).toBe("0.005");
  });

  it("keeps only the kept ZIPs, each once, with only their ZIP code", () => {
    const doubled = { ...SHAPES, features: [...SHAPES.features, SHAPES.features[0]] };
    const got = JSON.parse(readZipShapes(doubled, ["92501", "92509"])!);
    expect(got).toEqual({
      type: "FeatureCollection",
      features: [
        { type: "Feature", properties: { ZCTA5: "92501" }, geometry: { type: "Polygon", coordinates: square(-117.39, 33.97) } },
        { type: "Feature", properties: { ZCTA5: "92509" }, geometry: { type: "Polygon", coordinates: square(-117.5, 34) } },
      ],
    });
    expect(readZipShapes(SHAPES, ["90001"])).toBeNull();
    expect(readZipShapes({ type: "FeatureCollection", features: [{ type: "Feature", geometry: null, properties: { ZCTA5: "92501" } }] }, ["92501"])).toBeNull();
  });

  it("simplifies more when the outlines are too big, then gives up on them", async () => {
    const huge = { type: "FeatureCollection", features: [{ type: "Feature", geometry: { type: "Polygon", coordinates: [Array.from({ length: 40_000 }, (_, i) => [-117.39 + i / 1e6, 33.97])] }, properties: { ZCTA5: "92501" } }] };
    const once = census({ shapes: (url) => json(url.includes("0.002") ? huge : SHAPES) });
    const got = await fetchZipShapes(["92501"], { fetch: once.fetch });
    expect(got!.length).toBeLessThanOrEqual(SHAPES_MAX);
    expect(once.calls.map((u) => new URL(u).searchParams.get("maxAllowableOffset"))).toEqual(["0.002", "0.005"]);
    const always = census({ shapes: () => json(huge) });
    expect(await fetchZipShapes(["92501"], { fetch: always.fetch })).toBeUndefined();
    expect(always.calls).toHaveLength(2);
  });

  it("gives up quietly when the outlines fail", async () => {
    const refused = census({ shapes: () => json({ error: { code: 400, message: "Invalid query" } }) });
    expect(await fetchZipShapes(["92501"], { fetch: refused.fetch })).toBeUndefined();
    const slow = census({ shapes: () => Promise.reject(new DOMException("The operation timed out.", "TimeoutError")) });
    expect(await fetchZipShapes(["92501"], { fetch: slow.fetch })).toBeUndefined();
    expect(await fetchZipShapes([], { fetch: slow.fetch })).toBeUndefined();
  });
});

describe("reading the ACS", () => {
  it("works out the shares from the counts", () => {
    const got = readAcs(ACS_ROWS);
    expect(got.get("92501")).toEqual({ since2010: 0.0667, since2020: 0.0222, rent: 1450, houses: 0.3889, renters: 0.6, homes: 9000 });
    expect(got.get("92508")).toMatchObject({ since2010: 0.3333, since2020: 0.2083 });
  });

  it("treats the Census's negative codes as no number, and a zero total as no share", () => {
    expect(readAcs(ACS_ROWS).get("92507")).toEqual({ since2010: 0.05, since2020: 0.015, rent: null, houses: 0.64, renters: null, homes: 10000 });
    const empty = readAcs([ACS_HEAD, ["0", "0", "0", "-666666666", "0", "0", "0", "0", "92599"]]).get("92599");
    expect(empty).toEqual({ since2010: null, since2020: null, rent: null, houses: null, renters: null, homes: 0 });
    const blank = readAcs([ACS_HEAD, ["-999999999", null, "40", "", "100", "60", "-888888888", "10", "92598"]]).get("92598");
    expect(blank).toEqual({ since2010: null, since2020: null, rent: null, houses: 0.6, renters: null, homes: null });
  });

  it("finds the columns by name, whatever their order", () => {
    const got = readAcs([["zip code tabulation area", "B25064_001E", "B25034_001E"], ["92501", "1500", "800"]]);
    expect(got.get("92501")).toMatchObject({ rent: 1500, homes: 800, since2010: null });
    expect(readAcs({ error: "nope" }).size).toBe(0);
    expect(readAcs([["B25064_001E"], ["1500"]]).size).toBe(0);
  });

  it("falls back from 2025 to 2024 when 2025 isn't out yet", async () => {
    const { fetch, calls } = fullCensus();
    const got = await fetchAcs(["92501", "92506"], { fetch, key: KEY, now: NOW });
    expect(got.ages).toBe("ok");
    expect(got.year).toBe(2024);
    expect(got.facts.get("92506")?.rent).toBe(2100);
    expect(calls.map((u) => new URL(u).pathname)).toEqual(["/data/2025/acs/acs5", "/data/2024/acs/acs5"]);
  });

  it("asks without following redirects, and reads the missing-key redirect as no key", async () => {
    const { fetch } = fullCensus({ acs2025: () => new Response(null, { status: 302, headers: { location: "https://api.census.gov/data/missing_key.html" } }) });
    expect(await fetchAcs(["92501"], { fetch, key: KEY, now: NOW })).toMatchObject({ ages: "no-key" });
    expect(vi.mocked(fetch).mock.calls[0][1]).toMatchObject({ redirect: "manual" });
  });

  it("reads a page about the key, instead of numbers, as no key", async () => {
    const { fetch } = fullCensus({ acs2025: () => new Response("<html>Invalid Key</html>", { status: 200 }) });
    expect(await fetchAcs(["92501"], { fetch, key: KEY, now: NOW })).toMatchObject({ ages: "no-key" });
  });

  it("says unavailable when the ACS fails, and never calls without a key", async () => {
    const down = fullCensus({ acs2025: () => new Response("Server error", { status: 500 }) });
    expect(await fetchAcs(["92501"], { fetch: down.fetch, key: KEY, now: NOW })).toMatchObject({ ages: "unavailable" });
    const gone = fullCensus({ acs2024: () => new Response("Not found", { status: 404 }) });
    expect(await fetchAcs(["92501"], { fetch: gone.fetch, key: KEY, now: NOW })).toMatchObject({ ages: "unavailable" });
    const none = fullCensus();
    expect(await fetchAcs(["92501"], { fetch: none.fetch, key: "  ", now: NOW })).toMatchObject({ ages: "no-key" });
    expect(none.calls).toEqual([]);
  });
});

describe("finding the city", () => {
  it("tries census designated places when the name isn't a city", async () => {
    const { fetch, calls } = census({
      city: () => json({ features: [] }),
      cdp: () => json(features([{ NAME: "East Los Angeles CDP", BASENAME: "East Los Angeles", STATE: "06", CENTLAT: "+34.0326201", CENTLON: "-118.1691472", AREALAND: 19303562 }])),
    });
    expect(await findCenter("east los angeles", "CA", { fetch })).toMatchObject({ city: "East Los Angeles", state: "CA", lat: 34.0326201 });
    expect(calls).toHaveLength(2);
  });

  it("says it couldn't find the city when neither layer has it", async () => {
    const { fetch } = census({ city: () => json({ features: [] }), cdp: () => json({ features: [] }) });
    await expect(findCenter(" Riverside ", "CA", { fetch })).rejects.toThrow("We couldn't find Riverside, CA. Check the spelling.");
    await expect(findCenter("Riverside", "CA", { fetch })).rejects.toMatchObject({ code: "not-found" });
  });

  it("says the map is slow or down in plain words", async () => {
    const slow = census({ city: () => Promise.reject(new DOMException("The operation timed out.", "TimeoutError")) });
    await expect(findCenter("Riverside", "CA", { fetch: slow.fetch })).rejects.toThrow("The Census map took too long to answer. Try again in a minute.");
    const down = census({ city: () => new Response("Bad gateway", { status: 502 }) });
    await expect(findCenter("Riverside", "CA", { fetch: down.fetch })).rejects.toMatchObject({ code: "unavailable" });
    const refused = census({ city: () => json({ error: { code: 400, message: "Invalid query" } }) });
    await expect(findCenter("Riverside", "CA", { fetch: refused.fetch })).rejects.toBeInstanceOf(RingError);
  });

  it("suggests cities from TIGERweb", async () => {
    const { fetch } = census({ suggest: () => json(features([{ BASENAME: "Riverside", STATE: "06" }])) });
    expect(await suggestCities("Rive", "CA", { fetch })).toEqual({ cities: [{ city: "Riverside", state: "CA" }] });
  });
});

describe("findRingZips", () => {
  it("returns the city's ZIPs nearest first, with their cities, numbers and class", async () => {
    const { fetch, calls } = fullCensus();
    const got = await findRingZips({ city: "riverside", state: "CA" }, { fetch, key: KEY, now: NOW });

    expect(Object.keys(got).sort()).toEqual(["acsYear", "ages", "cached", "center", "fetchedAt", "radius", "shapes", "zips"]);
    const shapes = JSON.parse(got.shapes!);
    expect(shapes.type).toBe("FeatureCollection");
    expect(shapes.features.map((f: { properties: { ZCTA5: string } }) => f.properties.ZCTA5).sort()).toEqual(["92501", "92506", "92507", "92508", "92509"]);
    expect(got).toMatchObject({ ages: "ok", acsYear: 2024, fetchedAt: "2026-12-06T12:00:00.000Z", cached: false, radius: 12.7 });
    expect(got.center).toEqual({ city: "Riverside", state: "CA", lat: 33.95, lon: -117.4, cityMiles: 5.08 });

    expect(got.zips.map((z) => z.zip)).toEqual(["92501", "92506", "92507", "92508", "92509"]);
    const miles = got.zips.map((z) => z.miles);
    expect(miles).toEqual([...miles].sort((a, b) => a - b));
    expect(Object.fromEntries(got.zips.map((z) => [z.zip, z.cls]))).toEqual({ "92501": "A", "92506": "B", "92507": "C", "92508": "A", "92509": "B" });

    const z = Object.fromEntries(got.zips.map((x) => [x.zip, x]));
    expect(z["92501"]).toMatchObject({ city: "Riverside", state: "CA", rent: 1450, homes: 9000, lat: 33.97, lon: -117.39 });
    expect(z["92507"]).not.toHaveProperty("city");
    expect(z["92507"]).not.toHaveProperty("state");
    expect(z["92509"]).toMatchObject({ city: "Jurupa Valley", state: "CA" });
    expect(z["92501"].bearing).toBeGreaterThanOrEqual(0);
    expect(z["92501"].bearing).toBeLessThan(360);

    expect(new URL(calls.find((u) => u.includes("/MapServer/11/"))!).searchParams.get("distance")).toBe("12.7");
    expect(calls.filter((u) => u.includes(KEY)).every((u) => u.startsWith("https://api.census.gov/"))).toBe(true);
  });

  it("still scores the ZIPs by distance with no key", async () => {
    const { fetch, calls } = fullCensus();
    const got = await findRingZips({ city: "Riverside", state: "CA" }, { fetch, now: NOW });
    expect(got.ages).toBe("no-key");
    expect(got).not.toHaveProperty("acsYear");
    expect(got.zips).toHaveLength(5);
    expect(got.zips.every((z) => z.since2010 === null && z.rent === null)).toBe(true);
    // Rings from a 5-mile city: the core to about 2 miles, the B ring to about 8.
    expect(got.zips.map((z) => z.cls)).toEqual(["A", "B", "B", "B", "B"]);
    expect(calls.some((u) => u.includes("api.census.gov"))).toBe(false);
  });

  it("still answers when the ACS fails, and keeps the key out of the error", async () => {
    const { fetch } = fullCensus({ acs2025: () => new Response("Server error", { status: 500 }) });
    const got = await findRingZips({ city: "Riverside", state: "CA" }, { fetch, key: KEY, now: NOW });
    expect(got.ages).toBe("unavailable");
    expect(got.zips).toHaveLength(5);
    expect(JSON.stringify(got)).not.toContain(KEY);
  });

  it("leaves the cities off when the outlines don't come back", async () => {
    const { fetch } = fullCensus({ outlines: () => new Response("Bad gateway", { status: 502 }) });
    const got = await findRingZips({ city: "Riverside", state: "CA" }, { fetch, key: KEY, now: NOW });
    expect(got.ages).toBe("ok");
    expect(got.zips.some((z) => "city" in z)).toBe(false);
  });

  it("leaves the outlines off when they don't come back", async () => {
    const { fetch } = fullCensus({ shapes: () => new Response("Bad gateway", { status: 502 }) });
    const got = await findRingZips({ city: "Riverside", state: "CA" }, { fetch, key: KEY, now: NOW });
    expect(got).not.toHaveProperty("shapes");
    expect(got.zips).toHaveLength(5);
    expect(got.ages).toBe("ok");
  });

  it("fails with a plain message when the ZIP map is down", async () => {
    const { fetch } = fullCensus({ zctas: () => new Response("Bad gateway", { status: 503 }) });
    await expect(findRingZips({ city: "Riverside", state: "CA" }, { fetch, key: KEY, now: NOW })).rejects.toMatchObject({ code: "unavailable" });
  });
});
