// Sample data for Automations & AI: Sunrise Co-Living's workflows, people part-way through them,
// and a draft waiting in To send. All names and addresses are made up.

import type { AppState } from "./types";
import type { ToSend, Workflow, WorkflowRun } from "./workflow-types";
import { BUILT_INS, TEMPLATES, builtInId, fromTemplate, runId } from "./workflows";

type Auto = Pick<AppState, "workflows" | "workflowRuns" | "toSend">;

const at = (day: number, hour = 15) => new Date(Date.UTC(2026, 10, day, hour)).toISOString();

function live(key: string, id: string, org: string, since: string): Workflow {
  const t = TEMPLATES.find((x) => x.key === key) ?? BUILT_INS.find((x) => x.key === key) ?? null;
  const w = { ...fromTemplate(t, id, org, since), ...(id.startsWith("bi-") ? { builtIn: key } : {}) };
  return { ...w, status: "live", edited: false, liveSince: since, published: { n: 1, at: since, trigger: w.trigger, goals: w.goals, steps: w.steps }, history: [{ n: 1, at: since, by: "Alex" }] };
}

export function automationSeed(org: string): Auto {
  const followUp = live("owner-follow-up", "wf-follow", org, at(10));
  const notNow = live("not-now", "wf-notnow", org, at(12));
  // The built-in rent reminders (to members, and yours to each landlord) are turned on; the other built-ins start off.
  const rent = live("rent-reminder", builtInId("rent-reminder"), org, at(14));
  const landlord = live("landlord-rent", builtInId("landlord-rent"), org, at(14));
  const applicant = { ...fromTemplate(TEMPLATES.find((t) => t.key === "applicant") ?? null, "wf-applicant", org, at(20)), edited: true };
  const renewal = { ...fromTemplate(TEMPLATES.find((t) => t.key === "renewal") ?? null, "wf-renewal", org, at(22)), edited: true };

  const run = (key: string, r: Partial<WorkflowRun> & Pick<WorkflowRun, "subject" | "label" | "status" | "log">): WorkflowRun => ({
    id: runId("wf-follow", key), orgId: org, workflowId: "wf-follow", version: 1, key, startedAt: r.log[0].at, createdAt: r.log[0].at, ...r,
  });
  const workflowRuns: WorkflowRun[] = [
    run("msg:l-hickory:2026-11-21T15:00:00.000Z", {
      subject: { leadId: "l-hickory", personId: "p-omar", houseId: "hickory" }, label: "7 Hickory Pl", status: "active", stepId: "wf-follow-s6",
      log: [
        { at: at(21), text: "Started: A lead is marked Messaged." },
        { at: at(21), stepId: "wf-follow-s1", text: "Wait 2 days: until Tue, Nov 25, 3:00 PM." },
        { at: at(25), stepId: "wf-follow-s1", text: "Wait over." },
        { at: at(25), stepId: "wf-follow-s2", text: "Waiting for: they reply, up to 3 days." },
        { at: at(28, 14), stepId: "wf-follow-s2", text: "Time ran out." },
        { at: at(28, 14), stepId: "wf-follow-s5", text: "Email drafted for Omar J.. Waiting in To send for a person to send it." },
      ],
    }),
    run("msg:l-spruce:2026-11-25T16:00:00.000Z", {
      subject: { leadId: "l-spruce", personId: "p-linda", houseId: "spruce" }, label: "990 Spruce Ct", status: "waiting", stepId: "wf-follow-s1", nextAt: at(27, 16),
      log: [
        { at: at(25, 16), text: "Started: A lead is marked Messaged." },
        { at: at(25, 16), stepId: "wf-follow-s1", text: "Wait 2 days: until Thu, Nov 27, 4:00 PM." },
      ],
    }),
    run("msg:l-juniper:2026-11-24T15:00:00.000Z", {
      subject: { leadId: "l-juniper", personId: "p-steve", houseId: "juniper" }, label: "61 Juniper Ln", status: "exited", why: "The lead moved to Interested. Goal reached.", endedAt: at(26, 13),
      log: [
        { at: at(24), text: "Started: A lead is marked Messaged." },
        { at: at(24), stepId: "wf-follow-s1", text: "Wait 2 days: until Wed, Nov 26, 3:00 PM." },
        { at: at(26, 13), text: "The lead moved to Interested. Goal reached." },
      ],
    }),
  ];

  const toSend: ToSend[] = [
    {
      id: `${runId("wf-follow", "msg:l-hickory:2026-11-21T15:00:00.000Z")}~wf-follow-s5`, orgId: org, runId: runId("wf-follow", "msg:l-hickory:2026-11-21T15:00:00.000Z"), workflowId: "wf-follow",
      personId: "p-omar", leadId: "l-hickory", houseId: "hickory", channel: "email", instead: true, subject: "About 7 Hickory Pl", ai: true, status: "waiting", flags: [], createdAt: at(28, 14),
      body: "Hi Omar, following up on my message about 7 Hickory Pl. We lease the whole house for 2 to 3 years, pay on time, and take care of repairs under $200. Open to a quick call this week? The Sunrise Co-Living team",
    },
  ];

  return { workflows: [followUp, notNow, rent, landlord, applicant, renewal], workflowRuns, toSend };
}
