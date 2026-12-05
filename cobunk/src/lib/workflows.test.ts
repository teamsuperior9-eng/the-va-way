import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import type { AppState } from "./types";
import type { Workflow } from "./workflow-types";
import { LISTS } from "./cloud/state";
import { fromSaved } from "./migrate";
import { startFollowUps } from "./follow-ups";
import { logMessage } from "./ops-run";
import {
  OWNER_DAY_CAP, TEMPLATES, checkWorkflow, describeStep, draftFlags, eventsFor, extraFields, fill, factsFor, flatSteps, fromTemplate, insertStep, newEvents,
  newStep, nextStepId, removeStep, runId, testRun, tickWorkflows, waitEnd, workflowsDue,
} from "./workflows";
import { addWorkflow, editToSend, exitRun, markToSendSent, publishWorkflow, saveWorkflowDraft, sendProblem, sendToSendSample, setAutomationsPaused, setWorkflowStatus, skipToSend } from "./ops-automations";

const SENT = "2026-12-01T15:00:00.000Z"; // a Tuesday
const open = () => null;
const DAY = 86_400_000;
const later = (iso: string, days: number) => new Date(new Date(iso).getTime() + days * DAY).toISOString();

/** Sample company with no sample workflows, and one follow-up workflow live from just before SENT. */
function withFollowUp(over: (w: Workflow) => Workflow = (w) => w): AppState {
  const base = { ...seed(), workflows: [], workflowRuns: [], toSend: [] };
  const w = fromTemplate(TEMPLATES.find((t) => t.key === "owner-follow-up")!, "wf-t", base.org.id, "2026-11-30T00:00:00.000Z");
  const published = publishWorkflow({ ...base, workflows: [over(w)] }, "wf-t", "Alex", "2026-11-30T00:00:00.000Z");
  expect(published.problems).toEqual([]);
  return published.state;
}

/** Mike S. (14 Aspen Dr) gets a first message at SENT. */
const messaged = (s: AppState, textOk = true) => {
  const t = { ...s, people: s.people.map((p) => (p.id === "p-mike" ? { ...p, textOk } : p)) };
  return startFollowUps(t, { leadId: "l-aspen", via: "listing-message", at: SENT }, SENT);
};

/** Ticks every few hours from `from` for `days`. */
function run(s: AppState, from: string, days: number, quiet = open) {
  let state = s;
  for (let h = 0; h <= days * 24; h += 3) state = tickWorkflows(state, new Date(new Date(from).getTime() + h * 3_600_000).toISOString(), quiet);
  return state;
}

describe("saving and sample data", () => {
  it("saves workflows, their runs and To send like every other list", () => {
    expect(LISTS).toEqual(expect.arrayContaining(["workflows", "workflowRuns", "toSend"]));
    const s = seed();
    expect(s.workflows.filter((w) => w.status === "live").map((w) => w.name)).toEqual(["Owner follow-up after the first message", "Not now: check back in 60 days", "Rent reminder", "Landlord rent reminder"]);
    expect(s.workflows.filter((w) => w.status === "draft")).toHaveLength(2);
    expect(s.toSend.filter((t) => t.status === "waiting")).toHaveLength(1);
  });

  it("gives data saved before Automations the sample workflows", () => {
    const { workflows, workflowRuns, toSend, ...old } = seed();
    void workflows; void workflowRuns; void toSend;
    const s = fromSaved(old)!;
    expect(s.workflows.length).toBeGreaterThan(0);
    expect(Array.isArray(s.workflowRuns) && Array.isArray(s.toSend)).toBe(true);
  });
});

describe("the step tree", () => {
  const steps = TEMPLATES[0].steps((n) => n);
  it("walks to the next step, and a path ends the workflow", () => {
    expect(nextStepId(steps, "s1")).toBe("s2");
    expect(nextStepId(steps, "s3")).toBe("s4");
    expect(nextStepId(steps, "s4")).toBeUndefined();
    expect(flatSteps(steps).map((x) => x.id)).toEqual(["s1", "s2", "s3", "s4", "s5", "s6"]);
  });
  it("a step with two paths takes the steps after it onto its first path", () => {
    const out = insertStep([newStep("wait", "a"), newStep("task", "b")], { index: 1 }, newStep("if_else", "c"));
    expect(out.map((x) => x.id)).toEqual(["a", "c"]);
    expect(out[1].yes?.map((x) => x.id)).toEqual(["b"]);
    expect(insertStep(out, { parentId: "c", path: "no", index: 0 }, newStep("end", "d"))[1].no?.map((x) => x.id)).toEqual(["d"]);
    expect(flatSteps(removeStep(out, "c")).map((x) => x.id)).toEqual(["a"]);
  });
  it("describes steps in plain words", () => {
    expect(describeStep(steps[0]).title).toBe("Wait 2 days");
    expect(describeStep(steps[1]).title).toBe("They reply, up to 3 days");
  });
});

describe("publishing", () => {
  it("won't publish a workflow with problems, and says what they are", () => {
    const s = seed();
    const w = fromTemplate(null, "wf-x", s.org.id, SENT);
    const st = { ...s, workflows: [{ ...w, steps: [newStep("draft_text", "x1")].map((x) => ({ ...x, config: { body: "Perfect for single men. Guaranteed rent." } })) }] };
    const r = publishWorkflow(st, "wf-x", undefined, SENT);
    expect(r.state).toBe(st);
    expect(r.problems.join(" ")).toMatch(/Perfect for single men/);
    expect(r.problems.join(" ")).toMatch(/Guaranteed/);
  });

  it("publishes a new version and keeps the draft apart from what's live", () => {
    let s = withFollowUp();
    expect(s.workflows[0]).toMatchObject({ status: "live", edited: false, published: { n: 1 } });
    s = saveWorkflowDraft(s, "wf-t", { ...s.workflows[0], name: "Renamed" }, SENT);
    expect(s.workflows[0]).toMatchObject({ name: "Renamed", edited: true, published: { n: 1 } });
    s = publishWorkflow(s, "wf-t", "Alex", SENT).state;
    expect(s.workflows[0].published?.n).toBe(2);
    expect(s.workflows[0].history?.map((h) => h.n)).toEqual([2, 1]);
  });

  it("warns when an owner text has no wait in front of it", () => {
    const w = { name: "x", trigger: { kind: "lead_added" as const }, goals: [], steps: [newStep("draft_text", "a")] };
    expect(checkWorkflow(w).warnings.join(" ")).toMatch(/wait a day or two/);
  });

  it("a new workflow starts from a template or blank", () => {
    const { state, id } = addWorkflow(seed(), "applicant", SENT);
    expect(state.workflows[0]).toMatchObject({ id, status: "draft", trigger: { kind: "application_in" } });
  });
});

describe("runs", () => {
  it("starts one run per thing that happened, with an id from it", () => {
    const s = messaged(withFollowUp());
    const ev = eventsFor(s, { kind: "lead_messaged" }, SENT);
    expect(ev.map((e) => e.key)).toEqual([`msg:l-aspen:${SENT}`]);
    const a = tickWorkflows(s, SENT, open);
    expect(a.workflowRuns.map((r) => r.id)).toEqual([runId("wf-t", `msg:l-aspen:${SENT}`)]);
    expect(a.workflowRuns[0]).toMatchObject({ status: "waiting", stepId: "wf-t-s1" });
    expect(newEvents(a, SENT)).toEqual([]);
    expect(tickWorkflows(a, SENT, open)).toBe(a);
  });

  it("doesn't start runs for what happened before it went live", () => {
    const s = messaged(withFollowUp((w) => w));
    const old = { ...s, workflows: s.workflows.map((w) => ({ ...w, liveSince: later(SENT, 1) })) };
    expect(tickWorkflows(old, later(SENT, 2), open).workflowRuns).toEqual([]);
  });

  it("no reply: after the waits, drafts a text into To send and makes a task. Nothing is sent", () => {
    const s = run(tickWorkflows(messaged(withFollowUp()), SENT, open), SENT, 9);
    const r = s.workflowRuns[0];
    expect(r.status).toBe("done");
    expect(r.log.map((e) => e.text).join("\n")).toMatch(/Time ran out/);
    expect(s.toSend).toHaveLength(1);
    expect(s.toSend[0]).toMatchObject({ channel: "text", personId: "p-mike", status: "waiting", ai: true, flags: [] });
    expect(s.toSend[0].body).toMatch(/^Hi Mike, following up on my message about 14 Aspen Dr/);
    expect(s.tasks.some((t) => t.title === "Call Mike about 14 Aspen Dr" && t.fromWorkflow === "Automation · Owner follow-up after the first message")).toBe(true);
    expect(s.messages.filter((m) => m.personId === "p-mike" && m.dir === "out")).toEqual([]);
  });

  it("owners who haven't agreed to texts get an email draft instead, and no email means no draft", () => {
    let s = messaged(withFollowUp(), false);
    s = { ...s, people: s.people.map((p) => (p.id === "p-mike" ? { ...p, email: "mike@sample.test" } : p)) };
    const a = run(tickWorkflows(s, SENT, open), SENT, 9);
    expect(a.toSend[0]).toMatchObject({ channel: "email", instead: true, subject: "About 14 Aspen Dr" });
    const b = run(tickWorkflows(messaged(withFollowUp(), false), SENT, open), SENT, 9);
    expect(b.toSend).toEqual([]);
    expect(b.workflowRuns[0].log.map((e) => e.text).join(" ")).toMatch(/skipped/);
  });

  it("a reply takes the first path: tells the team and moves the lead", () => {
    let s = tickWorkflows(messaged(withFollowUp()), SENT, open);
    s = run(s, SENT, 3); // past the 2 weekday wait, now waiting for a reply
    expect(s.workflowRuns[0]).toMatchObject({ status: "waiting", stepId: "wf-t-s2" });
    s = logMessage(s, { personId: "p-mike", channel: "text", dir: "in", at: later(SENT, 3.2), body: "Still available", via: "received" });
    s = tickWorkflows(s, later(SENT, 3.3), open);
    expect(s.workflowRuns[0].status).toBe("done");
    expect(s.tasks.some((t) => t.title.startsWith("Mike S. replied about 14 Aspen Dr") && t.owner === "VA")).toBe(true);
    expect(s.leads.find((l) => l.id === "l-aspen")?.status).toBe("call_back");
    expect(s.toSend).toEqual([]);
  });

  it("STOP ends the run, and the goal ends it when the lead moves to Interested", () => {
    let s = tickWorkflows(messaged(withFollowUp()), SENT, open);
    const stop = { ...s, people: s.people.map((p) => (p.id === "p-mike" ? { ...p, textOptOut: true } : p)) };
    expect(workflowsDue(stop, later(SENT, 0.1))).toBe(true);
    expect(tickWorkflows(stop, later(SENT, 0.1), open).workflowRuns[0]).toMatchObject({ status: "exited", why: "They texted STOP." });
    s = { ...s, leads: s.leads.map((l) => (l.id === "l-aspen" ? { ...l, status: "interested" } : l)) };
    expect(tickWorkflows(s, later(SENT, 0.1), open).workflowRuns[0].status).toBe("exited");
  });

  it("holds a text outside 8 AM to 9 PM their time, then drafts it when the window opens", () => {
    const opens = later(SENT, 6);
    const night = (at: string) => (at < opens ? () => opens : open);
    let s = tickWorkflows(messaged(withFollowUp()), SENT, open);
    for (let h = 0; h <= 5.9 * 24; h += 3) { const now = later(SENT, h / 24); s = tickWorkflows(s, now, night(now)); }
    expect(s.workflowRuns[0]).toMatchObject({ status: "held", nextAt: opens });
    expect(s.toSend).toEqual([]);
    s = tickWorkflows(s, later(SENT, 6.01), open);
    expect(s.toSend).toHaveLength(1);
  });

  it(`drafts for at most ${OWNER_DAY_CAP} owners a day`, () => {
    const s = messaged(withFollowUp());
    const day = run(tickWorkflows(s, SENT, open), SENT, 9).toSend[0].createdAt;
    const full = { ...s, toSend: Array.from({ length: OWNER_DAY_CAP }, (_, i) => ({ id: `x${i}`, orgId: s.org.id, personId: ["p-paul", "p-dana", "p-linda", "p-omar", "p-rachel", "p-steve", "p-gloria", "p-harold"][i % 8] + (i >= 8 ? `-${i}` : ""), channel: "email" as const, body: "Hi", status: "sent" as const, createdAt: day })) };
    // Twenty different owners already have a draft today.
    const people = [...full.people, ...full.toSend.filter((t) => /-\d+$/.test(t.personId)).map((t) => ({ id: t.personId, orgId: s.org.id, name: "Owner", roles: ["owner_lead" as const], textOk: false, createdAt: SENT }))];
    const out = run(tickWorkflows({ ...full, people }, SENT, open), SENT, 6);
    expect(out.workflowRuns[0].log.map((e) => e.text)).toContain(`Held: ${OWNER_DAY_CAP} owners a day.`);
    const mine = out.toSend.find((t) => t.personId === "p-mike");
    // Drafted the next morning, not on the day the cap was reached.
    expect(!mine || mine.createdAt.slice(0, 10) > day.slice(0, 10)).toBe(true);
  });

  it("pause everything stops every run where it is, and a paused workflow waits", () => {
    const s = tickWorkflows(messaged(withFollowUp()), SENT, open);
    const paused = setAutomationsPaused(s, true, SENT);
    expect(tickWorkflows(paused, later(SENT, 9), open)).toBe(paused);
    expect(workflowsDue(paused, later(SENT, 9))).toBe(false);
    const one = setWorkflowStatus(s, "wf-t", "paused", SENT);
    expect(tickWorkflows(one, later(SENT, 9), open)).toBe(one);
  });

  it("a person can take someone out of a workflow", () => {
    const s = tickWorkflows(messaged(withFollowUp()), SENT, open);
    expect(exitRun(s, s.workflowRuns[0].id, SENT).workflowRuns[0]).toMatchObject({ status: "exited", why: "Taken out by your team." });
  });

  it("rent reminders start for members whose rent is due soon", () => {
    const s = seed();
    const ev = eventsFor(s, { kind: "rent_due_soon" }, "2026-11-28T15:00:00.000Z");
    expect(ev.length).toBeGreaterThan(0);
    expect(ev.every((e) => e.key.startsWith("due:") && e.subject.personId)).toBe(true);
  });

  it("the rent reminder goes out the number of days before that Money › Plans sets, and fills in how each member pays", () => {
    const base = seed();
    const five = eventsFor(base, { kind: "rent_due_soon" }, "2026-11-28T15:00:00.000Z")[0];
    const acc = base.accounts.find((a) => a.id === five.subject.accountId)!;
    const s = { ...base, settings: { ...base.settings, money: { ...base.settings.money, remindDays: 7 } }, accounts: base.accounts.map((a) => (a.id === acc.id ? { ...a, payBy: "cashapp" as const } : a)) };
    const seven = eventsFor(s, { kind: "rent_due_soon" }, "2026-11-28T15:00:00.000Z").find((e) => e.subject.accountId === acc.id)!;
    expect(new Date(five.at).getTime() - new Date(seven.at).getTime()).toBe(2 * 86400000);
    expect(extraFields(s, seven.subject, "2026-11-28T15:00:00.000Z").pay_via).toBe("Cash App");
  });
});

describe("To send", () => {
  const ready = () => run(tickWorkflows(messaged(withFollowUp()), SENT, open), SENT, 9);

  it("checks every draft for fair housing wording, and Send waits until it's fixed", () => {
    let s = ready();
    const id = s.toSend[0].id;
    s = editToSend(s, id, { body: "Hi Mike, our home is perfect for young professionals. No Section 8." });
    expect(s.toSend[0].flags?.map((f) => f.text).sort()).toEqual(["No Section 8", "young professionals"]);
    expect(sendProblem(s, s.toSend[0])).toMatch(/fair housing/);
    expect(sendToSendSample(s, id, SENT)).toBe(s);
    s = editToSend(s, id, { body: "Hi Mike, are you open to a call this week?" });
    expect(sendProblem(s, s.toSend[0])).toBeNull();
  });

  it("sample mode records the text as sent when a person presses Send", () => {
    const s = ready();
    const out = sendToSendSample(s, s.toSend[0].id, later(SENT, 9));
    expect(out.toSend[0].status).toBe("sent");
    expect(out.messages.find((m) => m.personId === "p-mike" && m.dir === "out")).toMatchObject({ channel: "text", via: "sent", simulated: true });
  });

  it("copied and sent yourself logs it; skip keeps a record", () => {
    const s = ready();
    const copied = markToSendSent(s, s.toSend[0].id, "copied", SENT);
    expect(copied.messages.find((m) => m.personId === "p-mike" && m.dir === "out")).toMatchObject({ personId: "p-mike", via: "copied", dir: "out" });
    expect(skipToSend(s, s.toSend[0].id, SENT).toSend[0].status).toBe("skipped");
  });

  it("flags claims CoBunk never makes and your own Never use words", () => {
    expect(draftFlags("VA-approved home with 24/7 supervision", { neverUse: "" }).map((f) => f.text)).toEqual(["VA-approved", "24/7 supervision"]);
    expect(draftFlags("This is a steal", { neverUse: "steal, cheap" }).map((f) => f.text)).toEqual(["steal"]);
  });
});

describe("test run", () => {
  it("walks a Sample owner through both paths on a simulated clock and changes nothing", () => {
    const s = seed();
    const w = s.workflows.find((x) => x.id === "wf-follow")!;
    const noReply = testRun(s, w, { replies: false, textOk: true, email: true, interested: false });
    expect(noReply.map((l) => l.text).join("\n")).toMatch(/Time ran out[\s\S]*Text drafted for Pat Sample[\s\S]*1 draft would wait in To send/);
    const reply = testRun(s, w, { replies: true, textOk: true, email: true, interested: false });
    expect(reply.map((l) => l.text).join("\n")).toMatch(/Pat replies[\s\S]*it happened[\s\S]*Lead moved to Call back/);
    expect(seed().workflowRuns).toEqual(s.workflowRuns);
  });
});

describe("words", () => {
  it("fills fields from the record", () => {
    const s = seed();
    const f = factsFor(s, { leadId: "l-aspen" });
    expect(fill("Hi {{first_name}}, about {{address}}. {{sign_off}}", s, f)).toBe("Hi Mike, about 14 Aspen Dr. The Sunrise Co-Living team");
  });
  it("spreads a wait between 85% and 115%", () => {
    const end = waitEnd(SENT, { amount: 10, unit: "hours", spread: true }, "seed");
    const h = (new Date(end).getTime() - new Date(SENT).getTime()) / 3_600_000;
    expect(h).toBeGreaterThanOrEqual(8.5);
    expect(h).toBeLessThanOrEqual(11.5);
  });
});
