// The CoBunk helper's rules for server jobs (extension/arules.js, a classic script that sets
// globalThis.CoBunkJobRules): checking a job before it opens, never running a job twice once it
// may have been pressed, versions for the self-update, and reading Facebook's page text.
import { beforeAll, describe, expect, it } from "vitest";
import { JOB_KINDS, PRESSES } from "./helper-core";

type Job = { id: string; kind: string; payload?: Record<string, unknown>; photos?: { base64: string; type: string }[] };
type Rules = {
  KINDS: string[];
  PRESSES: string[];
  jobProblem: (j: unknown) => string | null;
  startDecision: (marks: Record<string, unknown>, id: string) => "run" | "maybeSent";
  newer: (a: string, b: string) => boolean;
  groupOf: (href: string) => string | null;
  count: (s: string) => number | null;
  readGroupFacts: (t: string) => { privacy: string | null; memberCount: number | null; postsPerDay: number | null };
  readRules: (t: string) => string;
  isThreadPost: (t: string) => boolean;
  readProfile: (html: string) => { id: string; name: string } | null;
  commentIdOf: (href: string) => string | null;
  postLink: (href: string) => string | null;
  buttonIs: (label: string, kind: string) => boolean;
  joinState: (t: string) => string | null;
  startUrl: (j: Job) => string;
  okGoto: (u: string) => boolean;
};
let J: Rules;

beforeAll(async () => {
  // @ts-expect-error a classic script with no types
  await import("../../extension/arules.js");
  J = (globalThis as unknown as { CoBunkJobRules: Rules }).CoBunkJobRules;
});

const group = "https://www.facebook.com/groups/jaxrooms/";

describe("the helper and the server agree", () => {
  it("on the jobs, and on which ones press something", () => {
    expect([...J.KINDS].sort()).toEqual([...JOB_KINDS].sort());
    expect([...J.PRESSES].sort()).toEqual([...PRESSES].sort());
  });
});

describe("a job from the server", () => {
  it("is checked again before anything opens", () => {
    expect(J.jobProblem({ id: "j12345", kind: "post", payload: { url: group, text: "Rooms open" } })).toBeNull();
    expect(J.jobProblem({ id: "j12345", kind: "post", payload: { url: "https://evil.example/groups/x/", text: "Rooms open" } })).toMatch(/group link/);
    expect(J.jobProblem({ id: "j12345", kind: "post", payload: { url: group, text: "" } })).toMatch(/1 to 2000/);
    expect(J.jobProblem({ id: "j12345", kind: "dance", payload: {} })).toMatch(/Load the new one/);
    expect(J.jobProblem({ id: "x", kind: "profile" })).toMatch(/no id/);
    expect(J.jobProblem({ id: "j12345", kind: "reply", payload: { postUrl: "https://example.com/p", text: "Hi" } })).toMatch(/post link/);
    expect(J.jobProblem({ id: "j12345", kind: "post", payload: { url: group, text: "x" }, photos: [{ base64: "AAAA", type: "application/pdf" }] })).toMatch(/Photos/);
  });

  it("is never run again once this computer marked it pressed", () => {
    expect(J.startDecision({}, "j1")).toBe("run");
    expect(J.startDecision({ "pressed:j2": 1 }, "j1")).toBe("run");
    expect(J.startDecision({ "pressed:j1": 1764000000000 }, "j1")).toBe("maybeSent");
  });

  it("starts on the right page, and only ever moves to Facebook pages", () => {
    expect(J.startUrl({ id: "j1", kind: "search", payload: { query: "sober living jax" } })).toBe("https://www.facebook.com/search/groups/?q=sober%20living%20jax");
    expect(J.startUrl({ id: "j1", kind: "check", payload: { url: group } })).toBe(`${group}about/`);
    expect(J.startUrl({ id: "j1", kind: "post", payload: { url: group } })).toBe(group);
    expect(J.okGoto("https://www.facebook.com/groups/1/posts/2/")).toBe(true);
    expect(J.okGoto("https://facebook.evil.example/")).toBe(false);
  });
});

describe("the self-update", () => {
  it("reloads only into a newer version", () => {
    expect(J.newer("2.0.1", "2.0.0")).toBe(true);
    expect(J.newer("2.10.0", "2.9.9")).toBe(true);
    expect(J.newer("2.0.0", "2.0.0")).toBe(false);
    expect(J.newer("1.3.0", "2.0.0")).toBe(false);
  });
});

describe("reading Facebook", () => {
  it("finds the group behind any link, but not Facebook's own group pages", () => {
    expect(J.groupOf("https://www.facebook.com/groups/jaxrooms/posts/123/?ref=x")).toBe(group);
    expect(J.groupOf("https://m.facebook.com/groups/123456789")).toBe("https://www.facebook.com/groups/123456789/");
    expect(J.groupOf("https://www.facebook.com/groups/feed/")).toBeNull();
    expect(J.groupOf("https://www.facebook.com/groups/joins/")).toBeNull();
    expect(J.groupOf("https://www.facebook.com/marketplace/")).toBeNull();
  });

  it("reads a group card's privacy, members and posts a day", () => {
    expect(J.readGroupFacts("Jacksonville Rooms for Rent\nPublic · 12K members · 10+ posts a day")).toEqual({ privacy: "public", memberCount: 12000, postsPerDay: 10 });
    expect(J.readGroupFacts("Private group · 1.2M members · 21 posts a week")).toEqual({ privacy: "private", memberCount: 1200000, postsPerDay: 3 });
    expect(J.readGroupFacts("Some text")).toEqual({ privacy: null, memberCount: null, postsPerDay: null });
    expect(J.count("845")).toBe(845);
  });

  it("reads the admins' rules off the About page", () => {
    const about = "About this group\nGroup rules from the admins\n1 No spam\nOne post a week per member.\n2 Be kind\nMembers\n12K";
    expect(J.readRules(about)).toBe("1 No spam\nOne post a week per member.\n2 Be kind");
    expect(J.readRules("About this group\nNothing here")).toBe("");
  });

  it("knows a weekly thread from an ordinary post", () => {
    expect(J.isThreadPost("WEEKLY HOUSING THREAD: comment your rooms below")).toBe(true);
    expect(J.isThreadPost("Monthly promo post. Vendors, comment below!")).toBe(true);
    expect(J.isThreadPost("Landlords: comment your listings here")).toBe(true);
    expect(J.isThreadPost("Landlords: message me about your rentals")).toBe(false);
    expect(J.isThreadPost("Looking for a room near downtown")).toBe(false);
  });

  it("reads the signed-in profile from Facebook's page data", () => {
    expect(J.readProfile('..."USER_ID":"100012345678","NAME":"Sam Lee",...')).toEqual({ id: "100012345678", name: "Sam Lee" });
    expect(J.readProfile('"USER_ID":"0"')).toBeNull();
    expect(J.readProfile("nothing")).toBeNull();
  });

  it("reads comment ids and post links with no tracking", () => {
    expect(J.commentIdOf("https://www.facebook.com/groups/1/posts/2/?comment_id=998877&ref=x")).toBe("998877");
    expect(J.commentIdOf("https://www.facebook.com/groups/1/posts/2/")).toBeNull();
    expect(J.postLink("https://www.facebook.com/groups/jaxrooms/permalink/1234567/?ref=share")).toBe("https://www.facebook.com/groups/jaxrooms/posts/1234567/");
    expect(J.postLink("https://www.facebook.com/groups/jaxrooms/")).toBeNull();
  });

  it("reads buttons by their whole label, and what Join did", () => {
    expect(J.buttonIs("Join group", "join")).toBe(true);
    expect(J.buttonIs("Join group chat", "join")).toBe(false);
    expect(J.buttonIs("Cancel request", "cancelRequest")).toBe(true);
    expect(J.joinState("Request sent. Cancel request")).toBe("requested");
    expect(J.joinState("Answer questions to join")).toBe("needs_answers");
    expect(J.joinState("Write something")).toBeNull();
  });
});
