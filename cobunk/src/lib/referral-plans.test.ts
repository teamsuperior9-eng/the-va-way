import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import type { AppState } from "./types";
import { BUILT_INS, builtInId, referralBuiltInKey, runId, startForAgency, tickWorkflows } from "./workflows";
import { setBuiltIn, startReferralPlan } from "./ops-automations";
import { logAgencyCall } from "./ops-fill";
import { REFERRAL_SEQUENCES } from "./referral-scripts";

const T0 = "2026-12-01T15:00:00.000Z";
const T1 = "2026-12-01T16:00:00.000Z";
const base = (): AppState => {
  const s = seed();
  return {
    ...s, workflows: [], workflowRuns: [], toSend: [], tasks: [],
    // No calls logged yet, so nothing started before the plans went live.
    activities: s.activities.filter((a) => !(a.kind === "call" && a.agencyId)),
    settings: { ...s.settings, outreach: { ...s.settings.outreach, mailingAddress: "PO Box 12, Westgate" } },
  };
};
const FIRST = builtInId(referralBuiltInKey("first-contact"));

describe("the referral plans as built-in plans", () => {
  it("are built in, one for each plan in the playbook", () => {
    for (const seq of REFERRAL_SEQUENCES) expect(BUILT_INS.some((b) => b.key === referralBuiltInKey(seq.id)), seq.id).toBe(true);
    const first = BUILT_INS.find((b) => b.key === referralBuiltInKey("first-contact"))!;
    expect(first.trigger).toEqual({ kind: "agency_called" });
    const steps = first.steps((n) => n);
    expect(steps[0]).toMatchObject({ type: "task" });
    expect(steps.filter((x) => x.type === "draft_email").length).toBeGreaterThan(0);
    // The waits add up to the playbook's last day.
    const waited = steps.filter((x) => x.type === "wait").reduce((a, x) => a + (x.config.amount ?? 0), 0);
    expect(waited).toBe(Math.max(...REFERRAL_SEQUENCES[0].steps.map((x) => x.day)));
  });

  it("each one turns on without problems", () => {
    for (const seq of REFERRAL_SEQUENCES) expect(setBuiltIn(base(), referralBuiltInKey(seq.id), true, "Alex", T0).problems, seq.id).toEqual([]);
  });
});

describe("a logged call starts the first-contact plan", () => {
  it("starts once per agency, with its caseworker, and the call comes up as a task for that agency", () => {
    let s = setBuiltIn(base(), referralBuiltInKey("first-contact"), true, "Alex", T0).state;
    s = logAgencyCall(s, "ag-va", "voicemail", "", T1);
    s = tickWorkflows(s, T1, () => null);
    const run = s.workflowRuns.find((r) => r.id === runId(FIRST, "agency:ag-va"))!;
    expect(run).toBeDefined();
    expect(run.subject).toMatchObject({ agencyId: "ag-va", personId: "p-alvarez" });
    const t = s.tasks.find((x) => x.id.startsWith(`wft-${run.id}`))!;
    expect(t.agencyId).toBe("ag-va");
    expect(t.title).toContain("Westgate VA Medical Center");
    // A second call doesn't start it again.
    const again = tickWorkflows(logAgencyCall(s, "ag-va", "talked", "", "2026-12-02T15:00:00.000Z"), "2026-12-02T15:00:00.000Z", () => null);
    expect(again.workflowRuns.filter((r) => r.workflowId === FIRST && r.subject.agencyId === "ag-va")).toHaveLength(1);
  });

  it("ends when they say they'll refer people", () => {
    let s = setBuiltIn(base(), referralBuiltInKey("first-contact"), true, "Alex", T0).state;
    s = tickWorkflows(logAgencyCall(s, "ag-va", "voicemail", "", T1), T1, () => null);
    const later = "2026-12-03T15:00:00.000Z";
    s = tickWorkflows(logAgencyCall(s, "ag-va", "partner", "", later), later, () => null);
    expect(s.workflowRuns.find((r) => r.id === runId(FIRST, "agency:ag-va"))?.status).toBe("exited");
  });
});

describe("starting a referral plan from the call screen", () => {
  it("turns the plan on, starts it once, and its emails are written for the agency", () => {
    const first = startReferralPlan(base(), "opening", "ag-va", "Alex", T0);
    expect(first.problems).toEqual([]);
    expect(first.already).toBeUndefined();
    const again = startReferralPlan(first.state, "opening", "ag-va", "Alex", T0);
    expect(again.already).toBe(true);
    const s = tickWorkflows(first.state, T0, () => null);
    const draft = s.toSend.find((t) => t.personId === "p-alvarez")!;
    expect(draft).toBeDefined();
    expect(draft.body).not.toMatch(/\[[^\]\n]+\]/);
    expect(draft.body).not.toMatch(/\{[a-z_]+\}/);
    expect(draft.body).toContain("PO Box 12, Westgate");
  });

  it("won't start a plan that isn't live", () => {
    expect(startForAgency(base(), FIRST, "ag-va", T0).started).toBe(false);
  });
});
