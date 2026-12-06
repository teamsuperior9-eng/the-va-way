import { describe, expect, it } from "vitest";
import {
  cacheFresh, cleanZips, crosswalkUrl, entityOf, fiscalYear, fmrUrl, hasToken, readCrosswalk, readFmr, voucherRentsFor,
  type CacheDoc, type FmrDeps,
} from "./hud-fmr-model";

// Shaped like the samples in HUD's docs (huduser.gov/portal/dataset/fmr-api.html, uspszip-api.html).

const SAFMR_METRO = {
  data: {
    county_name: "",
    counties_msa: "Alexandria city, VA; Arlington County, VA; District of Columbia, DC",
    town_name: "",
    metro_status: "1",
    metro_name: "Washington-Arlington-Alexandria, DC-VA-MD-WV",
    area_name: "Washington-Arlington-Alexandria, DC-VA-MD HUD Metro FMR Area",
    smallarea_status: "1",
    year: "2024",
    basicdata: [
      { zip_code: "MSA level", Efficiency: 1772, "One-Bedroom": 1803, "Two-Bedroom": 2045, "Three-Bedroom": 2544, "Four-Bedroom": 3015 },
      { zip_code: "20001", Efficiency: 2460, "One-Bedroom": 2500, "Two-Bedroom": 2840, "Three-Bedroom": 3530, "Four-Bedroom": 4190 },
      { zip_code: "20002", Efficiency: 1750, "One-Bedroom": 1780, "Two-Bedroom": 2020, "Three-Bedroom": 2510, "Four-Bedroom": 2980 },
    ],
  },
};

const NE_TOWN = {
  data: {
    county_name: "Rutland County, VT",
    counties_msa: "",
    town_name: "Wallingford town",
    metro_status: "0",
    metro_name: "",
    basicdata: { Efficiency: "758.0", "One-Bedroom": "769.0", "Two-Bedroom": "948.0", "Three-Bedroom": "1186.0", "Four-Bedroom": "1386.0", year: "2017" },
  },
};

const METRO_COUNTY = {
  data: {
    county_name: "Autauga County, AL",
    counties_msa: "",
    town_name: "",
    metro_status: "1",
    metro_name: "Montgomery, AL MSA",
    area_name: "Montgomery, AL MSA",
    smallarea_status: "0",
    year: "2026",
    basicdata: { Efficiency: "901.0", "One-Bedroom": "907.0", "Two-Bedroom": "1069.0", "Three-Bedroom": "1388.0", "Four-Bedroom": "1590.0", year: "2026" },
  },
};

const CROSSWALK = {
  data: {
    year: "2026", quarter: "2", input: "92506", crosswalk_type: "zip-county",
    results: [
      { geoid: "06071", res_ratio: 0.02, bus_ratio: 0.01, oth_ratio: 0, tot_ratio: 0.02, city: "RIVERSIDE", state: "CA" },
      { geoid: "06065", res_ratio: 0.98, bus_ratio: 0.99, oth_ratio: 1, tot_ratio: 0.98, city: "RIVERSIDE", state: "CA" },
    ],
  },
};

describe("reading HUD's answers", () => {
  it("takes a ZIP's own Small Area FMR", () => {
    expect(readFmr(SAFMR_METRO, "20001")).toEqual({ zip: "20001", year: 2024, kind: "zip", area: "ZIP 20001", rents: [2460, 2500, 2840, 3530, 4190] });
  });

  it("falls back to the metro row for a ZIP HUD doesn't list", () => {
    const r = readFmr(SAFMR_METRO, "20999");
    expect(r?.kind).toBe("metro");
    expect(r?.area).toBe("Washington-Arlington-Alexandria, DC-VA-MD HUD Metro FMR Area");
    expect(r?.rents).toEqual([1772, 1803, 2045, 2544, 3015]);
  });

  it("reads a single row with amounts as strings (a New England town)", () => {
    expect(readFmr(NE_TOWN, "05773")).toEqual({ zip: "05773", year: 2017, kind: "county", area: "Wallingford town, Rutland County, VT", rents: [758, 769, 948, 1186, 1386] });
  });

  it("calls a metro county's figure the metro's", () => {
    const r = readFmr(METRO_COUNTY, "36067");
    expect(r).toMatchObject({ kind: "metro", area: "Montgomery, AL MSA", year: 2026, rents: [901, 907, 1069, 1388, 1590] });
  });

  it("gives nothing for an answer without amounts", () => {
    expect(readFmr({}, "12345")).toBeNull();
    expect(readFmr({ data: { basicdata: { Efficiency: "", "One-Bedroom": "800" } } }, "12345")).toBeNull();
    expect(readFmr({ data: { basicdata: [{ zip_code: "11111", Efficiency: 1 }] } }, "12345")).toBeNull();
  });

  it("reads the crosswalk, most homes first, whether data is an object or a list", () => {
    expect(readCrosswalk(CROSSWALK).map((r) => r.geoid)).toEqual(["06065", "06071"]);
    expect(readCrosswalk({ data: [CROSSWALK.data] })[0]).toEqual({ geoid: "06065", state: "CA", share: 0.98 });
    expect(readCrosswalk({ data: { results: [{ geoid: "bad" }] } })).toEqual([]);
    expect(readCrosswalk(null)).toEqual([]);
  });

  it("builds the addresses HUD expects", () => {
    expect(entityOf("06065")).toBe("0606599999");
    expect(entityOf("5002175925")).toBe("5002175925");
    expect(fmrUrl("0606599999", 2027)).toBe("https://www.huduser.gov/hudapi/public/fmr/data/0606599999?year=2027");
    expect(crosswalkUrl("92506", false)).toBe("https://www.huduser.gov/hudapi/public/usps?type=2&query=92506");
    expect(crosswalkUrl("05773", true)).toBe("https://www.huduser.gov/hudapi/public/usps?type=11&query=05773");
  });
});

describe("the small rules", () => {
  it("knows HUD's fiscal year", () => {
    expect(fiscalYear(new Date("2026-09-30T12:00:00Z"))).toBe(2026);
    expect(fiscalYear(new Date("2026-10-01T12:00:00Z"))).toBe(2027);
  });

  it("keeps only real ZIPs, once each", () => {
    expect(cleanZips(["92506", "92506-1234", " 20001 ", "abc", 5, "00000", "1234"])).toEqual(["92506", "20001"]);
    expect(cleanZips("92506")).toEqual([]);
  });

  it("treats an empty or placeholder token as none", () => {
    expect(hasToken(undefined)).toBe(false);
    expect(hasToken("")).toBe(false);
    expect(hasToken(" none ")).toBe(false);
    expect(hasToken("eyJ0eXAiOiJKV1Qi.abc")).toBe(true);
  });

  it("keeps a year's figures; rechecks a stand-in after a week and a miss after a month", () => {
    const now = new Date("2026-12-06T00:00:00Z");
    const rent = readFmr(METRO_COUNTY, "36067");
    const at = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();
    expect(cacheFresh({ zip: "36067", forYear: 2027, rent, checkedAt: at(200) }, now)).toBe(true);
    expect(cacheFresh({ zip: "36067", forYear: 2027, rent, checkedAt: at(8), fallback: true }, now)).toBe(false);
    expect(cacheFresh({ zip: "36067", forYear: 2027, rent: null, checkedAt: at(10) }, now)).toBe(true);
    expect(cacheFresh({ zip: "36067", forYear: 2027, rent: null, checkedAt: at(31) }, now)).toBe(false);
    expect(cacheFresh(undefined, now)).toBe(false);
  });
});

describe("looking up ZIPs", () => {
  const now = new Date("2026-12-06T00:00:00Z");
  function deps(routes: Record<string, { status: number; body: unknown }>, cache: Record<string, CacheDoc> = {}) {
    const calls: string[] = [];
    const written: CacheDoc[] = [];
    const d: FmrDeps = {
      get: async (url) => { calls.push(url); return routes[url] ?? { status: 404, body: {} }; },
      readCache: async (zip, year) => cache[`${zip}_${year}`],
      writeCache: async (doc) => { written.push(doc); },
      now,
    };
    return { d, calls, written };
  }

  it("without a token, asks nothing and says it isn't set up", async () => {
    const { d, calls } = deps({});
    expect(await voucherRentsFor(["92506"], "", d)).toEqual({ configured: false, rents: {} });
    expect(await voucherRentsFor(["92506"], undefined, d)).toEqual({ configured: false, rents: {} });
    expect(calls).toEqual([]);
  });

  it("goes ZIP → county → this year's FMR, and saves it", async () => {
    const { d, calls, written } = deps({
      [crosswalkUrl("20001", false)]: { status: 200, body: { data: { results: [{ geoid: "11001", res_ratio: 1, state: "DC" }] } } },
      [fmrUrl("1100199999", 2027)]: { status: 200, body: SAFMR_METRO },
    });
    const r = await voucherRentsFor(["20001"], "tok", d);
    expect(r.configured).toBe(true);
    expect(r.rents["20001"]?.rents[4]).toBe(4190);
    expect(calls).toEqual([crosswalkUrl("20001", false), fmrUrl("1100199999", 2027)]);
    expect(written[0]).toMatchObject({ zip: "20001", forYear: 2027, checkedAt: now.toISOString() });
    expect(written[0].fallback).toBeUndefined();
  });

  it("uses last year's figures until this year's are out, and marks them", async () => {
    const { d, written } = deps({
      [crosswalkUrl("36067", false)]: { status: 200, body: { data: { results: [{ geoid: "01001", res_ratio: 1, state: "AL" }] } } },
      [fmrUrl("0100199999", 2026)]: { status: 200, body: METRO_COUNTY },
    });
    const r = await voucherRentsFor(["36067"], "tok", d);
    expect(r.rents["36067"]?.year).toBe(2026);
    expect(written[0].fallback).toBe(true);
  });

  it("asks a New England ZIP for its town", async () => {
    const { d, calls } = deps({
      [crosswalkUrl("05773", false)]: { status: 200, body: { data: { results: [{ geoid: "50021", res_ratio: 1, state: "VT" }] } } },
      [crosswalkUrl("05773", true)]: { status: 200, body: { data: { results: [{ geoid: "5002175925", res_ratio: 1, state: "VT" }] } } },
      [fmrUrl("5002175925", 2027)]: { status: 200, body: NE_TOWN },
    });
    const r = await voucherRentsFor(["05773"], "tok", d);
    expect(r.rents["05773"]?.area).toBe("Wallingford town, Rutland County, VT");
    expect(calls).toContain(fmrUrl("5002175925", 2027));
  });

  it("uses the cache, and remembers a ZIP HUD doesn't know", async () => {
    const cached: CacheDoc = { zip: "20002", forYear: 2027, rent: readFmr(SAFMR_METRO, "20002"), checkedAt: now.toISOString() };
    const { d, calls, written } = deps({}, { "20002_2027": cached });
    const r = await voucherRentsFor(["20002", "99999"], "tok", d);
    expect(r.rents["20002"]?.rents[0]).toBe(1750);
    expect(r.rents["99999"]).toBeNull();
    expect(calls).toEqual([crosswalkUrl("99999", false)]);
    expect(written).toEqual([{ zip: "99999", forYear: 2027, rent: null, checkedAt: now.toISOString() }]);
  });

  it("stops on a bad token and says so plainly", async () => {
    const { d, written } = deps({ [crosswalkUrl("20001", false)]: { status: 401, body: {} } });
    const r = await voucherRentsFor(["20001", "20002"], "tok", d);
    expect(r).toEqual({ configured: true, problem: expect.stringMatching(/didn't accept the token/), rents: {} });
    expect(written).toEqual([]);
  });
});
