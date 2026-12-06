import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import {
  FOLLOW_UP_DAYS, closeFollowUps, dueFollowUps, listingUrlOf, markReplied, nudgeDay, nudgeSent, nudgeVia, pendingFollowUps, postMessaged, saveNudgeDraft, setLeadAnswer,
  staleFollowUps, startFollowUps,
} from "./follow-ups";
import { logMessage } from "./ops-run";
import type { AppState, FbPost, House, Person } from "./types";

// Thursday 26 Nov 2026, local noon.
const SENT = new Date("2026-11-26T12:00:00").toISOString();
const LATER = new Date("2026-11-27T09:00:00").toISOString();
const clean = (): AppState => ({ ...seed(), activities: [], messages: [], tasks: [] });
const nudges = (s: AppState) => s.tasks.filter((t) => t.followUp);
const mike = (s: AppState) => s.people.find((p) => p.id === "p-mike")!;

describe("the timing", () => {
  it("is day 2 and day 5 after the first message", () => {
    expect(FOLLOW_UP_DAYS).toEqual([2, 5]);
    // Mon 23 Nov: Wednesday, and Saturday moved to Monday.
    expect(nudgeDay("2026-11-23", 1)).toBe("2026-11-25");
    expect(nudgeDay("2026-11-23", 2)).toBe("2026-11-30");
  });
  it("moves a weekend to Monday", () => {
    // Thu 26 Nov: day 2 is Saturday, so Monday 30; day 5 is Tuesday 1 Dec.
    expect(nudgeDay("2026-11-26", 1)).toBe("2026-11-30");
    expect(nudgeDay("2026-11-26", 2)).toBe("2026-12-01");
    // Fri 27 Nov: day 2 is Sunday, so Monday 30; day 5 is Wednesday 2 Dec.
    expect(nudgeDay("2026-11-27", 1)).toBe("2026-11-30");
    expect(nudgeDay("2026-11-27", 2)).toBe("2026-12-02");
  });
});

describe("starting follow-ups", () => {
  it("adds two nudges for a lead when a first message goes out", () => {
    const s = startFollowUps(clean(), { leadId: "l-aspen", via: "listing-message" }, SENT);
    const n = nudges(s);
    expect(n).toHaveLength(2);
    expect(n.map((t) => t.due)).toEqual(["2026-11-30", "2026-12-01"]);
    expect(n[0]).toMatchObject({ owner: "VA", fromWorkflow: "Follow-up", personId: "p-mike", houseId: "aspen", done: false, followUp: { leadId: "l-aspen", n: 1, via: "listing-message", sentAt: SENT } });
    expect(n[0].title).toBe(`Nudge ${mike(s).name.split(" ")[0]} (1 of 2): no answer to your listing message yet`);
  });
  it("doesn't add them twice when you reach the same owner another way, or for an answered lead", () => {
    let s = startFollowUps(clean(), { leadId: "l-aspen", via: "text" }, SENT);
    s = startFollowUps(s, { leadId: "l-aspen", via: "email" }, LATER);
    expect(nudges(s)).toHaveLength(2);
    expect(nudges(startFollowUps(clean(), { leadId: "l-juniper", via: "text" }, SENT))).toHaveLength(0);
    expect(nudges(startFollowUps(clean(), { leadId: "l-poplar", via: "text" }, SENT))).toHaveLength(0);
    const out = { ...clean(), people: clean().people.map((p) => (p.id === "p-mike" ? { ...p, unsubscribed: true } : p)) };
    expect(nudges(startFollowUps(out, { leadId: "l-aspen", via: "email" }, SENT))).toHaveLength(0);
  });
  it("adds them for a Facebook post you messaged, even before it's a lead", () => {
    const s0 = clean();
    const post = s0.posts.find((p) => !p.leadId && p.who === "owner")!;
    const s = postMessaged(s0, post.id, SENT);
    expect(s.posts.find((p) => p.id === post.id)!.status).toBe("messaged");
    expect(nudges(s).map((t) => t.followUp!.postId)).toEqual([post.id, post.id]);
    expect(pendingFollowUps(s, { postId: post.id })).toHaveLength(2);
  });
  it("shows what's due today or earlier", () => {
    const s = startFollowUps(clean(), { leadId: "l-aspen", via: "text" }, SENT);
    expect(dueFollowUps(s, LATER)).toHaveLength(0);
    expect(dueFollowUps(s, new Date("2026-11-30T10:00:00").toISOString()).map((t) => t.followUp!.n)).toEqual([1]);
    expect(dueFollowUps(s, new Date("2026-12-01T10:00:00").toISOString())).toHaveLength(2);
  });
});

describe("closing follow-ups", () => {
  const started = () => startFollowUps(clean(), { leadId: "l-aspen", via: "text" }, SENT);
  it("closes when the owner replies (an inbound message after the first one)", () => {
    let s = logMessage(started(), { personId: "p-mike", channel: "text", dir: "in", at: new Date("2026-11-25T12:00:00").toISOString(), body: "Earlier", via: "logged" });
    expect(staleFollowUps(s)).toEqual([]);
    s = logMessage(s, { personId: "p-mike", channel: "text", dir: "in", at: LATER, body: "Maybe, tell me more", via: "received" });
    expect(staleFollowUps(s).map((x) => x.reason)).toEqual(["replied", "replied"]);
    s = closeFollowUps(s, LATER);
    expect(nudges(s).every((t) => t.done && t.followUp!.closed === "replied" && t.followUp!.closedAt === LATER)).toBe(true);
    expect(s.activities[0].text).toBe(`Nudges to ${mike(s).name} closed: they replied.`);
    expect(closeFollowUps(s, LATER)).toBe(s);
  });
  it("closes when the lead moves to Interested, Not interested or In a deal", () => {
    for (const answer of ["interested", "not_interested"] as const) {
      const s = setLeadAnswer(started(), "l-aspen", answer, LATER);
      expect(s.leads.find((l) => l.id === "l-aspen")!.status).toBe(answer);
      expect(nudges(s).every((t) => t.followUp!.closed === "answered")).toBe(true);
    }
    const deal = { ...started(), leads: started().leads.map((l) => (l.id === "l-aspen" ? { ...l, status: "deal" as const } : l)) };
    expect(staleFollowUps(deal).map((x) => x.reason)).toEqual(["answered", "answered"]);
    // Call back is an answer that keeps the nudges.
    expect(pendingFollowUps(setLeadAnswer(started(), "l-aspen", "call_back", LATER), { leadId: "l-aspen" })).toHaveLength(2);
  });
  it("closes when they opt out, or the lead is gone", () => {
    const out = { ...started(), people: started().people.map((p) => (p.id === "p-mike" ? { ...p, textOptOut: true } : p)) };
    expect(staleFollowUps(out).map((x) => x.reason)).toEqual(["opted_out", "opted_out"]);
    const gone = { ...started(), leads: started().leads.filter((l) => l.id !== "l-aspen") };
    expect(staleFollowUps(gone).map((x) => x.reason)).toEqual(["gone", "gone"]);
  });
  it("closes when you say they replied somewhere CoBunk can't see", () => {
    const s = markReplied(started(), { leadId: "l-aspen" }, "on the listing site", LATER);
    expect(pendingFollowUps(s, { leadId: "l-aspen" })).toHaveLength(0);
    expect(s.activities.some((a) => a.text === `${mike(s).name} replied on the listing site.`)).toBe(true);
  });
  it("marks one nudge sent, and keeps the draft on the task", () => {
    let s = started();
    const [one, two] = nudges(s);
    s = saveNudgeDraft(s, one.id, { body: "Hi Mike, checking in." });
    expect(s.tasks.find((t) => t.id === one.id)!.followUp!.draft).toBe("Hi Mike, checking in.");
    s = nudgeSent(s, one.id, LATER);
    expect(s.tasks.find((t) => t.id === one.id)).toMatchObject({ done: true, followUp: { closed: "sent" } });
    expect(pendingFollowUps(s, { leadId: "l-aspen" }).map((t) => t.id)).toEqual([two.id]);
  });
});

describe("helpers", () => {
  it("send a nudge the way the first message went", () => {
    expect(nudgeVia("text")).toBe("text");
    expect(nudgeVia("email")).toBe("email");
    expect(nudgeVia("facebook")).toBe("listing-message");
    expect(nudgeVia("call", { phone: "(555) 010-0100" } as Person)).toBe("text");
    expect(nudgeVia("call", { phone: "(555) 010-0100", textOptOut: true } as Person)).toBe("listing-message");
  });
  it("find the listing's web address, only http(s)", () => {
    expect(listingUrlOf({ listingUrl: "https://www.zillow.com/homedetails/1" } as House)).toBe("https://www.zillow.com/homedetails/1");
    expect(listingUrlOf({ listing: { rentcastId: "x", url: "https://zillow.com/b/2" } } as unknown as House)).toBe("https://zillow.com/b/2");
    expect(listingUrlOf(undefined, { url: "https://facebook.com/marketplace/item/3" } as FbPost)).toBe("https://facebook.com/marketplace/item/3");
    expect(listingUrlOf({ listingUrl: "javascript:alert(1)" } as House)).toBeUndefined();
    expect(listingUrlOf({ listingUrl: "" } as House)).toBeUndefined();
  });
});

describe("owner nudges as a built-in plan", () => {
  const withNudges = (nudges: { off?: boolean; days?: [number, number] }): AppState => {
    const s = clean();
    return { ...s, settings: { ...s.settings, automations: { ...s.settings.automations!, nudges } } };
  };

  it("turned off in Plans, a first message adds no nudges", () => {
    expect(nudges(startFollowUps(withNudges({ off: true }), { leadId: "l-aspen", via: "text" }, SENT))).toHaveLength(0);
  });

  it("uses the days set in Plans, still moving a weekend to Monday", () => {
    const s = startFollowUps(withNudges({ days: [1, 3] }), { leadId: "l-aspen", via: "text" }, SENT);
    // Thursday 26 Nov: +1 is Friday, +3 is Sunday, which moves to Monday.
    expect(nudges(s).map((t) => t.due).sort()).toEqual(["2026-11-27", "2026-11-30"]);
  });

  it("ignores days that don't make sense", () => {
    const s = startFollowUps(withNudges({ days: [5, 2] }), { leadId: "l-aspen", via: "text" }, SENT);
    expect(nudges(s).map((t) => t.due).sort()).toEqual([nudgeDay("2026-11-26", 1), nudgeDay("2026-11-26", 2)].sort());
  });
});
