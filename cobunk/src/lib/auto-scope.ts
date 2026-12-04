// Automations & AI now sits inside three stages (Find houses, Find members, Applicants) instead of
// on its own. Each stage sees only the workflows, drafts and campaigns for the people it works with.

import type { AppState } from "./types";
import type { Trigger, ToSend, TriggerKind } from "./workflow-types";
import { TRIGGERS, type Audience } from "./workflows";

export type AutoScope = "houses" | "members" | "applicants";

export const AUTO_SCOPE: Record<AutoScope, { audience: Audience; also?: Audience[]; campaign: AppState["campaigns"][number]["audience"]; start: TriggerKind; who: string }> = {
  houses: { audience: "owner", campaign: "landlords", start: "lead_messaged", who: "owners and landlords" },
  members: { audience: "partner", campaign: "caseworkers", start: "partner_added", who: "caseworkers and agencies" },
  // Members › Automations & AI: applicants, the members living in the houses, and the beds and houses they fill
  // (a room opens, a bed sits empty, a house opens), so every workflow has a tab.
  applicants: { audience: "applicant", also: ["member", "house"], campaign: "applicants", start: "application_in", who: "applicants, members and open beds" },
};

/** Does a workflow (or template) started by this trigger belong in the stage? No stage: everything does. */
export function triggerInScope(scope: AutoScope | undefined, t: Trigger) {
  if (!scope) return true;
  const a = TRIGGERS[t.kind]?.audience;
  return a === AUTO_SCOPE[scope].audience || !!(a && AUTO_SCOPE[scope].also?.includes(a));
}

/** A draft or message belongs to the stage of the workflow that wrote it. Drafts to an owner about a lead are Find houses. */
export function toSendInScope(s: AppState, scope: AutoScope | undefined, t: ToSend) {
  if (!scope) return true;
  const w = t.workflowId ? s.workflows.find((x) => x.id === t.workflowId) : undefined;
  if (w) return triggerInScope(scope, w.published?.trigger ?? w.trigger);
  return scope === "houses" && !!t.leadId;
}
