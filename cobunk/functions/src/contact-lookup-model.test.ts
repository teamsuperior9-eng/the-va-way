import { describe, expect, it } from "vitest";
import {
  apolloMatchUrl, apolloOrgUrl, apolloPeopleUrl, clayRow, clayUrlProblem, domainOf, keyProblem, lookupError, rank, readApolloMatch, readApolloOrg, readApolloPeople,
  readHunter, readHunterAccount, readLookup, hunterSearchUrl, titleScore, type LookupContact,
} from "./contact-lookup-model";

const place = { name: "Bronx VA Medical Center", website: "https://www.va.gov/bronx-health-care/", city: "Bronx", state: "NY" };

describe("connecting a lookup service", () => {
  it("checks the key's shape before asking the service", () => {
    expect(keyProblem("hunter", "a".repeat(40))).toBeNull();
    expect(keyProblem("hunter", "short")).toMatch(/40 letters/);
    expect(keyProblem("apollo", "AbC_123-xyzXYZ0987")).toBeNull();
    expect(keyProblem("apollo", "no spaces allowed here")).toMatch(/Apollo API key/);
    expect(keyProblem("clay", "https://api.clay.com/v3/sources/webhook/pull-in-data-from-a-webhook-abc")).toBeNull();
  });

  it("only sends Clay rows to clay.com over https", () => {
    expect(clayUrlProblem("http://api.clay.com/v3/sources/webhook/x")).toMatch(/clay\.com/);
    expect(clayUrlProblem("https://clay.com.evil.example/hook")).toMatch(/clay\.com/);
    expect(clayUrlProblem("not a url")).toMatch(/clay\.com/);
  });
});

describe("what's looked up", () => {
  it("takes the domain from the website, but not from shared hosts", () => {
    expect(domainOf("https://www.va.gov/bronx-health-care/")).toBe("va.gov");
    expect(domainOf("bowery.org")).toBe("bowery.org");
    expect(domainOf("https://www.facebook.com/someplace")).toBeUndefined();
    expect(domainOf("https://someplace.wixsite.com/home")).toBeUndefined();
    expect(domainOf(undefined)).toBeUndefined();
  });

  it("cleans the place and keeps at most 20 titles", () => {
    const r = readLookup({ place: { name: " Jacobi ", website: "jacobi.org", state: "ny" }, titles: ["Discharge planner", "Discharge planner", ...Array.from({ length: 25 }, (_, i) => `t${i}`)] });
    expect(r).toMatchObject({ place: { name: "Jacobi", website: "https://jacobi.org", state: "NY" } });
    expect("titles" in r && r.titles).toEqual(["Discharge planner", ...Array.from({ length: 19 }, (_, i) => `t${i}`)]);
    expect(readLookup({ place: {} })).toEqual({ problem: "Which place?" });
  });

  it("puts the person with the title we ask for first", () => {
    const wanted = ["Discharge planner", "Social worker"];
    expect(titleScore("Senior Discharge Planner", wanted)).toBeGreaterThan(titleScore("Social Worker II", wanted));
    expect(titleScore("Program Director", wanted)).toBe(1);
    expect(titleScore("Nurse", wanted)).toBe(0);
    const c = (id: string, title: string, email?: string): LookupContact => ({ id, name: id, title, email, provider: "hunter" });
    expect(rank([c("Nurse", "Nurse"), c("Dir", "Director of Nursing"), c("Plan", "Discharge Planner"), c("Plan", "dup")], wanted).map((x) => x.id)).toEqual(["Plan", "Dir", "Nurse"]);
  });
});

describe("Hunter", () => {
  it("searches the domain, or the name when there's no website", () => {
    expect(new URL(hunterSearchUrl(place)).searchParams.get("domain")).toBe("va.gov");
    const u = new URL(hunterSearchUrl({ name: "Bowery Mission" }));
    expect(u.searchParams.get("company")).toBe("Bowery Mission");
    expect(u.searchParams.get("api_key")).toBeNull();
  });

  it("reads the people and their emails", () => {
    const r = readHunter({
      data: {
        domain: "va.gov",
        emails: [
          { value: "Jane.Doe@va.gov", first_name: "Jane", last_name: "Doe", position: "HUD-VASH Social Worker", confidence: 94, linkedin: "linkedin.com/in/janedoe", phone_number: null, verification: { status: "valid" } },
          { value: "info@va.gov", first_name: null, last_name: null },
        ],
      },
    });
    expect(r.domain).toBe("va.gov");
    expect(r.contacts).toEqual([{ id: "jane.doe@va.gov", name: "Jane Doe", title: "HUD-VASH Social Worker", email: "Jane.Doe@va.gov", provider: "hunter", emailStatus: "valid", phone: undefined, linkedin: "https://linkedin.com/in/janedoe", confidence: 94 }]);
  });

  it("reads what's left on the plan", () => {
    expect(readHunterAccount({ data: { plan_name: "Starter", requests: { searches: { used: 10, available: 500 } } } })).toEqual({ plan: "Starter", left: 490 });
    expect(readHunterAccount({ data: { requests: { credits: { remaining: 42 } } } })).toEqual({ plan: undefined, left: 42 });
  });
});

describe("Apollo", () => {
  it("searches by domain and titles, or finds the place by name first", () => {
    const u = new URL(apolloPeopleUrl({ domain: "va.gov" }, ["Social worker", "Case manager"]));
    expect(u.pathname).toBe("/api/v1/mixed_people/api_search");
    expect(u.searchParams.getAll("q_organization_domains_list[]")).toEqual(["va.gov"]);
    expect(u.searchParams.getAll("person_titles[]")).toEqual(["Social worker", "Case manager"]);
    expect(new URL(apolloPeopleUrl({ orgId: "abc" }, [])).searchParams.getAll("organization_ids[]")).toEqual(["abc"]);
    const o = new URL(apolloOrgUrl({ name: "Bowery Mission", city: "New York", state: "NY" }));
    expect(o.searchParams.get("q_organization_name")).toBe("Bowery Mission");
    expect(o.searchParams.getAll("organization_locations[]")).toEqual(["New York, NY"]);
    expect(new URL(apolloMatchUrl("p1")).searchParams.get("reveal_personal_emails")).toBe("false");
  });

  it("reads the place, the people, and one person's email", () => {
    expect(readApolloOrg({ organizations: [{ id: "o1", name: "Bowery Mission", primary_domain: "bowery.org" }] })).toEqual({ id: "o1", domain: "bowery.org", name: "Bowery Mission" });
    expect(readApolloOrg({ organizations: [] })).toEqual({ id: undefined, domain: undefined, name: undefined });
    expect(readApolloPeople({ people: [{ id: "p1", first_name: "Sam", last_name_obfuscated: "Ri***z", title: "Case Manager", has_email: true }, { id: "p2" }] })).toEqual([
      { id: "p1", name: "Sam Ri***z", title: "Case Manager", linkedin: undefined, canReveal: true, provider: "apollo" },
    ]);
    expect(readApolloMatch({ person: { id: "p1", first_name: "Sam", last_name: "Ruiz", title: "Case Manager", email: "sruiz@bowery.org", email_status: "verified", linkedin_url: "http://www.linkedin.com/in/sruiz", contact: { phone_numbers: [{ sanitized_number: "+12125550100" }] } } })).toEqual({
      id: "p1", name: "Sam Ruiz", title: "Case Manager", email: "sruiz@bowery.org", emailStatus: "verified", phone: "+12125550100", linkedin: "http://www.linkedin.com/in/sruiz", provider: "apollo", canReveal: false,
    });
    expect(readApolloMatch({ person: { id: "p1", name: "Sam Ruiz", email: "email_not_unlocked@domain.com" } })?.email).toBeUndefined();
  });
});

describe("Clay and errors", () => {
  it("sends Clay the place's public details only", () => {
    const row = clayRow({ ...place, askFor: "HUD-VASH social worker" }, ["Social worker"], "2026-11-29");
    expect(row).toMatchObject({ name: "Bronx VA Medical Center", domain: "va.gov", ask_for: "HUD-VASH social worker", titles: "Social worker", sent_on: "2026-11-29" });
    expect(Object.keys(row)).not.toContain("orgId");
  });

  it("says what went wrong in plain words", () => {
    expect(lookupError("hunter", 401)).toMatch(/connect it again/);
    expect(lookupError("hunter", 429)).toMatch(/out of credits/);
    expect(lookupError("apollo", 403, { error: "api/v1/mixed_people/api_search is not accessible with this api_key" })).toMatch(/turn on People Search/);
    expect(lookupError("clay", 404)).toMatch(/webhook/);
    expect(lookupError("hunter", 400, { errors: [{ details: "You must provide a domain" }] })).toBe("Hunter: You must provide a domain");
  });
});
