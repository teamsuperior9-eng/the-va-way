// The book's Marketplace listing (Chapter 4.1): the coming-soon listing, the form's fields, the price rule, and
// the helper's rules for the form (extension/rules.js).
import { beforeAll, describe, expect, it } from "vitest";
import { seed } from "./seed";
import type { AppState } from "./types";
import {
  DEFAULT_TEMPLATES, addPublicAddress, comingSoonListing, formOf, marketplaceFields, peopleLivingIn, publicAddressFor, publicAddressProblem,
  removePublicAddress, saveTemplate, setSoon, soonPriceOf,
} from "./listing-templates";
import { OUTSIDE_SHOTS, housePhotos, photosFor, postFlags, todayPlan, topics, writePost } from "./fb-posting";

const TODAY = "2026-11-27";
const AT = new Date(`${TODAY}T12:00:00`);

/** A company still talking to landlords: no house open or opening. */
const noHouses = (): AppState => {
  const s = seed();
  return { ...s, houses: s.houses.map((h) => ({ ...h, status: "lead" as typeof h.status })) };
};

describe("the coming-soon listing", () => {
  it("uses the book's description word for word, disclaimer last, and her power-words title", () => {
    const l = comingSoonListing(noHouses());
    expect(l.title).toBe("Quiet, Private Room – Furnished + All Bills Included");
    expect(l.text.split("\n").slice(1)).toEqual(["Large room available", "Room fully furnished", "Coming soon", "Contact me now", "Please no pets", "Photos are of a similar property"]);
    expect(l.price).toBe(1100);
  });

  it("is on today's list before any house is open or opening, and not after", () => {
    const s = noHouses();
    expect(topics(s, TODAY).map((t) => t.kind)).toEqual(["coming_soon"]);
    const plan = todayPlan(s, AT, { page: false });
    expect(plan.some((x) => x.key === "list:coming_soon")).toBe(true);
    expect(topics(seed(), TODAY).some((t) => t.kind === "coming_soon")).toBe(false);
  });

  it("groups get her Way 1 waitlist ad, word for word with the city", () => {
    const d = writePost(noHouses(), { kind: "coming_soon" }, "group", TODAY);
    expect(d.text).toMatch(/^Affordable furnished rooms available soon in .+\. Utilities \+ WiFi included\. Safe, quiet home\. Reply here or DM me to join the waitlist for early access\.$/);
    const m = writePost(noHouses(), { kind: "coming_soon" }, "marketplace", TODAY);
    expect(m.title).toBeTruthy();
    expect(m.price).toBe(1100);
  });

  it("never goes under $1,000, and a saved wording is used", () => {
    let s = setSoon(noHouses(), { price: 800 });
    expect(soonPriceOf(s)).toBe(1000);
    s = setSoon(s, { price: 1200, people: 3 });
    expect(soonPriceOf(s)).toBe(1200);
    expect(postFlags(s, { title: "t", text: "x", price: 900 }, "marketplace", undefined, "coming_soon")[0]?.why).toMatch(/under \$1,000/);
    expect(postFlags(s, { title: "t", text: "x", price: 900 }, "marketplace", undefined, "rooms_open")).toEqual([]);
    s = saveTemplate(s, "coming_soon", { ...DEFAULT_TEMPLATES.coming_soon, body: "Large room available\nPhotos are to show layout example" });
    expect(comingSoonListing(s).text).toMatch(/Photos are to show layout example$/);
  });
});

describe("the form's fields", () => {
  it("keeps one public address a city and picks the house's city", () => {
    expect(publicAddressProblem({ city: "", address: "123 Main St" })).toMatch(/city/);
    let s = addPublicAddress(seed(), { city: "Charlotte", address: "201 N McDowell St, Charlotte, NC" });
    s = addPublicAddress(s, { city: "Rock Hill", address: "Kroger, 2299 Cherry Rd, Rock Hill, SC" });
    s = addPublicAddress(s, { city: "charlotte", address: "Post office, 1801 Brewton Dr, Charlotte, NC" });
    expect(formOf(s).addresses).toHaveLength(2);
    expect(publicAddressFor(s, "Rock Hill")).toMatch(/Kroger/);
    expect(publicAddressFor(s, "CHARLOTTE")).toMatch(/Brewton/);
    expect(publicAddressFor(s, "Austin")).toMatch(/Kroger/);
    s = removePublicAddress(s, formOf(s).addresses[0].id);
    expect(formOf(s).addresses).toHaveLength(1);
  });

  it("fills House, a private room, furnished, address private, and the people living there", () => {
    const s = addPublicAddress(seed(), { city: seed().houses[0].city, address: "Post office, 1 Main St" });
    const h = s.houses[0];
    const f = marketplaceFields(s, h.id);
    expect(f).toMatchObject({ rentalType: "House", privateRoom: true, furnished: true, addressPrivate: true, people: peopleLivingIn(h), address: "Post office, 1 Main St" });
    expect(f.people).toBeGreaterThanOrEqual(1);
    expect(marketplaceFields(setSoon(noHouses(), { people: 2 })).people).toBe(2);
  });

  it("never puts the outside on Marketplace", () => {
    const s = seed();
    const h = s.houses.find((x) => housePhotos(s, x.id).length)?.id;
    for (const f of photosFor(s, h, "marketplace")) expect(OUTSIDE_SHOTS.has(f.shot ?? "")).toBe(false);
  });
});

type Rules = {
  fieldOf: (label: string) => string | null;
  toggleOf: (label: string) => string | null;
  jobProblem: (job: unknown) => string | null;
};
let R: Rules;
beforeAll(async () => {
  // @ts-expect-error a plain script with no types
  await import("../../extension/rules.js");
  R = (globalThis as unknown as { CoBunkFbRules: Rules }).CoBunkFbRules;
});

describe("the helper reads the form", () => {
  it("knows the book's fields and switches", () => {
    expect(R.fieldOf("How many people live here?")).toBe("people");
    expect(R.fieldOf("Is the room furnished?")).toBe("furnished");
    expect(R.fieldOf("Rental address")).toBe("address");
    expect(R.toggleOf("Private room in a shared property")).toBe("privateRoom");
    expect(R.toggleOf("Keep rental address private")).toBe("addressPrivate");
    expect(R.toggleOf("Hide exact address")).toBe("addressPrivate");
    expect(R.toggleOf("Pets allowed")).toBeNull();
  });

  it("checks the form before anything opens", () => {
    const job = { id: "fbj-abc123", kind: "marketplace", text: "Large room available", title: "Room" };
    expect(R.jobProblem({ ...job, form: { rentalType: "House", privateRoom: true, furnished: true, addressPrivate: true, people: 1, address: "1 Main St" } })).toBeNull();
    expect(R.jobProblem({ ...job, form: { people: 0 } })).toMatch(/People/);
    expect(R.jobProblem({ ...job, form: { address: "" } })).toMatch(/address/);
    expect(R.jobProblem({ ...job, kind: "group", url: "https://www.facebook.com/groups/x1/", form: {} })).toMatch(/Marketplace/);
  });
});
