import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import type { AppState } from "./types";
import { campaignFields, campaignSteps, moveCampaignsToPlans, planIdFor } from "./campaign-plans";
import { fill, factsFor, startByHand, tickWorkflows } from "./workflows";
import { publishWorkflow, addWorkflow } from "./ops-automations";

const NOW = "2026-11-26T15:00:00.000Z";
const base = (): AppState => ({ ...seed(), workflows: [], workflowRuns: [], toSend: [] });

describe("campaign merge fields", () => {
  it("become the plans' own fields", () => {
    expect(campaignFields("Hi {first name}, I'm {my name} with {company}. {open beds} beds near {street}."))
      .toBe("Hi {first_name}, I'm {sender_name} with {company}. {open_beds} beds near {address}.");
  });
});

describe("a campaign as a plan", () => {
  it("puts a wait between each day and keeps the message kind", () => {
    const c = base().campaigns.find((x) => x.id === "camp-landlord")!;
    const { steps, at } = campaignSteps(c, true);
    expect(steps.map((x) => x.type)).toEqual(["draft_email", "wait", "draft_email", "wait", "task", "wait", "draft_email"]);
    expect(steps.filter((x) => x.type === "wait").map((x) => x.config.amount)).toEqual([2, 3, 3]);
    expect(steps.find((x) => x.type === "wait")?.config.weekdaysOnly).toBe(true);
    expect(at).toHaveLength(4);
    expect(at[0].wait).toBeUndefined();
    expect(at[1].wait).toBeDefined();
  });

  it("sends by itself when the campaign did", () => {
    const c = { ...base().campaigns.find((x) => x.id === "camp-docs")!, autoSend: true };
    expect(campaignSteps(c, false).steps.map((x) => x.type)).toEqual(["send_email", "wait", "send_text"]);
  });
});

describe("moving campaigns to Plans", () => {
  it("makes a plan for each, keeps everyone's place, and pauses the campaign", () => {
    const s = base();
    const { state, moved, contacts } = moveCampaignsToPlans(s, NOW);
    expect(moved).toBe(4);
    // Active enrollments only: Omar, Steve, Shah, Ortiz, Sam. Paul and Alvarez replied, Tanya is done.
    expect(contacts).toBe(5);
    const landlord = state.workflows.find((w) => w.id === planIdFor({ id: "camp-landlord" }))!;
    expect(landlord.status).toBe("live");
    expect(landlord.published?.trigger.kind).toBe("added_by_hand");
    const draft = state.workflows.find((w) => w.id === planIdFor({ id: "camp-beds" }))!;
    expect(draft.status).toBe("draft");
    expect(draft.published).toBeUndefined();
    expect(state.campaigns.find((c) => c.id === "camp-landlord")).toMatchObject({ status: "paused", movedTo: landlord.id });
    expect(state.campaigns.find((c) => c.id === "camp-beds")).toMatchObject({ status: "draft", movedTo: draft.id });

    // Omar is on step 2 (day 2), due Nov 27: waiting on the wait before it.
    const omar = state.workflowRuns.find((r) => r.workflowId === landlord.id && r.subject.personId === "p-omar")!;
    expect(omar).toMatchObject({ status: "waiting", stepId: `${landlord.id}-2w`, nextAt: "2026-11-27T14:00:00.000Z" });
    // Steve's first email was due today: it goes now.
    const steve = state.workflowRuns.find((r) => r.workflowId === landlord.id && r.subject.personId === "p-steve")!;
    expect(steve).toMatchObject({ status: "active", stepId: `${landlord.id}-1m` });
  });

  it("changes nothing the second time", () => {
    const once = moveCampaignsToPlans(base(), NOW).state;
    const twice = moveCampaignsToPlans(once, NOW);
    expect(twice.moved).toBe(0);
    expect(twice.state).toBe(once);
  });

  it("drafts the due email with the footer and the plan's fields filled in", () => {
    const moved = moveCampaignsToPlans(base(), NOW).state;
    const s: AppState = {
      ...moved,
      people: moved.people.map((p) => (p.id === "p-steve" ? { ...p, email: "steve@example.com" } : p)),
      settings: { ...moved.settings, outreach: { ...moved.settings.outreach, mailingAddress: "PO Box 12, Westgate" } },
    };
    const next = tickWorkflows(s, NOW, () => null);
    const t = next.toSend.find((x) => x.personId === "p-steve" && x.workflowId === planIdFor({ id: "camp-landlord" }))!;
    expect(t).toBeDefined();
    expect(t.body).toContain("Thanks for talking with me today, Steve.");
    expect(t.body).toContain("PO Box 12, Westgate");
    expect(t.body).toContain("Reply \"stop\"");
    expect(t.body).not.toMatch(/\{[a-z_ ]+\}/);
  });
});

describe("adding contacts by hand", () => {
  it("starts each contact once, and never someone who unsubscribed", () => {
    let s = base();
    const a = addWorkflow(s, "list-once", NOW);
    s = publishWorkflow(a.state, a.id, "Alex", NOW).state;
    const people = s.people.filter((p) => p.roles.includes("caseworker")).map((p) => p.id);
    s = { ...s, people: s.people.map((p) => (p.id === people[0] ? { ...p, unsubscribed: true } : p)) };
    const first = startByHand(s, a.id, people, NOW);
    expect(first.added).toBe(people.length - 1);
    expect(first.skipped).toBe(1);
    const again = startByHand(first.state, a.id, people, NOW);
    expect(again.added).toBe(0);
  });

  it("fills {open_beds}", () => {
    const s = base();
    const f = factsFor(s, { personId: s.people[0].id });
    expect(fill("We have {open_beds} open beds.", s, f)).toMatch(/We have \d+ open beds\./);
  });
});
