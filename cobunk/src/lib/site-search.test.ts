import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import { COURSE_FILTERS, addSearchArea, areaName, bedsText, areaProblem, craigslistSite, craigslistUrl, facebookPlace, facebookUrl, isCourse, markLookStep, removeSearchArea, setSiteFilters, siteLinks, siteSearchOf, updateSearchArea, zillowUrl } from "./site-search";
import type { SearchArea } from "./types";

const SA: SearchArea = { id: "a1", city: "San Antonio", state: "TX", zip: "" };
const ZIP: SearchArea = { id: "a2", city: "", state: "", zip: "78201" };
const state = (u: string) => JSON.parse(new URL(u).searchParams.get("searchQueryState")!) as { filterState: Record<string, { value?: boolean; min?: number; max?: number }> };

describe("course search links", () => {
  it("builds Zillow's rental search with the course filters", () => {
    const u = zillowUrl(SA, COURSE_FILTERS);
    expect(u.startsWith("https://www.zillow.com/san-antonio-tx/rentals/?searchQueryState=")).toBe(true);
    const fs = state(u).filterState;
    expect(fs).toMatchObject({ fr: { value: true }, beds: { min: 3 }, mp: { max: 2000 }, sqft: { min: 1100 }, frbo: { value: true }, tow: { value: false }, apa: { value: false }, apco: { value: false }, con: { value: false }, mf: { value: false }, manu: { value: false }, land: { value: false } });
    expect(fs.sf).toBeUndefined();
    expect((state(u) as { usersSearchTerm?: string }).usersSearchTerm).toBe("San Antonio, TX");
    // A ZIP comes first (the book's class B ZIP codes), named the way Zillow names its ZIP pages.
    expect(zillowUrl(ZIP, COURSE_FILTERS)).toMatch(/^https:\/\/www\.zillow\.com\/78201\/rentals\/\?/);
    expect((state(zillowUrl(ZIP, COURSE_FILTERS)) as { usersSearchTerm?: string }).usersSearchTerm).toBe("78201");
    const both = zillowUrl({ id: "a3", city: "Riverside", state: "ca", zip: "92501" }, COURSE_FILTERS);
    expect(both).toMatch(/^https:\/\/www\.zillow\.com\/riverside-ca-92501\/rentals\/\?/);
    expect((state(both) as { usersSearchTerm?: string }).usersSearchTerm).toBe("Riverside, CA 92501");
    const loose = state(zillowUrl(SA, { minBeds: "", minSqft: "", maxRent: "$2,500", housesOnly: false, ownersOnly: false })).filterState;
    expect(loose.mp).toEqual({ max: 2500 });
    expect(loose.beds).toBeUndefined();
    expect(loose.tow).toBeUndefined();
    expect(loose.frbo).toBeUndefined();
  });

  it("searches exactly that many bedrooms when the search says exactly", () => {
    const exact = { ...COURSE_FILTERS, maxRent: "2500", minSqft: "", exactBeds: true };
    expect(state(zillowUrl(SA, exact)).filterState.beds).toEqual({ min: 3, max: 3 });
    expect(new URL(craigslistUrl(ZIP, exact)!).searchParams.get("max_bedrooms")).toBe("3");
    expect(new URL(craigslistUrl(ZIP, COURSE_FILTERS)!).searchParams.get("max_bedrooms")).toBeNull();
    expect(siteLinks(SA, exact)[1].notes).toContain("Marketplace shows 3 or more bedrooms: skip the bigger homes.");
    expect(bedsText(exact)).toBe("3 bedrooms");
    expect(bedsText(COURSE_FILTERS)).toBe("3+ bedrooms");
    expect(bedsText({ ...exact, minBeds: "" })).toBe("");
    expect(isCourse(exact)).toBe(false);
    expect(isCourse({ minBeds: "3", minSqft: "1100", maxRent: "2000", housesOnly: true, ownersOnly: true })).toBe(true);
  });

  it("builds Facebook Marketplace's rental search", () => {
    const u = new URL(facebookUrl(SA, COURSE_FILTERS));
    expect(u.pathname).toBe("/marketplace/category/propertyrentals");
    expect(Object.fromEntries(u.searchParams)).toEqual({ maxPrice: "2000", isC2CListingOnly: "1", minBedrooms: "3", minAreaSize: "1100", propertyType: "house", exact: "false" });
    expect(facebookUrl({ ...SA, facebook: "https://www.facebook.com/marketplace/sanantonio/propertyrentals?x=1" }, COURSE_FILTERS)).toMatch(/^https:\/\/www\.facebook\.com\/marketplace\/sanantonio\/propertyrentals\?/);
  });

  it("builds Craigslist's search by city, ZIP or Craigslist site", () => {
    // A city alone has no reliable Craigslist link.
    expect(craigslistUrl(SA, COURSE_FILTERS)).toBeNull();
    const zip = new URL(craigslistUrl(ZIP, COURSE_FILTERS)!);
    expect(zip.origin + zip.pathname).toBe("https://www.craigslist.org/search");
    expect(Object.fromEntries(zip.searchParams)).toEqual({ cat: "apa", postal: "78201", radius: "10", min_bedrooms: "3", max_price: "2000", minSqft: "1100", housing_type: "6" });
    const site = new URL(craigslistUrl({ ...SA, craigslist: "https://sanantonio.craigslist.org/" }, COURSE_FILTERS)!);
    expect(site.origin + site.pathname).toBe("https://sanantonio.craigslist.org/search/apa");
    expect(site.searchParams.get("cat")).toBeNull();
    expect(Object.fromEntries(new URL(craigslistUrl({ ...ZIP, craigslist: "sanantonio" }, COURSE_FILTERS)!).searchParams)).toMatchObject({ postal: "78201", search_distance: "10" });
    // Zillow searches the ZIP when the area has one, even with a city.
    expect(zillowUrl({ ...SA, zip: "78201" }, COURSE_FILTERS)).toMatch(/zillow\.com\/san-antonio-tx-78201\/rentals\//);
  });

  it("says what each site can't do in its link", () => {
    const links = siteLinks(SA, COURSE_FILTERS);
    expect(links.map((l) => l.site)).toEqual(["zillow", "facebook", "craigslist"]);
    expect(links[1].notes.join(" ")).toMatch(/location set in your Marketplace/);
    expect(links[2].notes.join(" ")).toMatch(/can't filter to owners/);
    expect(links[2].url).toBeNull();
    expect(links[2].notes[0]).toMatch(/Add a ZIP or this area's Craigslist site/);
    expect(siteLinks(ZIP, COURSE_FILTERS).every((l) => l.url?.startsWith("https://"))).toBe(true);
  });

  it("reads Craigslist sites and Facebook places from links", () => {
    expect(craigslistSite("https://inlandempire.craigslist.org/search/apa")).toBe("inlandempire");
    expect(craigslistSite("inlandempire")).toBe("inlandempire");
    expect(facebookPlace("https://www.facebook.com/marketplace/108424279189115/propertyrentals")).toBe("108424279189115");
  });
});

describe("saved areas and filters", () => {
  it("checks an area", () => {
    expect(areaProblem({ city: "", state: "", zip: "" })).toMatch(/Add a city and state/);
    expect(areaProblem({ city: "Riverside", state: "", zip: "" })).toMatch(/two letters/);
    expect(areaProblem({ city: "", state: "", zip: "9250" })).toMatch(/5 digits/);
    // A ZIP needs its city and state: Zillow's checked link is /riverside-ca-92501/.
    expect(areaProblem({ city: "", state: "", zip: "92501" })).toMatch(/ZIP's city and state/);
    expect(areaProblem({ city: "Riverside", state: "ca", zip: "92501" })).toBeNull();
    expect(areaProblem({ city: "Riverside", state: "ca", zip: "" })).toBeNull();
    expect(areaName({ city: "Riverside", state: "ca", zip: "" })).toBe("Riverside, CA");
    expect(areaName({ city: "", state: "", zip: "92501" })).toBe("ZIP 92501");
  });

  it("adds, changes and removes areas once each, and keeps the filters", () => {
    const s0 = seed();
    expect(siteSearchOf(s0)).toEqual({ filters: COURSE_FILTERS, areas: [] });
    let s = addSearchArea(s0, { city: "Riverside", state: "ca", zip: "", craigslist: "https://inlandempire.craigslist.org" });
    expect(addSearchArea(s, { city: "riverside", state: "CA", zip: "" })).toBe(s);
    expect(addSearchArea(s, { city: "", state: "", zip: "12" })).toBe(s);
    expect(addSearchArea(s, { city: "", state: "", zip: "92501" })).toBe(s);
    const a = siteSearchOf(s).areas[0];
    expect(a).toMatchObject({ city: "Riverside", state: "CA", craigslist: "inlandempire" });
    s = updateSearchArea(s, a.id, { ...a, facebook: "riverside" });
    expect(siteSearchOf(s).areas[0].facebook).toBe("riverside");
    s = setSiteFilters(s, { maxRent: "2200" });
    expect(isCourse(siteSearchOf(s).filters)).toBe(false);
    s = setSiteFilters(s, COURSE_FILTERS);
    expect(isCourse(siteSearchOf(s).filters)).toBe(true);
    s = removeSearchArea(s, a.id);
    expect(siteSearchOf(s).areas).toEqual([]);
  });

  it("ticks the steps of What to look for once each, and unticks them", () => {
    let s = markLookStep(seed(), "ring");
    expect(siteSearchOf(s).done).toEqual(["ring"]);
    expect(markLookStep(s, "ring")).toBe(s);
    s = markLookStep(s, "hunt");
    s = setSiteFilters(s, { maxRent: "1800" });
    expect(siteSearchOf(s).done).toEqual(["ring", "hunt"]);
    s = markLookStep(s, "ring", false);
    expect(siteSearchOf(s).done).toEqual(["hunt"]);
    expect(markLookStep(s, "pins" as never)).toBe(s);
    expect(siteSearchOf(markLookStep(s, "hunt", false)).done).toBeUndefined();
  });
});
