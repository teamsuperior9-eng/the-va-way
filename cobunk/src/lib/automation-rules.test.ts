import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import type { AppState } from "./types";
import type { Workflow } from "./workflow-types";
import { startFollowUps } from "./follow-ups";
import { logMessage } from "./ops-run";
import { TEMPLATES, checkWorkflow, fill, factsFor, fromTemplate, liveOverlap, sentByOther, tickWorkflows } from "./workflows";
import { exitRun, pauseRun, publishWorkflow, restartRun, resumeRun, sendProblem, setWorkflowStatus, skipRunStep } from "./ops-automations";
import { CONTACT_RULES, MANUAL_PAUSE_DAYS, cantReach, manualContact, pauseFor, queueHold, statusStop } from "./automation-rules";
import { placeholderProblem, placeholdersIn } from "./placeholders";
import { blockedFor, dueSends, enrollmentEnded, settleEnrollments } from "./grow";

const SENT = "2026-12-01T15:00:00.000Z"; // a Tuesday
const open = () => null;
const later = (iso: string, days: number) => new Date(new Date(iso).getTime() + days * 86_400_000).toISOString();

function withFollowUp(): AppState {
  const base = { ...seed(), workflows: [], workflowRuns: [], toSend: [] };
  const w = fromTemplate(TEMPLATES.find((t) => t.key === "owner-follow-up")!, "wf-t", base.org.id, "2026-11-30T00:00:00.000Z");
  const out = publishWorkflow({ ...base, workflows: [w] }, "wf-t", "Alex", "2026-11-30T00:00:00.000Z");
  expect(out.problems).toEqual([]);
  return out.state;
}

/** Mike S. gets a first message at SENT, and the follow-up starts. */
const started = () => tickWorkflows(startFollowUps({ ...withFollowUp(), people: withFollowUp().people.map((p) => (p.id === "p-mike" ? { ...p, textOk: true } : p)) }, { leadId: "l-aspen", via: "listing-message", at: SENT }, SENT), SENT, open);

describe("placeholders", () => {
  it("finds {fields}, {{tokens}} and [Brackets], but not links or checkboxes", () => {
    expect(placeholdersIn("Hi {first_name}, {{address}} on [date]. [AI] [link](https://x.y) [x]")).toEqual(["{first_name}", "{address}", "[date]"]);
    expect(placeholderProblem("Hi {first_name} on [date]")).toBe("Fill in {first_name} and [date] first.");
    expect(placeholderProblem("Sign here: {signing_link}", ["signing_link"])).toBeNull();
  });
  it("never fills a {{token}} with nothing", () => {
    const s = withFollowUp();
    expect(fill("Rent is {{amount}}.", s, factsFor(s, {}))).toBe("Rent is {{amount}}.");
    expect(fill("Hi {{first_name}}", s, factsFor(s, { personId: "p-mike" }))).toBe("Hi Mike");
  });
  it("Publish refuses a field CoBunk can't fill, and an empty company detail it uses", () => {
    const w = fromTemplate(TEMPLATES.find((t) => t.key === "owner-follow-up")!, "wf-x", "o", SENT);
    const bad: Workflow = { ...w, steps: [...w.steps, { id: "wf-x-s99", type: "draft_email", config: { subject: "Hi", body: "Hi {first_name}. {favorite_color} Call {phone}." } }] };
    const r = checkWorkflow(bad, undefined, {});
    expect(r.problems.some((p) => p.includes("{favorite_color}"))).toBe(true);
    // An empty company detail is a warning: the message waits in To send until it's filled in.
    expect(r.warnings.some((p) => p.includes("your phone number"))).toBe(true);
    expect(checkWorkflow(bad, undefined, { phone: "(555) 010-0000" }).warnings.some((p) => p.includes("your phone number"))).toBe(false);
  });
  it("To send won't send a message with something left to fill in", () => {
    const s = started();
    const t = { id: "x", orgId: s.org.id, personId: "p-mike", channel: "email" as const, body: "Hi [First Name]", status: "waiting" as const, createdAt: SENT };
    expect(sendProblem({ ...s, people: s.people.map((p) => (p.id === "p-mike" ? { ...p, email: "m@x.test" } : p)) }, t)).toBe("Fill in [First Name] first.");
  });
});

describe("your own calls and messages pause automations", () => {
  it("a call pauses the run, and it picks up where it was 2 days later", () => {
    const s = started();
    const r0 = s.workflowRuns[0];
    expect(r0.status).toBe("waiting");
    const call = logMessage(s, { personId: "p-mike", channel: "call", dir: "out", at: later(SENT, 0.5), body: "Talked about the house", via: "logged" });
    expect(manualContact(call, "p-mike", SENT)?.channel).toBe("call");
    const paused = tickWorkflows(call, later(SENT, 0.5), open);
    const r1 = paused.workflowRuns[0];
    expect(r1).toMatchObject({ status: "paused", pausedBy: "rule", resume: { status: "waiting" } });
    expect(r1.why).toMatch(/You called them on/);
    // Still paused a day later; picks up after the 2 days.
    expect(tickWorkflows(paused, later(SENT, 1.5), open).workflowRuns[0].status).toBe("paused");
    const back = tickWorkflows(paused, later(SENT, 0.5 + MANUAL_PAUSE_DAYS + 0.01), open).workflowRuns[0];
    expect(back.status).not.toBe("paused");
    expect(back.log.some((e) => e.text.startsWith("Picked up again"))).toBe(true);
  });
  it("a message sent from To send doesn't pause anything", () => {
    const s = started();
    const m = logMessage(s, { personId: "p-mike", channel: "text", dir: "out", at: later(SENT, 0.5), body: "From a workflow", via: "copied", toSendId: "a~b" });
    expect(pauseFor(m, m.workflowRuns[0], "p-mike", later(SENT, 0.5))).toBeUndefined();
  });
  it("a closed lead ends the run", () => {
    const s = started();
    const closed = { ...s, leads: s.leads.map((l) => (l.id === "l-aspen" ? { ...l, status: "not_interested" as const } : l)) };
    expect(statusStop(closed, closed.workflowRuns[0])).toBe("The lead moved to Not interested.");
    expect(tickWorkflows(closed, later(SENT, 0.1), open).workflowRuns[0]).toMatchObject({ status: "exited", why: "The lead moved to Not interested." });
  });
});

describe("run controls", () => {
  it("pause until a date, then pick up again by hand", () => {
    const s = started();
    const id = s.workflowRuns[0].id;
    const p = pauseRun(s, id, { reason: "On vacation", by: "Alex" }, SENT);
    expect(p.workflowRuns[0]).toMatchObject({ status: "paused", pausedBy: "person", why: "Paused by Alex: On vacation" });
    expect(p.workflowRuns[0].log.at(-1)).toMatchObject({ by: "Alex" });
    // A person's pause with no date never picks up by itself.
    expect(tickWorkflows(p, later(SENT, 30), open).workflowRuns[0].status).toBe("paused");
    expect(resumeRun(p, id, "Alex", SENT).workflowRuns[0].status).toBe("waiting");
  });
  it("skip a step moves to the next one; take out skips what hadn't gone", () => {
    const s = started();
    const id = s.workflowRuns[0].id;
    const skipped = skipRunStep(s, id, "Alex", SENT).workflowRuns[0];
    expect(skipped.stepId).not.toBe(s.workflowRuns[0].stepId);
    expect(skipped.log.at(-1)?.text).toMatch(/skipped by Alex/);
    const drafted = { ...s, toSend: [{ id: `${id}~s9`, orgId: s.org.id, runId: id, personId: "p-mike", channel: "text" as const, body: "Hi", status: "waiting" as const, createdAt: SENT }] };
    const out = exitRun(drafted, id, SENT, { reason: "Talked on the phone", by: "Alex" });
    expect(out.workflowRuns[0]).toMatchObject({ status: "exited", why: "Taken out by Alex: Talked on the phone" });
    expect(out.toSend[0].status).toBe("skipped");
  });
  it("start over keeps a queued message, so it goes once", () => {
    const s = started();
    const id = s.workflowRuns[0].id;
    const q = { ...s, toSend: [{ id: `${id}~s3`, orgId: s.org.id, runId: id, personId: "p-mike", channel: "email" as const, body: "Hi", status: "queued" as const, createdAt: SENT }] };
    const out = restartRun(q, id, "Alex", later(SENT, 1));
    expect(out.workflowRuns[0]).toMatchObject({ status: "active", stepId: q.workflows[0].published!.steps[0].id });
    expect(out.toSend).toHaveLength(1);
  });
  it("a queued message waits while its run is paused", () => {
    const s = started();
    const id = s.workflowRuns[0].id;
    const t = { runId: id, workflowId: "wf-t" };
    expect(queueHold(s, t)).toBeNull();
    expect(queueHold(pauseRun(s, id, { by: "Alex" }, SENT), t)).toMatch(/Paused by Alex/);
    expect(queueHold(setWorkflowStatus(s, "wf-t", "paused", SENT), t)).toMatch(/is paused/);
  });
  it("archiving a workflow takes everyone out", () => {
    const s = started();
    expect(setWorkflowStatus(s, "wf-t", "archived", SENT).workflowRuns[0].status).toBe("exited");
  });
});

describe("no doubles", () => {
  it("the same template from another workflow within 14 days is skipped", () => {
    const s = started();
    const t = { id: "other~s1", orgId: s.org.id, runId: "other", workflowId: "wf-o", personId: "p-mike", channel: "text" as const, body: "Hi", template: "owner-check-in", status: "sent" as const, createdAt: SENT, doneAt: SENT };
    const x = { ...s, toSend: [t] };
    expect(sentByOther(x, "p-mike", "text", later(SENT, 3), "mine", { template: "owner-check-in" })).toBeTruthy();
    expect(sentByOther(x, "p-mike", "text", later(SENT, 15), "mine", { template: "owner-check-in" })).toBeUndefined();
  });
  it("warns when another live workflow starts the same way", () => {
    const s = withFollowUp();
    const two: AppState = { ...s, workflows: [...s.workflows, { ...s.workflows[0], id: "wf-2", name: "Second" }] };
    expect(liveOverlap(two, { id: "wf-t", trigger: s.workflows[0].trigger })).toMatch(/Second/);
  });
});

describe("opt-outs everywhere", () => {
  it("STOP blocks texts in workflows, campaigns and To send alike", () => {
    const p = { ...seed().people[0], textOk: true, phone: "1", textOptOut: true };
    expect(cantReach(p, "text")).toBe("They texted STOP.");
    expect(blockedFor(p, "text")).toBe("Texted STOP");
    expect(blockedFor({ ...p, textOptOut: false, autoMode: "off" }, "email")).toBe("Automations are off for them");
  });
  it("a campaign step with something left to fill waits", () => {
    const s = seed();
    const c = s.campaigns[0];
    if (!c) return;
    const p = s.people.find((x) => x.email && !x.unsubscribed && !x.autoMode)!;
    const x: AppState = { ...s, campaigns: [{ ...c, status: "running", steps: [{ ...c.steps[0], kind: "email", subject: "Hi", body: "See you on [date]" }] }], enrollments: [{ id: "e1", orgId: s.org.id, campaignId: c.id, personId: p.id, status: "active", startedOn: "2026-12-01", step: 0, sent: 0, nextOn: "2026-12-01", createdAt: SENT }] };
    expect(dueSends(x, "2026-12-01")[0]?.blocked).toBe("Fill in [date] first.");
  });
  it("a campaign a reply ended stays ended, even if an older copy saved it as active again", () => {
    const s = seed();
    const c = s.campaigns[0];
    if (!c) return;
    const p = s.people.find((x) => x.email && !x.unsubscribed && !x.textOptOut && !x.autoMode)!;
    const e = { id: "e1", orgId: s.org.id, campaignId: c.id, personId: p.id, status: "active" as const, startedOn: "2026-12-01", step: 0, sent: 0, nextOn: "2026-12-01", createdAt: SENT };
    const base: AppState = { ...s, campaigns: [{ ...c, status: "running", steps: [{ ...c.steps[0], kind: "email", subject: "Hi", body: "Hello" }] }], enrollments: [e] };
    expect(dueSends(base, "2026-12-01")).toHaveLength(1);
    // They replied; a stale save set the enrollment back to active.
    const replied: AppState = { ...base, messages: [...base.messages, { id: "in1", orgId: s.org.id, personId: p.id, channel: "text", dir: "in", at: later(SENT, 0.2), body: "No thanks", read: false, via: "received" }] };
    expect(enrollmentEnded(replied, e)).toBe("replied");
    expect(dueSends(replied, "2026-12-01")).toHaveLength(0);
    expect(settleEnrollments(replied).enrollments[0]).toMatchObject({ status: "replied" });
    expect(settleEnrollments(base)).toBe(base);
  });
  it("the rules list covers opt-outs, replies, your own contact, doubles and status", () => {
    expect(CONTACT_RULES.map((r) => r.does)).toEqual(expect.arrayContaining(["Stops", "Pauses", "Skips", "Holds"]));
  });
});
