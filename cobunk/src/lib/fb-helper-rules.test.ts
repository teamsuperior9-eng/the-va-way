// The CoBunk Facebook helper's pure rules (extension/rules.js, a classic script that sets globalThis.CoBunkFbRules).
import { beforeAll, describe, expect, it } from "vitest";

type Rules = {
  detectBlock: (t: string) => string | null;
  isLoginPage: (url: string, text: string) => boolean;
  isPendingApproval: (t: string) => boolean;
  labelIs: (label: string, kind: string) => boolean;
  labelStarts: (label: string, kind: string) => boolean;
  fieldOf: (label: string) => string | null;
  snippetOf: (t: string) => string;
  jobProblem: (job: unknown) => string | null;
  paceProblem: (pace: unknown, now: number) => string | null;
  paceAfter: (pace: unknown, now: number) => { day: string; count: number; lastAt: number };
  DAY_CAP: number;
  MIN_GAP_MS: number;
};
let R: Rules;

beforeAll(async () => {
  // @ts-expect-error a plain script with no types
  await import("../../extension/rules.js");
  R = (globalThis as unknown as { CoBunkFbRules: Rules }).CoBunkFbRules;
});

const job = { id: "fbj-abc123", kind: "group", url: "https://www.facebook.com/groups/riversiderooms/", text: "2 furnished rooms open in Riverside" };

describe("stopping on any Facebook warning", () => {
  it("sees the warnings, a sign-out and an admin hold", () => {
    expect(R.detectBlock("You're Temporarily Blocked\nIt looks like you were misusing this feature")).toMatch(/temporarily blocked/i);
    expect(R.detectBlock("We limit how often you can post, comment or do other things")).toBeTruthy();
    expect(R.detectBlock("Your post goes against our Community Standards")).toBeTruthy();
    expect(R.detectBlock("Please confirm your identity")).toBeTruthy();
    expect(R.detectBlock("You can't sell on Marketplace")).toBeTruthy();
    expect(R.detectBlock("Riverside Rooms for Rent · Public group · 4.2K members")).toBeNull();
    expect(R.isLoginPage("https://www.facebook.com/login/?next=x", "")).toBe(true);
    expect(R.isLoginPage("https://www.facebook.com/groups/x/", "Log in to Facebook")).toBe(true);
    expect(R.isPendingApproval("Your post is pending. An admin will review it")).toBe(true);
    expect(R.isPendingApproval("Posted just now")).toBe(false);
  });
});

describe("reading Facebook's page", () => {
  it("knows the post box and the Marketplace fields by their labels", () => {
    expect(R.labelStarts("Write something...", "composer")).toBe(true);
    expect(R.labelIs("Post", "post")).toBe(true);
    expect(R.labelIs("Post anonymously", "post")).toBe(false);
    expect(R.fieldOf("Price per month")).toBe("price");
    expect(R.fieldOf("Rental description")).toBe("description");
    expect(R.fieldOf("Home for Sale or Rent")).toBe("saleOrRent");
    expect(R.fieldOf("Rental type")).toBe("rentalType");
    expect(R.fieldOf("Number of bathrooms")).toBe("bathrooms");
    expect(R.fieldOf("Date available")).toBe("date");
    expect(R.fieldOf("Cat friendly")).toBeNull();
    expect(R.snippetOf("Hi\n2 furnished private rooms open in Riverside (Birch Ln area)\n$800")).toBe("2 furnished private rooms open in Riverside (Birch Ln area)");
  });
});

describe("the jobs it takes", () => {
  it("takes only a group post or a Marketplace listing, checked", () => {
    expect(R.jobProblem(job)).toBeNull();
    expect(R.jobProblem({ ...job, kind: "marketplace", url: undefined, title: "Room for rent" })).toBeNull();
    expect(R.jobProblem({ ...job, kind: "comment" })).toBe("Unknown job");
    expect(R.jobProblem({ ...job, kind: "message" })).toBe("Unknown job");
    expect(R.jobProblem({ ...job, url: "https://www.facebook.com/messages/t/123" })).toMatch(/group link/);
    expect(R.jobProblem({ ...job, url: "https://evil.example/groups/x/" })).toMatch(/group link/);
    expect(R.jobProblem({ ...job, text: "" })).toMatch(/1 to 2000/);
    expect(R.jobProblem({ ...job, images: [{ type: "text/html", base64: "AA" }] })).toMatch(/images/);
    expect(R.jobProblem({ ...job, id: "../x" })).toMatch(/id/);
  });

  it("keeps its own gap, a daily cap, and stays stopped until Resume", () => {
    const t = Date.UTC(2026, 10, 27, 18);
    expect(R.paceProblem(undefined, t)).toBeNull();
    const p1 = R.paceAfter(undefined, t);
    expect(p1).toMatchObject({ day: "2026-11-27", count: 1, lastAt: t });
    expect(R.paceProblem(p1, t + 60_000)).toMatch(/Wait 2 more minutes/);
    expect(R.paceProblem(p1, t + R.MIN_GAP_MS)).toBeNull();
    expect(R.paceProblem({ ...p1, count: R.DAY_CAP, lastAt: t - 3_600_000 }, t)).toMatch(/today/);
    expect(R.paceProblem({ ...p1, count: R.DAY_CAP }, t + 86_400_000)).toBeNull();
    expect(R.paceAfter({ ...p1, count: 9 }, t + 86_400_000).count).toBe(1);
    expect(R.paceProblem({ halted: "Facebook said: \"You're temporarily blocked\"" }, t)).toMatch(/^Stopped/);
  });
});
