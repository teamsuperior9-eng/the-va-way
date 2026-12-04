// The CoBunk helper's core rules: pairing codes, pacing in the business's time, the fixed job
// order, leases, the publish gate and the stop after a warning.
import { describe, expect, it } from "vitest";
import {
  CODE_ALPHABET, MAX_ATTEMPTS, PAIR_MESSAGES, afterAction, afterReport, codeFrom, groupLink, haltFor, helperDot, isNight, lease, mayDo, mayReport,
  autoDue, nextWatch, paceWait, pairProblem, pickNext, readPayload, readCode, readMenuPost, resumeFrom, showCode, submitDecision, takeable, versionAtLeast, zoned,
  type HelperJobDoc, type HelperState, type JobKind, type NextContext,
} from "./helper-core";

const ZONE = "America/New_York";
// 15:00 UTC = 10:00 in New York (EST, November).
const NOW = new Date("2026-11-30T15:00:00Z");
const at = (min: number) => new Date(NOW.getTime() + min * 60_000);

let n = 0;
const job = (kind: JobKind, more: Partial<HelperJobDoc> = {}): HelperJobDoc => ({
  id: `j${++n}`, kind, status: "queued", payload: {}, createdAt: new Date(NOW.getTime() - 3600_000 + n * 1000).toISOString(), by: "u1", attempts: 0,
  ...(kind === "post" || kind === "reply" || kind === "thread" || kind === "answers" ? { approvedBy: "u1", approvedAt: NOW.toISOString() } : {}),
  ...more,
});
const ctx = (more: Partial<NextContext> = {}): NextContext => ({ now: NOW, zone: ZONE, state: {}, helperId: "h1", version: "2.0.0", postsPerDay: 5, ...more });

describe("pairing codes", () => {
  it("are 8 characters a person can read off a screen", () => {
    const code = codeFrom(new Uint8Array([0, 1, 2, 3, 31, 32, 63, 255]));
    expect(code).toHaveLength(8);
    for (const c of code) expect(CODE_ALPHABET).toContain(c);
    expect(CODE_ALPHABET).not.toMatch(/[01OI]/);
    expect(showCode("ABCDEFGH")).toBe("ABCD-EFGH");
  });

  it("are read however they're typed, and nothing else is", () => {
    expect(readCode(" abcd-efgh ")).toBe("ABCDEFGH");
    expect(readCode("abcd efgh")).toBe("ABCDEFGH");
    expect(readCode("ABCDEFG")).toBeNull();
    expect(readCode("ABCDEFG0")).toBeNull();
    expect(readCode(undefined)).toBeNull();
  });

  it("work once, for 15 minutes, for up to 5 computers", () => {
    const code = { orgId: "o1", createdBy: "u1", createdAt: NOW.toISOString(), expiresAt: at(15).toISOString() };
    expect(pairProblem(code, at(1), 0)).toBeNull();
    expect(pairProblem(code, at(15), 0)).toBe(PAIR_MESSAGES.old);
    expect(pairProblem({ ...code, usedAt: at(1).toISOString() }, at(2), 0)).toBe(PAIR_MESSAGES.used);
    expect(pairProblem(code, at(1), 5)).toBe(PAIR_MESSAGES.full);
    expect(pairProblem(undefined, at(1), 0)).toBe(PAIR_MESSAGES.bad);
  });
});

describe("pacing", () => {
  it("counts the night and the day in the business's time zone", () => {
    expect(zoned(ZONE, NOW)).toEqual({ hour: 10, day: "2026-11-30" });
    expect(isNight(ZONE, NOW)).toBe(false);
    expect(isNight(ZONE, new Date("2026-12-01T03:30:00Z"))).toBe(true); // 22:30 in New York
    expect(isNight(ZONE, new Date("2026-11-30T11:59:00Z"))).toBe(true); // 06:59
    expect(isNight(ZONE, new Date("2026-11-30T12:00:00Z"))).toBe(false); // 07:00
    expect(isNight("America/Los_Angeles", new Date("2026-12-01T03:30:00Z"))).toBe(false); // 19:30 in LA
  });

  it("waits 5 to 10 minutes between actions", () => {
    const low = afterAction({}, "check", ZONE, NOW, 0);
    const high = afterAction({}, "check", ZONE, NOW, 0.9999);
    expect(new Date(low.nextActionAt!).getTime() - NOW.getTime()).toBe(5 * 60_000);
    expect(new Date(high.nextActionAt!).getTime() - NOW.getTime()).toBeLessThanOrEqual(10 * 60_000);
    expect(new Date(high.nextActionAt!).getTime() - NOW.getTime()).toBeGreaterThan(9 * 60_000);
    expect(paceWait(low, at(4))?.why).toBe("gap");
    expect(paceWait(low, at(5))).toBeNull();
  });

  it("does at most 6 an hour", () => {
    let st: HelperState = {};
    for (let i = 0; i < 6; i++) st = afterAction(st, "check", ZONE, at(i * 5), 0);
    expect(st.recent).toHaveLength(6);
    expect(paceWait(st, at(31))).toEqual({ why: "hour", until: at(60).toISOString() });
    expect(paceWait(st, at(60))).toBeNull();
  });

  it("counts each kind per business day, and a run-now action skips the gap", () => {
    const st = afterAction({}, "post", ZONE, NOW, 0);
    expect(st.counts).toEqual({ post: 1 });
    const next = afterAction(st, "post", ZONE, new Date("2026-12-01T15:00:00Z"), 0);
    expect(next.counts).toEqual({ post: 1 });
    const run = afterAction({}, "search", ZONE, NOW, 0, false);
    expect(run.nextActionAt).toBeUndefined();
    expect(run.counts).toEqual({ search: 1 });
  });
});

describe("the job order", () => {
  it("goes leave, replies, posts, reading, joining, checks, searches", () => {
    const jobs = [job("search"), job("check"), job("join"), job("notifs"), job("post"), job("reply"), job("leave")];
    const order: JobKind[] = [];
    let left = jobs;
    while (left.length) {
      const a = pickNext(left, ctx());
      if (!a.job) throw new Error("expected a job");
      order.push(a.job.kind);
      left = left.filter((j) => j !== a.job);
    }
    expect(order).toEqual(["leave", "reply", "post", "notifs", "join", "check", "search"]);
  });

  it("gives nothing at night, between actions, or past a day's limit", () => {
    expect(pickNext([job("check")], ctx({ now: new Date("2026-12-01T04:00:00Z") }))).toMatchObject({ job: null, wait: expect.stringMatching(/Night/) });
    const st = afterAction({}, "check", ZONE, NOW, 0);
    expect(pickNext([job("check")], ctx({ now: at(2), state: st }))).toMatchObject({ job: null, nextDueAt: st.nextActionAt });
    const full: HelperState = { day: "2026-11-30", counts: { post: 5 } };
    expect(pickNext([job("post")], ctx({ state: full }))).toMatchObject({ job: null, wait: expect.stringMatching(/limits/) });
    expect(pickNext([job("post"), job("check")], ctx({ state: full })).job?.kind).toBe("check");
    expect(pickNext([job("post")], ctx({ state: full, postsPerDay: 6 })).job?.kind).toBe("post");
  });

  it("runs a run-now job at once, even at night or past the limit, but never while stopped", () => {
    const night = new Date("2026-12-01T04:00:00Z");
    const st: HelperState = { runNow: { search: { at: NOW.toISOString(), by: "u1" } }, day: "2026-11-30", counts: { search: 10 } };
    expect(pickNext([job("check"), job("search")], ctx({ now: night, state: st }))).toMatchObject({ job: { kind: "search" }, paced: false });
    expect(pickNext([job("check", { unpaced: true })], ctx({ now: night }))).toMatchObject({ job: { kind: "check" }, paced: false });
    expect(pickNext([job("search")], ctx({ state: { ...st, halt: { at: NOW.toISOString(), reason: "Laptop: blocked", by: "warning" } } }))).toEqual({ job: null, halted: "Laptop: blocked" });
  });

  it("rests automatic steps for 24 hours after a warning, but still posts what was approved", () => {
    const st: HelperState = { restUntil: at(60 * 24).toISOString() };
    expect(pickNext([job("notifs", { by: "auto" })], ctx({ state: st }))).toMatchObject({ job: null });
    expect(pickNext([job("notifs", { by: "auto" }), job("post")], ctx({ state: st })).job?.kind).toBe("post");
    expect(pickNext([job("notifs", { by: "auto" })], ctx({ state: st, now: at(60 * 24) })).job?.kind).toBe("notifs");
  });

  it("leaves jobs a computer's helper is too old for", () => {
    expect(versionAtLeast("2.0.0", "2.0.0")).toBe(true);
    expect(versionAtLeast("1.10.0", "1.9.3")).toBe(true);
    expect(versionAtLeast("1.3.0", "2.0.0")).toBe(false);
    expect(pickNext([job("check")], ctx({ version: "1.3.0" }))).toMatchObject({ job: null, wait: expect.stringMatching(/too old/) });
  });
});

describe("leases", () => {
  it("hold a job for one computer for 10 minutes, then it can go again", () => {
    const j = lease(job("check"), "h1", NOW);
    expect(j).toMatchObject({ status: "leased", attempts: 1, lease: { helperId: "h1", until: at(10).toISOString() } });
    expect(takeable(j, at(9))).toBe(false);
    expect(takeable(j, at(10))).toBe(true);
    expect(takeable({ ...j, attempts: MAX_ATTEMPTS }, at(10))).toBe(false);
    expect(mayReport(j, "h1")).toBe(true);
    expect(mayReport(j, "h2")).toBe(false);
  });
});

describe("the publish gate", () => {
  it("says yes once, to the computer holding an approved post", () => {
    const j = lease(job("post"), "h1", NOW);
    const yes = submitDecision(j, "h1", false, at(1));
    expect(yes.ok).toBe(true);
    if (!yes.ok) return;
    expect(yes.job).toMatchObject({ status: "submitted", submitAt: at(1).toISOString(), lease: { until: at(16).toISOString() } });
    expect(submitDecision(yes.job, "h1", false, at(2))).toMatchObject({ ok: false, code: "ALREADY_SUBMITTED" });
    expect(submitDecision(j, "h2", false, at(1))).toMatchObject({ ok: false, code: "NOT_HELD" });
    expect(submitDecision(j, "h1", false, at(11))).toMatchObject({ ok: false, code: "NOT_HELD" });
    expect(submitDecision(j, "h1", true, at(1))).toMatchObject({ ok: false, code: "HALTED" });
    expect(submitDecision(lease(job("post", { approvedAt: undefined }), "h1", NOW), "h1", false, at(1))).toMatchObject({ ok: false, code: "NOT_APPROVED" });
    expect(submitDecision(lease(job("check"), "h1", NOW), "h1", false, at(1))).toMatchObject({ ok: false, code: "NOT_A_PRESS" });
  });

  it("never tries again once it may have been pressed", () => {
    const yes = submitDecision(lease(job("post"), "h1", NOW), "h1", false, at(1));
    if (!yes.ok) throw new Error("expected yes");
    expect(afterReport(yes.job, { outcome: "posted", result: { postUrl: "https://www.facebook.com/groups/1/posts/2/" } }, "h1", at(2)).status).toBe("done");
    expect(afterReport(yes.job, { outcome: "failed", detail: "The page closed" }, "h1", at(2)).status).toBe("uncertain");
    const again = lease(job("post"), "h1", NOW);
    expect(afterReport(again, { outcome: "failed", maybeSent: true }, "h1", at(2)).status).toBe("uncertain");
  });

  it("tries a failure that pressed nothing once more after 30 minutes", () => {
    const j = lease(job("check"), "h1", NOW);
    const r = afterReport(j, { outcome: "failed", detail: "Slow page" }, "h1", at(2));
    expect(r).toMatchObject({ status: "queued", notBefore: at(32).toISOString() });
    expect(takeable(r, at(31))).toBe(false);
    const twice = afterReport(lease(r, "h1", at(32)), { outcome: "failed" }, "h1", at(33));
    expect(twice.status).toBe("failed");
    expect(afterReport(j, { outcome: "stopped" }, "h1", at(2)).status).toBe("canceled");
  });
});

describe("warnings and the stop", () => {
  it("halts the company, and a resume rests automatic steps for 24 hours", () => {
    const st = haltFor({}, "Front desk laptop", "You're temporarily blocked", "h1", NOW);
    expect(st.halt).toMatchObject({ reason: "Front desk laptop: You're temporarily blocked", by: "warning", helperId: "h1" });
    expect(resumeFrom(st, at(60))).toEqual({ restUntil: at(60 + 24 * 60).toISOString() });
    expect(resumeFrom({ halt: { at: NOW.toISOString(), reason: "Stopped in CoBunk", by: "office" } }, at(60))).toEqual({});
  });

  it("lets only owners pair, remove and resume", () => {
    expect(mayDo("owner", "resume")).toBe(true);
    expect(mayDo("va", "resume")).toBe(false);
    expect(mayDo("manager", "pair")).toBe(false);
    expect(mayDo("va", "stop")).toBe(true);
    expect(mayDo("va", "approve")).toBe(true);
    expect(mayDo("bookkeeper", "stop")).toBe(false);
  });
});

describe("the status dot", () => {
  const seen = (min: number) => at(-min).toISOString();
  it("says connected, offline, stopped or no helper", () => {
    expect(helperDot([], false, NOW)).toEqual({ tone: "grey", text: "No helper connected" });
    expect(helperDot([{ status: "removed", lastSeenAt: seen(1) }], false, NOW).text).toBe("No helper connected");
    expect(helperDot([{ status: "active", lastSeenAt: seen(1), running: true }], false, NOW)).toEqual({ tone: "green", text: "Helper connected" });
    expect(helperDot([{ status: "active", lastSeenAt: seen(11), running: true }], false, NOW)).toEqual({ tone: "amber", text: "Helper offline" });
    expect(helperDot([{ status: "active", lastSeenAt: seen(1), running: false }], false, NOW).text).toBe("Helper stopped");
    expect(helperDot([{ status: "active", lastSeenAt: seen(1) }], true, NOW).text).toBe("Helper stopped");
  });
});

describe("the in-page menu", () => {
  it("keeps only Facebook links and trims the post", () => {
    const p = readMenuPost({ postUrl: "https://www.facebook.com/groups/123/posts/456/?ref=x", author: " Dana ", text: "x".repeat(4000), groupUrl: "https://evil.example/groups/1" });
    expect(p).toMatchObject({ postUrl: "https://www.facebook.com/groups/123/posts/456/", author: "Dana", groupUrl: undefined });
    expect(p!.text).toHaveLength(3000);
    expect(readMenuPost({ text: "" })).toBeNull();
    expect(groupLink("https://m.facebook.com/groups/jaxhousing/about")).toBe("https://www.facebook.com/groups/jaxhousing/");
    expect(groupLink("https://www.facebook.com/marketplace/")).toBeNull();
  });
});

describe("what a job carries", () => {
  it("needs a group link for group jobs, words for posts, and only the company's own photos", () => {
    expect(readPayload("check", { url: "https://www.facebook.com/groups/jaxrooms/about" }, "o1")).toEqual({ payload: { url: "https://www.facebook.com/groups/jaxrooms/", groupId: undefined } });
    expect(readPayload("check", { url: "https://example.com" }, "o1")).toMatchObject({ problem: expect.stringMatching(/Which group/) });
    expect(readPayload("post", { url: "https://www.facebook.com/groups/1/", text: "" }, "o1")).toMatchObject({ problem: "Write the post first." });
    expect(readPayload("post", { url: "https://www.facebook.com/groups/1/", text: "Rooms open", photos: ["orgs/o2/files/a.jpg"] }, "o1")).toMatchObject({ problem: expect.stringMatching(/photos/) });
    expect(readPayload("post", { url: "https://www.facebook.com/groups/1/", text: "Rooms open", photos: ["orgs/o1/files/a.jpg"] }, "o1")).toMatchObject({ payload: { text: "Rooms open", photos: ["orgs/o1/files/a.jpg"] } });
    expect(readPayload("post", { url: "https://www.facebook.com/groups/1/", text: "x".repeat(2001) }, "o1")).toMatchObject({ problem: expect.stringMatching(/2000/) });
    expect(readPayload("search", { query: "  sober living jacksonville " }, "o1")).toEqual({ payload: { query: "sober living jacksonville" } });
    expect(readPayload("reply", { postUrl: "https://www.facebook.com/groups/1/posts/2/", text: "Thanks!" }, "o1")).toMatchObject({ payload: { text: "Thanks!" } });
    expect(readPayload("answers", { url: "https://www.facebook.com/groups/1/", answers: ["", ""] }, "o1")).toMatchObject({ problem: "Write the answers first." });
  });
});

describe("the helper's own steps", () => {
  it("checks the profile and reads notifications every 3 hours, unless stopped or resting", () => {
    expect(autoDue({}, {}, [], NOW)).toEqual(["profile", "notifs"]);
    const fresh = { profile: { id: "1", name: "Sam", at: at(-60).toISOString() } };
    expect(autoDue({ autoAt: { notifs: at(-60).toISOString() } }, fresh, [], NOW)).toEqual([]);
    expect(autoDue({ autoAt: { notifs: at(-180).toISOString() } }, fresh, [], NOW)).toEqual(["notifs"]);
    expect(autoDue({}, fresh, [{ kind: "notifs", status: "queued" }], NOW)).toEqual([]);
    expect(autoDue({ restUntil: at(60).toISOString() }, {}, [], NOW)).toEqual([]);
    expect(autoDue({ halt: { at: NOW.toISOString(), reason: "x", by: "office" } }, {}, [], NOW)).toEqual([]);
  });

  it("reads a post's comments every 6 hours for 3 days", () => {
    expect(nextWatch(at(-120).toISOString(), NOW)).toBe(at(360).toISOString());
    expect(nextWatch(at(-3 * 24 * 60).toISOString(), NOW)).toBeNull();
    expect(nextWatch(undefined, NOW)).toBeNull();
  });
});
