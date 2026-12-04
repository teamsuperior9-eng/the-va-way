// The CoBunk helper's LinkedIn rules (extension/lrules.js on top of extension/common.js, classic scripts that set
// globalThis.CoBunkLinkedInRules). Result cards are read from their lines of text (LinkedIn's class names change
// often): the name twice, the connection degree, the headline, the location, and sometimes a "Current:" line.
import { beforeAll, describe, expect, it } from "vitest";
import { liQueries } from "./linkedin-helper";

type Person = { url: string; name: string; firstName: string; title: string; workplace: string; headline: string; location: string };
type Rules = {
  detectBlock: (text: string, title?: string) => string | null;
  isLinkedIn: (url: string) => boolean;
  pageKind: (url: string) => string;
  profileUrl: (href: string) => string | null;
  profileKey: (href: string) => string | null;
  TITLES: string[];
  searchUrl: (q: string) => string;
  queriesFor: (place: string) => { title: string; query: string; url: string }[];
  isSearchUrl: (url: string) => boolean;
  cleanName: (n: string) => string;
  firstName: (n: string) => string;
  splitHeadline: (h: string) => { title: string; workplace: string };
  parseResult: (snap: unknown) => Person | null;
  parseProfile: (snap: unknown) => Person | null;
  matchPlace: (places: { id: string; name: string }[], workplace: string) => { id: string; name: string } | null;
  jobProblem: (job: unknown) => string | null;
  paceProblem: (pace: unknown, now: number, kind: string) => string | null;
  paceAfter: (pace: unknown, now: number, kind: string, n?: number) => Record<string, unknown>;
  leftToday: (pace: unknown, now: number, kind: string) => number;
  CAPS: Record<string, { gapMs: number; day: number }>;
};
let R: Rules;

beforeAll(async () => {
  // @ts-expect-error a plain script with no types
  await import("../../extension/common.js");
  // @ts-expect-error a plain script with no types
  await import("../../extension/lrules.js");
  R = (globalThis as unknown as { CoBunkLinkedInRules: Rules }).CoBunkLinkedInRules;
});

const PROFILE = "https://www.linkedin.com/in/lindsey-brown-msw/";

describe("the book's searches (Chapter 4.4)", () => {
  it("are the four titles in the book's table, typed after the place's name", () => {
    expect(R.TITLES).toEqual(["discharge planner", "homeless housing navigator", "housing navigator", "caseworker"]);
    const q = R.queriesFor("Baptist hospital");
    expect(q.map((x) => x.query)).toEqual(["Baptist hospital discharge planner", "Baptist hospital homeless housing navigator", "Baptist hospital housing navigator", "Baptist hospital caseworker"]);
    expect(q[0].url).toBe("https://www.linkedin.com/search/results/people/?keywords=Baptist%20hospital%20discharge%20planner&origin=GLOBAL_SEARCH_HEADER");
    expect(R.isSearchUrl(q[0].url)).toBe(true);
    // CoBunk's side builds the very same links.
    expect(liQueries({ name: "Baptist hospital" })).toEqual(q);
  });
});

describe("what page this is", () => {
  it("knows a people search, a profile, the sign-in pages and the private ones", () => {
    expect(R.pageKind("https://www.linkedin.com/search/results/people/?keywords=x")).toBe("search");
    expect(R.pageKind(PROFILE)).toBe("profile");
    expect(R.pageKind("https://www.linkedin.com/in/lindsey-brown-msw/details/experience/")).toBe("other");
    for (const u of ["https://www.linkedin.com/login", "https://www.linkedin.com/checkpoint/challenge/abc", "https://www.linkedin.com/authwall?trk=x", "https://www.linkedin.com/uas/login-submit"]) expect(R.pageKind(u)).toBe("signin");
    for (const u of ["https://www.linkedin.com/messaging/thread/1/", "https://www.linkedin.com/mynetwork/invitation-manager/", "https://www.linkedin.com/psettings/"]) expect(R.pageKind(u)).toBe("private");
    expect(R.isLinkedIn("https://www.linkedin.com.evil.example/in/x/")).toBe(false);
  });

  it("keeps a profile's own link, case and all, and knows two links are the same person", () => {
    expect(R.profileUrl("https://www.linkedin.com/in/ACoAABcdEf123?miniProfileUrn=urn%3Ali")).toBe("https://www.linkedin.com/in/ACoAABcdEf123/");
    expect(R.profileUrl("/in/lindsey-brown-msw/overlay/contact-info/")).toBe(PROFILE);
    expect(R.profileUrl("https://example.com/in/x/")).toBeNull();
    expect(R.profileKey("https://www.linkedin.com/in/Lindsey-Brown-MSW?trk=1")).toBe(R.profileKey(PROFILE));
  });
});

describe("reading a person", () => {
  it("reads a search result: the name once, the title and workplace from the headline", () => {
    const p = R.parseResult({
      url: `${PROFILE}?miniProfileUrn=x`, name: "Lindsey Brown, LMSW",
      lines: ["Lindsey Brown, LMSW", "View Lindsey Brown, LMSW’s profile", "Lindsey Brown, LMSW", "• 2nd", "2nd degree connection", "Discharge Planner at Baptist Health | Social Work", "Jacksonville, FL", "Connect", "12 mutual connections"],
    });
    expect(p).toEqual({ url: PROFILE, name: "Lindsey Brown", firstName: "Lindsey", headline: "Discharge Planner at Baptist Health | Social Work", title: "Discharge Planner", workplace: "Baptist Health", location: "Jacksonville, FL" });
  });

  it("takes the Current: line over a headline with no workplace", () => {
    const p = R.parseResult({ url: "https://www.linkedin.com/in/marcus-hill/", lines: ["Marcus Hill", "Marcus Hill", "• 3rd+", "Helping veterans find a home 🏡", "Jacksonville, FL", "Current: Homeless Housing Navigator at Baptist Medical Center Jacksonville", "Message"] });
    expect(p).toMatchObject({ name: "Marcus Hill", title: "Homeless Housing Navigator", workplace: "Baptist Medical Center Jacksonville", headline: "Helping veterans find a home 🏡" });
  });

  it("skips LinkedIn Member and cards with no profile link", () => {
    expect(R.parseResult({ url: "https://www.linkedin.com/in/abc/", lines: ["LinkedIn Member", "Caseworker at Baptist Health"] })).toBeNull();
    expect(R.parseResult({ url: "https://www.linkedin.com/company/baptist-health/", lines: ["Baptist Health"] })).toBeNull();
  });

  it("reads a profile, with LinkedIn's Current company over the headline", () => {
    const p = R.parseProfile({ url: PROFILE, name: "Dr. Lindsey Brown (She/Her)", headline: "Housing Navigator - Salvation Army", company: "Current company: Baptist Health. Click to skip to experience card", location: "Jacksonville, Florida" });
    expect(p).toMatchObject({ name: "Dr. Lindsey Brown", firstName: "Lindsey", title: "Housing Navigator", workplace: "Baptist Health", location: "Jacksonville, Florida" });
  });

  it("splits a headline, and finds the place in CoBunk's list", () => {
    expect(R.splitHeadline("Case Manager @ VA Medical Center, Social Work")).toEqual({ title: "Case Manager", workplace: "VA Medical Center" });
    expect(R.splitHeadline("Licensed Clinical Social Worker")).toEqual({ title: "Licensed Clinical Social Worker", workplace: "" });
    const places = [{ id: "ag1", name: "Baptist Health" }, { id: "ag2", name: "VA Medical Center" }];
    expect(R.matchPlace(places, "Baptist Health Jacksonville")?.id).toBe("ag1");
    expect(R.matchPlace(places, "va medical center")?.id).toBe("ag2");
    expect(R.matchPlace(places, "Mayo Clinic")).toBeNull();
    expect(R.matchPlace(places, "")).toBeNull();
  });
});

describe("staying safe", () => {
  it("never messages anyone on LinkedIn: no message filling, and no message pace", () => {
    const rules = R as unknown as Record<string, unknown>;
    for (const k of ["fillEmail1", "mayPress", "isSendLike", "NOTE_MAX"]) expect(rules[k]).toBeUndefined();
    expect(Object.keys(R.CAPS).sort()).toEqual(["open", "save"]);
  });

  it("stops on LinkedIn's warnings, limits and security checks", () => {
    for (const t of ["Let's do a quick security check", "Your account has been restricted", "We've restricted your account temporarily", "You've reached the weekly invitation limit", "You've reached the commercial use limit on search.", "Please verify your identity"]) {
      expect(R.detectBlock(t)).toBeTruthy();
    }
    expect(R.detectBlock("Discharge Planner at Baptist Health. I help patients with housing after discharge.")).toBeNull();
  });

  it("checks every job before anything opens", () => {
    const url = R.queriesFor("Baptist hospital")[0].url;
    expect(R.jobProblem({ id: "lj-abc123", kind: "li-search", url, agencyId: "ag1", agencyName: "Baptist hospital" })).toBeNull();
    expect(R.jobProblem({ id: "lj-abc123", kind: "li-open", url: PROFILE })).toBeNull();
    expect(R.jobProblem({ id: "lj-abc123", kind: "li-search", url: "https://www.linkedin.com/login" })).toMatch(/people search/);
    expect(R.jobProblem({ id: "lj-abc123", kind: "li-search", url: "https://www.linkedin.com/search/results/people/?keywords=" })).toMatch(/people search/);
    expect(R.jobProblem({ id: "lj-abc123", kind: "li-open", url: "https://www.linkedin.com/messaging/" })).toMatch(/profile/);
    expect(R.jobProblem({ id: "lj-abc123", kind: "li-connect", url: PROFILE })).toBe("Unknown job");
    expect(R.jobProblem({ id: "x", kind: "li-open", url: PROFILE })).toMatch(/id/);
  });

  it("keeps a slow pace with daily caps, and stays stopped until Resume", () => {
    const t = new Date("2026-11-29T15:00:00Z").getTime();
    const p = R.paceAfter(undefined, t, "open");
    expect(R.paceProblem(p, t + 10_000, "open")).toMatch(/Wait 20 more seconds/);
    let full: unknown = undefined;
    for (let i = 0; i < R.CAPS.save.day; i++) full = R.paceAfter(full, t, "save");
    expect(R.paceProblem(full, t + 60_000, "save")).toMatch(/40 on LinkedIn today/);
    expect(R.leftToday(full, t, "save")).toBe(0);
    expect(R.paceProblem({ halted: "LinkedIn asked you to sign in" }, t, "open")).toMatch(/Stopped: LinkedIn asked you to sign in/);
  });
});
