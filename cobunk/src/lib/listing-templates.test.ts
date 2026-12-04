import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import type { AppState } from "./types";
import { DEFAULT_TEMPLATES, PLATFORMS, fillListing, listingFacts, listingFlags, listingFor, missingFields, saveTemplate, templateOf, unknownFields } from "./listing-templates";
import { openRooms, postFlags, writePost } from "./fb-posting";
import { setTour } from "./house-plan";

const TODAY = "2026-11-29";
const fresh = (): AppState => seed();

describe("listing templates", () => {
  it("fills every platform from the house's real rooms, and passes the fair housing check", () => {
    const s = fresh();
    for (const h of s.houses.filter((x) => x.rooms.length)) {
      for (const p of PLATFORMS) {
        const d = listingFor(s, h, p.key, TODAY);
        expect(d.text).not.toMatch(/\{[a-z_]+\}/);
        expect(d.title).not.toMatch(/\{[a-z_]+\}/);
        expect(listingFlags(s, d, p.key)).toEqual([]);
        expect(d.text).not.toContain(h.address); // the street, never the house number
      }
    }
  });

  it("uses the lowest open price and the move-in day", () => {
    const s = fresh();
    const r = openRooms(s, TODAY)[0];
    if (!r) return;
    const h = s.houses.find((x) => x.id === r.houseId)!;
    const d = listingFor(s, h, "marketplace", TODAY, r.beds);
    expect(d.price).toBe(r.price);
    expect(d.text).toContain(`$${r.price.toLocaleString("en-US")}`);
    expect(d.title).toBe("Quiet, Private Room – Furnished + All Bills Included");
    expect(d.text).toContain("🚫 No Pets Allowed (Allergy-Safe Home)");
  });

  it("leaves out a line with nothing to fill, like the tour link before there's a video", () => {
    let s = fresh();
    s = { ...s, settings: { ...s.settings, profile: { ...s.settings.profile, tourLink: "" }, automations: s.settings.automations ? { ...s.settings.automations, details: { ...s.settings.automations.details, tour_link: "" } } : s.settings.automations } };
    const h = s.houses.find((x) => x.rooms.length)!;
    let d = listingFor(s, h, "craigslist", TODAY);
    expect(d.text).not.toContain("video tour");
    expect(d.missing).toContain("tour_link");
    s = setTour(s, h.id, "https://youtu.be/xyz", TODAY);
    d = listingFor(s, s.houses.find((x) => x.id === h.id)!, "craigslist", TODAY);
    expect(d.text).toContain("Two-minute video tour: https://youtu.be/xyz");
    // Marketplace never carries a link.
    expect(listingFor(s, s.houses.find((x) => x.id === h.id)!, "marketplace", TODAY).text).not.toMatch(/https?:/);
  });

  it("drops an empty field from the title with its separator, and rotates the first line", () => {
    const t = { title: "Room · {room_price}/mo · {city}", heads: "One {city}\nTwo {city}", body: "Rules: {house_rules}" };
    const f = { fields: { city: "Nashville", house_rules: "Be kind." } };
    expect(fillListing(t, f).title).toBe("Room · Nashville");
    expect(fillListing(t, f, 0).text.split("\n")[0]).toBe("One Nashville");
    expect(fillListing(t, f, 1).text.split("\n")[0]).toBe("Two Nashville");
    expect(missingFields(t, f)).toEqual(["room_price"]);
    expect(unknownFields({ ...t, body: "{nope}" })).toEqual(["nope"]);
  });

  it("flags wording the fair housing check catches", () => {
    const s = fresh();
    const h = s.houses.find((x) => x.rooms.length)!;
    const d = listingFor(s, h, "craigslist", TODAY);
    expect(listingFlags(s, { ...d, text: `${d.text}\nMen only` }, "craigslist").map((x) => x.text.toLowerCase())).toContain("men only");
  });

  it("saves a template for every house, and goes back to the starting one", () => {
    let s = fresh();
    s = saveTemplate(s, "craigslist", { title: "Room in {city}", heads: "", body: "{room_price} a month" });
    expect(templateOf(s, "craigslist").title).toBe("Room in {city}");
    s = saveTemplate(s, "craigslist", null);
    expect(templateOf(s, "craigslist")).toEqual(DEFAULT_TEMPLATES.craigslist);
  });
});

describe("Post on Facebook reads the saved templates", () => {
  it("starts Marketplace and group drafts from a saved template, with the same draft shape", () => {
    let s = fresh();
    const r = openRooms(s, TODAY)[0];
    if (!r) return;
    const before = writePost(s, { kind: "rooms_open", houseId: r.houseId }, "marketplace", TODAY);
    expect(before.title).not.toBe("Quiet room in {city}".replace("{city}", r.city));
    s = saveTemplate(s, "marketplace", { title: "Quiet room in {city}", heads: "Private room near {house_area}", body: "{room_price} a month · move in {move_in_date}\n{house_rules}" });
    const d = writePost(s, { kind: "rooms_open", houseId: r.houseId }, "marketplace", TODAY);
    expect(d).toMatchObject({ title: `Quiet room in ${r.city}`, price: r.price, houseId: r.houseId, bedIds: r.beds.map((b) => b.id) });
    expect(d.text.split("\n")[0]).toBe(`Private room near ${r.area}`);
    expect(postFlags(s, d, "marketplace")).toEqual([]);
    // Groups use the groups template, and the Page keeps CoBunk's own writer.
    s = saveTemplate(s, "fb_group", DEFAULT_TEMPLATES.fb_group);
    const g0 = writePost(s, { kind: "rooms_open", houseId: r.houseId }, "group", TODAY, 0);
    const g1 = writePost(s, { kind: "rooms_open", houseId: r.houseId }, "group", TODAY, 1);
    expect(g0.text).not.toBe(g1.text);
    expect(writePost(s, { kind: "rooms_open", houseId: r.houseId }, "page", TODAY).text).toBe(writePost(fresh(), { kind: "rooms_open", houseId: r.houseId }, "page", TODAY).text);
    expect(listingFacts(s, s.houses.find((h) => h.id === r.houseId)!, TODAY, r.beds).price).toBe(r.price);
  });
});
