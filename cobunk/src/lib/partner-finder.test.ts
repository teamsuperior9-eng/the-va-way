import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import {
  LOOKUP_TITLES, addFoundPartner, dedupe, directionsUrl, findProblem, lookupPlace, milesBetween, nextVisitDay, partnerFor, planVisits, saveFoundContact, tidyName, tidyPhone, visitOrder, type FoundPlace,
} from "./partner-finder";
import { locate } from "../server/partner-sources";
import { TITLES_MAX } from "../../functions/src/contact-lookup-model";

const NOW = "2026-11-29T15:00:00.000Z";
const place = (x: Partial<FoundPlace> = {}): FoundPlace => ({
  id: "cms:1", name: "Bronx VA Medical Center", category: "va", type: "Acute Care - Veterans Administration", address: "130 West Kingsbridge Road", city: "Bronx", state: "NY", zip: "10468",
  phone: "(718) 584-9000", tags: ["VA"], source: "CMS", checkedOn: "2026-11-29", lat: 40.8669, lng: -73.9050, miles: 2.8, ...x,
});

describe("finding partners", () => {
  it("asks for a place, a state, a distance and a kind", () => {
    expect(findProblem({ where: "", state: "NY", radius: 10, categories: ["va"] })).toMatch(/city or a ZIP/);
    expect(findProblem({ where: "Bronx", state: "", radius: 10, categories: ["va"] })).toMatch(/state/);
    expect(findProblem({ where: "Bronx", state: "NY", radius: 7, categories: ["va"] })).toMatch(/how far/);
    expect(findProblem({ where: "Bronx", state: "NY", radius: 10, categories: [] })).toMatch(/kind of place/);
    expect(findProblem({ where: "10451", state: "NY", radius: 10, categories: ["va"] })).toBeNull();
  });

  it("finds a city, a NYC borough, a county or a ZIP code", () => {
    expect(locate("Bronx", "NY")).toMatchObject({ label: "Bronx, NY" });
    expect(locate("brooklyn", "NY")?.label).toBe("Brooklyn, NY");
    expect(locate("Lebanon", "PA")?.label).toBe("Lebanon, PA");
    expect(locate("Cabarrus County", "NC")?.label).toBe("Cabarrus County, NC");
    expect(locate("10451", "NY")?.label).toBe("ZIP 10451");
    expect(locate("Nowhereville", "NY")).toBeNull();
  });

  it("measures miles, tidies names and phones, and keeps one of each place", () => {
    expect(Math.round(milesBetween({ lat: 40.8487, lng: -73.8529 }, { lat: 40.8669, lng: -73.905 }) * 10) / 10).toBe(3);
    expect(tidyName("BRONX VA MEDICAL CENTER")).toBe("Bronx VA Medical Center");
    expect(tidyName("W.G. (BILL) HEFNER SALISBURY VA MEDICAL CENTER")).toBe("W.G. (Bill) Hefner Salisbury VA Medical Center");
    expect(tidyName("WINSTON-SALEM RESCUE MISSION")).toBe("Winston-Salem Rescue Mission");
    expect(tidyPhone("718-518-9007 x7901")).toBe("(718) 518-9007 x7901");
    const two = dedupe([place({ id: "irs:1", phone: undefined, source: "IRS", miles: 2.9 }), place(), place({ id: "x", name: "Jacobi Medical Center", miles: 0.6 })]);
    expect(two.map((p) => p.name)).toEqual(["Jacobi Medical Center", "Bronx VA Medical Center"]);
    expect(two[1].source).toBe("CMS");
  });

  it("adds a place as a partner once, with who to ask for", () => {
    const s = { ...seed(), agencies: [] };
    const r = addFoundPartner(s, place({ contact: { name: "Nik Berisha", title: "CEO" } }), NOW);
    const a = r.state.agencies.find((x) => x.id === r.agencyId)!;
    expect(a).toMatchObject({ name: "Bronx VA Medical Center", kind: "government", contactRole: "HUD-VASH social worker", call: "not_called", phone: "(718) 584-9000", address: "130 West Kingsbridge Road, Bronx, NY 10468" });
    expect(a.found).toMatchObject({ source: "CMS" });
    expect(a.notes).toMatch(/Nik Berisha, CEO/);
    expect(partnerFor(r.state, { name: "BRONX VA MEDICAL CENTER, INC." })?.id).toBe(a.id);
    expect(addFoundPartner(r.state, place(), NOW).state).toBe(r.state);
  });

  it("saves a person from a contact lookup on the partner, once, and fills in an email found later", () => {
    const s = { ...seed(), agencies: [] };
    expect(LOOKUP_TITLES.hospital[0]).toBe("Discharge planner");
    // Every title is sent: none past the server's limit, none twice.
    for (const list of Object.values(LOOKUP_TITLES)) {
      expect(list.length).toBeLessThanOrEqual(TITLES_MAX);
      expect(new Set(list.map((t) => t.toLowerCase())).size).toBe(list.length);
    }
    expect(lookupPlace(place())).toMatchObject({ name: "Bronx VA Medical Center", askFor: "HUD-VASH social worker", city: "Bronx" });
    const sam = { id: "p1", name: "Sam Ruiz", title: "Social Worker", provider: "apollo" as const, canReveal: true };
    const r = saveFoundContact(s, place(), sam, NOW);
    const a = () => r2.state.agencies.find((x) => x.id === r.agencyId)!;
    let r2 = r;
    expect(a().contacts).toEqual([{ name: "Sam Ruiz", title: "Social Worker", email: undefined, phone: undefined, linkedin: undefined, source: "Apollo", foundOn: "2026-11-29" }]);
    expect(saveFoundContact(r.state, place(), sam, NOW).state).toBe(r.state);
    r2 = saveFoundContact(r.state, place(), { ...sam, email: "sruiz@va.gov" }, NOW);
    expect(a().contacts).toHaveLength(1);
    expect(a().contacts![0].email).toBe("sruiz@va.gov");
    expect(r2.state.activities[0].text).toMatch(/Sam Ruiz, Social Worker, saved as a contact at Bronx VA Medical Center/);
  });

  it("plans a visit day in driving order, on the calendar", () => {
    const start = { lat: 40.8487, lng: -73.8529 };
    const far = place({ id: "a", name: "Far", lat: 40.9, lng: -73.9 });
    const near = place({ id: "b", name: "Near", lat: 40.85, lng: -73.85 });
    const order = visitOrder(start, [far, near]);
    expect(order.map((p) => p.name)).toEqual(["Near", "Far"]);
    expect(directionsUrl(order)).toContain("waypoints=");
    const s = planVisits({ ...seed(), agencies: [], tasks: [] }, order, "2026-12-01", NOW);
    expect(s.agencies.map((a) => a.name)).toEqual(["Near", "Far"]);
    expect(s.tasks.map((t) => [t.due, t.cal, t.title.slice(0, 22)])).toEqual([["2026-12-01", "care", "Visit 1 of 2: drop in "], ["2026-12-01", "care", "Visit 2 of 2: drop in "]]);
    expect(nextVisitDay("2026-11-27")).toBe("2026-11-30");
  });
});
