// The ZIP numbers here are made up for the tests (realistic for Riverside, CA, but not the Census's).
import { describe, expect, it } from "vitest";
import {
  A_NEW,
  FEW_HOMES,
  ageCuts,
  bearingFrom,
  cityKey,
  cityMilesOf,
  classify,
  milesBetween,
  preTicked,
  ringBands,
  scoreZips,
  searchMiles,
  zipLine,
  type RingClass,
  type RingZip,
  type RingZipFacts,
} from "./ring-zips";

const RIVERSIDE = { lat: 33.938, lon: -117.395 };
const DOWNTOWN = { lat: 33.9806, lon: -117.3755 };

const facts = (
  zip: string,
  lat: number,
  lon: number,
  since2010: number | null,
  since2020: number | null,
  homes: number | null,
  more: Partial<RingZipFacts> = {},
): RingZipFacts => ({ zip, lat, lon, since2010, since2020, homes, rent: null, houses: null, renters: null, ...more });

const scored = (zip: string, cls: RingClass, miles: number, since2010: number | null, more: Partial<RingZip> = {}): RingZip => ({
  ...facts(zip, 0, 0, since2010, null, 5000),
  miles,
  bearing: 0,
  cls,
  ...more,
});

describe("milesBetween", () => {
  it("is zero from a point to itself", () => {
    expect(milesBetween(RIVERSIDE, RIVERSIDE)).toBe(0);
  });

  it("puts one degree of latitude at about 69.1 miles", () => {
    expect(milesBetween({ lat: 33, lon: -117 }, { lat: 34, lon: -117 })).toBeCloseTo(69.09, 1);
  });

  it("is the same in both directions", () => {
    const corona = { lat: 33.8753, lon: -117.5664 };
    expect(milesBetween(RIVERSIDE, corona)).toBeCloseTo(milesBetween(corona, RIVERSIDE), 10);
    expect(milesBetween(RIVERSIDE, corona)).toBeGreaterThan(10);
    expect(milesBetween(RIVERSIDE, corona)).toBeLessThan(11);
  });
});

describe("bearingFrom", () => {
  const toward = (dLat: number, dLon: number) => bearingFrom(RIVERSIDE, { lat: RIVERSIDE.lat + dLat, lon: RIVERSIDE.lon + dLon });

  it("reads the four compass points", () => {
    expect(toward(0.01, 0)).toBeCloseTo(0, 1);
    expect(toward(0, 0.01)).toBeCloseTo(90, 1);
    expect(toward(-0.01, 0)).toBeCloseTo(180, 1);
    expect(toward(0, -0.01)).toBeCloseTo(270, 1);
  });

  it("always lands from 0 up to (not including) 360", () => {
    const steps = [-0.05, -0.01, 0, 0.01, 0.05];
    for (const dLat of steps)
      for (const dLon of steps) {
        const b = toward(dLat, dLon);
        expect(b).toBeGreaterThanOrEqual(0);
        expect(b).toBeLessThan(360);
      }
    expect(toward(0.05, -0.0001)).toBeGreaterThan(359);
  });
});

describe("cityMilesOf", () => {
  it("turns Riverside's land area into a radius of about 5.1 miles", () => {
    expect(cityMilesOf(210174379)).toBeCloseTo(5.08, 2);
  });

  it("falls back to 6 miles when there's no area", () => {
    expect(cityMilesOf(0)).toBe(6);
    expect(cityMilesOf(undefined)).toBe(6);
    expect(cityMilesOf(null)).toBe(6);
    expect(cityMilesOf(Number.NaN)).toBe(6);
  });

  it("keeps the radius between 1.5 and 25 miles", () => {
    expect(cityMilesOf(1_000_000)).toBe(1.5);
    expect(cityMilesOf(100_000_000_000)).toBe(25);
  });
});

describe("ringBands and searchMiles", () => {
  it("makes the core 0.4 of the city and the ring 1.6 of it", () => {
    expect(ringBands(10)).toEqual({ core: 4, ring: 16 });
    expect(ringBands(5).core).toBeCloseTo(2, 10);
    expect(ringBands(5).ring).toBeCloseTo(8, 10);
  });

  it("keeps the core at least 1.5 miles and the ring from 5 to 20 miles", () => {
    expect(ringBands(2)).toEqual({ core: 1.5, ring: 5 });
    expect(ringBands(20)).toEqual({ core: 8, ring: 20 });
  });

  it("looks 2.5 times the city's radius around it, from 8 to 25 miles", () => {
    expect(searchMiles(5)).toBe(12.5);
    expect(searchMiles(2)).toBe(8);
    expect(searchMiles(20)).toBe(25);
  });
});

describe("ageCuts", () => {
  it("uses the defaults when no ZIP has an age", () => {
    expect(ageCuts([])).toEqual({ lo: 0.07, hi: 0.15 });
    expect(ageCuts([Number.NaN, Number.POSITIVE_INFINITY])).toEqual({ lo: 0.07, hi: 0.15 });
  });

  it("puts new at the 60th percentile and old at the 30th, in any order", () => {
    const shares = [0.5, 0, 0.25, 0.05, 0.45, 0.1, 0.4, 0.15, 0.35, 0.2, 0.3];
    expect(ageCuts(shares)).toEqual({ lo: 0.15, hi: 0.3 });
  });

  it("never lets new drop below 8% or old below 4%, in a city with almost nothing new", () => {
    expect(ageCuts([0.01, 0.02, 0.03])).toEqual({ lo: 0.04, hi: 0.08 });
  });

  it("never puts old above new", () => {
    for (const shares of [[0.2], [0.01], [0.3, 0.3, 0.3], [0, 0.9], [0.05, 0.06, 0.07, 0.5]]) {
      const { lo, hi } = ageCuts(shares);
      expect(lo).toBeLessThanOrEqual(hi);
      expect(hi).toBeGreaterThanOrEqual(0.08);
      expect(lo).toBeGreaterThanOrEqual(0.04);
    }
  });
});

describe("classify", () => {
  const bands = { core: 2, ring: 8 };
  const cuts = { lo: 0.1, hi: 0.2 };
  const zip = (miles: number, since2010: number | null, since2020: number | null = 0.01, homes: number | null = 5000) => ({ miles, since2010, since2020, homes });

  it("calls a newer-than-most ZIP class B even far out", () => {
    expect(classify(zip(15, 0.4, 0.05), bands, cuts)).toBe("B");
    expect(classify(zip(1, 0.4, 0.05), bands, cuts)).toBe("B");
  });

  it("calls an older-than-most ZIP class C even right downtown", () => {
    expect(classify(zip(0.5, 0.03), bands, cuts)).toBe("C");
    expect(classify(zip(5, 0.09), bands, cuts)).toBe("C");
  });

  it("calls a mostly brand-new ZIP class A", () => {
    expect(classify(zip(1, 0.4, 0.25), bands, cuts)).toBe("A");
    expect(classify(zip(6, cuts.hi, A_NEW), bands, cuts)).toBe("A");
  });

  it("needs brand-new homes to be at least half of the new ones for class A", () => {
    expect(classify(zip(1, 0.4, 0.12), bands, cuts)).toBe("B");
    expect(classify(zip(1, 0.4, 0.2), bands, cuts)).toBe("A");
    expect(classify(zip(1, 0.4, null), bands, cuts)).toBe("B");
  });

  it("lets distance decide when the age is in the middle", () => {
    expect(classify(zip(1, 0.15), bands, cuts)).toBe("A");
    expect(classify(zip(2, 0.15), bands, cuts)).toBe("A");
    expect(classify(zip(5, 0.15), bands, cuts)).toBe("B");
    expect(classify(zip(8, 0.15), bands, cuts)).toBe("B");
    expect(classify(zip(12, 0.15), bands, cuts)).toBe("C");
    expect(classify(zip(12, cuts.lo), bands, cuts)).toBe("C");
    expect(classify(zip(5, cuts.lo), bands, cuts)).toBe("B");
  });

  it("lets distance decide when the Census has no age", () => {
    expect(classify(zip(1, null, null), bands, cuts)).toBe("A");
    expect(classify(zip(5, null, null), bands, cuts)).toBe("B");
    expect(classify(zip(12, null, null), bands, cuts)).toBe("C");
  });

  it("lets distance decide for a ZIP with too few homes to trust its shares", () => {
    expect(classify(zip(12, 0.9, 0.6, FEW_HOMES - 1), bands, cuts)).toBe("C");
    expect(classify(zip(5, 0.01, 0, 40), bands, cuts)).toBe("B");
    expect(classify(zip(6, 0.9, 0.6, FEW_HOMES), bands, cuts)).toBe("A");
    expect(classify(zip(12, 0.4, 0.05, null), bands, cuts)).toBe("B");
  });

  it("keeps a brand-new suburb past the B ring in class B, not the core's class A", () => {
    expect(classify(zip(12, 0.9, 0.6), bands, cuts)).toBe("B");
    expect(classify(zip(17, 0.4, 0.25), bands, cuts)).toBe("B");
  });
});

describe("scoreZips", () => {
  // Riverside's downtown, its ring and beyond. 92521 is the campus: 40 homes, too few to score on.
  const RIVERSIDE_ZIPS: RingZipFacts[] = [
    facts("92570", 33.8, -117.25, 0.05, 0.01, 9000),
    facts("92501", 33.981, -117.374, 0.3, 0.18, 8000),
    facts("92507", 33.976, -117.338, 0.03, 0.01, 12000),
    facts("92506", 33.935, -117.37, 0.38, 0.06, 15000, { rent: 1850, houses: 0.71 }),
    facts("92504", 33.93, -117.41, 0.12, 0.02, 14000),
    facts("92505", 33.92, -117.49, null, null, 13000),
    facts("92508", 33.89, -117.325, 0.22, 0.04, 11000),
    facts("92521", 33.973, -117.328, 0.9, 0.5, 40),
    facts("92883", 33.75, -117.48, 0.45, 0.08, 10000),
  ];
  const brief = (zips: RingZip[]) => zips.map((z) => [z.zip, z.miles, z.bearing, z.cls]);

  it("scores every ZIP from downtown, nearest first, age first and distance second", () => {
    // Cuts from the 7 trusted ages: new at 30%, old under 12%. Rings at 2.04 and 8.16 miles.
    expect(brief(scoreZips(RIVERSIDE_ZIPS, DOWNTOWN, 5.1))).toEqual([
      ["92501", 0.1, 72.2, "A"], // mostly brand new
      ["92507", 2.2, 98.4, "C"], // old, though close
      ["92521", 2.8, 100.9, "B"], // too few homes: the ring it's in
      ["92506", 3.2, 174.3, "B"], // new
      ["92504", 4, 209.5, "B"], // in the middle: the ring it's in
      ["92508", 6.9, 155.2, "B"], // in the middle: the ring it's in
      ["92505", 7.8, 237.5, "B"], // no age: the ring it's in
      ["92570", 14.4, 150, "C"], // old and far
      ["92883", 17, 200.6, "B"], // new, though far
    ]);
  });

  it("rounds miles and bearings to a tenth and keeps the Census numbers", () => {
    const zips = scoreZips(RIVERSIDE_ZIPS, DOWNTOWN, 5.1);
    for (const z of zips) {
      expect(Math.round(z.miles * 10) / 10).toBe(z.miles);
      expect(Math.round(z.bearing * 10) / 10).toBe(z.bearing);
    }
    expect(zips.find((z) => z.zip === "92506")).toMatchObject({ rent: 1850, houses: 0.71, since2010: 0.38, homes: 15000 });
  });

  it("scores again from a ZIP the person says is downtown", () => {
    const fromDowntown = scoreZips(RIVERSIDE_ZIPS, DOWNTOWN, 5.1);
    const from92508 = scoreZips(RIVERSIDE_ZIPS, { lat: 33.89, lon: -117.325 }, 5.1);
    expect(brief(from92508)).toEqual([
      ["92508", 0, 0, "A"], // now downtown, its middling age lets distance decide
      ["92506", 4, 320.3, "B"],
      ["92504", 5.6, 299.6, "B"],
      ["92521", 5.7, 358.3, "B"],
      ["92507", 6, 352.9, "C"],
      ["92501", 6.9, 335.9, "A"],
      ["92570", 7.6, 145.3, "C"],
      ["92505", 9.7, 282.4, "C"], // no age, and now past the ring
      ["92883", 13.1, 222.7, "B"],
    ]);
    const cls = (zips: RingZip[], zip: string) => zips.find((z) => z.zip === zip)?.cls;
    expect(cls(fromDowntown, "92505")).toBe("B");
    expect(cls(from92508, "92505")).toBe("C");
    // Ages that decide on their own don't move.
    for (const zip of ["92501", "92506", "92507", "92570", "92883"]) expect(cls(from92508, zip)).toBe(cls(fromDowntown, zip));
  });

  it("orders ZIPs the same distance away by their number", () => {
    const twins = [facts("92599", 34.0, -117.3755, null, null, null), facts("92502", 34.0, -117.3755, null, null, null)];
    expect(scoreZips(twins, DOWNTOWN, 5.1).map((z) => z.zip)).toEqual(["92502", "92599"]);
  });

  it("comes back empty for no ZIPs", () => {
    expect(scoreZips([], DOWNTOWN, 5.1)).toEqual([]);
  });
});

describe("preTicked", () => {
  const zips = [
    scored("92501", "A", 0.1, 0.3),
    scored("92506", "B", 3.2, 0.38),
    scored("92504", "B", 4, 0.12),
    scored("92508", "B", 6.9, 0.22),
    scored("92505", "B", 7.8, null),
    scored("92507", "C", 2.2, 0.03),
    scored("92883", "B", 17, 0.45),
    scored("92509", "B", 5.5, 0.22),
  ];

  it("ticks only class B, the newest first, then the nearest", () => {
    expect(preTicked(zips)).toEqual(["92883", "92506", "92509", "92508", "92504", "92505"]);
  });

  it("ticks no more than asked", () => {
    expect(preTicked(zips, 2)).toEqual(["92883", "92506"]);
    expect(preTicked(zips, 0)).toEqual([]);
  });

  it("ticks at most 10 by default", () => {
    const many = Array.from({ length: 14 }, (_, i) => scored(String(92600 + i), "B", i + 1, 0.2));
    expect(preTicked(many)).toHaveLength(10);
    expect(preTicked(many)[0]).toBe("92600");
  });

  it("leaves the list it was given in its order", () => {
    const before = zips.map((z) => z.zip);
    preTicked(zips);
    expect(zips.map((z) => z.zip)).toEqual(before);
  });
});

describe("zipLine", () => {
  it("reads a ZIP's card in one line", () => {
    expect(zipLine(scored("92506", "B", 3.4, 0.38, { rent: 1850, houses: 0.71 }))).toBe("92506 · 3.4 mi · 38% built since 2010 · rent $1,850 · 71% houses");
  });

  it("leaves out the numbers the Census didn't have", () => {
    expect(zipLine(scored("92505", "B", 7.8, null))).toBe("92505 · 7.8 mi");
    expect(zipLine(scored("92505", "B", 7, null, { rent: 1625 }))).toBe("92505 · 7.0 mi · rent $1,625");
    expect(zipLine(scored("92505", "B", 7.8, 0.06, { houses: 0.5 }))).toBe("92505 · 7.8 mi · 6% built since 2010 · 50% houses");
  });

  it("still shows a share of zero", () => {
    expect(zipLine(scored("92521", "B", 2.8, 0, { houses: 0 }))).toBe("92521 · 2.8 mi · 0% built since 2010 · 0% houses");
  });
});

describe("cityKey", () => {
  it("joins the state and the city in lowercase", () => {
    expect(cityKey("Riverside", "CA")).toBe("ca-riverside");
    expect(cityKey("  Riverside ", " CA ")).toBe("ca-riverside");
  });

  it("turns spaces and punctuation into single dashes", () => {
    expect(cityKey("St. Louis", "MO")).toBe("mo-st-louis");
    expect(cityKey("San Bernardino", "CA")).toBe("ca-san-bernardino");
    expect(cityKey("Winston-Salem", "NC")).toBe("nc-winston-salem");
    expect(cityKey("Coeur d'Alene", "ID")).toBe("id-coeur-d-alene");
  });

  it("gives the same key however the city is typed", () => {
    expect(cityKey("st louis", "mo")).toBe(cityKey("St. Louis", "MO"));
  });
});
