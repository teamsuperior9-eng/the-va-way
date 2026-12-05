// What can't go out by itself because the company's email or Twilio isn't connected. Messages that
// would have gone wait in To send as drafts instead (the server does that, functions/src/automations.ts);
// these warnings say so before you publish, turn a campaign to "Sends by itself", or wonder why.

import type { AppState, Campaign } from "./types";
import type { Workflow, WorkflowStep } from "./workflow-types";
import { describeStep, flatSteps } from "./workflows";

/** Whether each is connected. Undefined while it's still being checked: no warning then. */
export type Connected = { email?: boolean; text?: boolean };

const EMAIL_STEPS = new Set(["send_email", "send_document"]);
const listOf = (xs: string[]) => (xs.length === 1 ? `“${xs[0]}”` : `${xs.slice(0, -1).map((x) => `“${x}”`).join(", ")} and “${xs[xs.length - 1]}”`);

export const NOT_CONNECTED = {
  email: "Your company email isn't connected",
  text: "Twilio isn't connected",
} as const;

/** Warnings for a workflow's steps that send by themselves. */
export function workflowGaps(steps: WorkflowStep[], c: Connected): string[] {
  const all = flatSteps(steps);
  const out: string[] = [];
  const emails = all.filter((x) => EMAIL_STEPS.has(x.type)).map((x) => describeStep(x).title);
  const texts = all.filter((x) => x.type === "send_text").map((x) => describeStep(x).title);
  if (c.email === false && emails.length) out.push(`${NOT_CONNECTED.email}, so ${listOf([...new Set(emails)])} can't go out by itself: each one waits in To send as a draft until you connect it in Settings › Integrations.`);
  if (c.text === false && texts.length) out.push(`${NOT_CONNECTED.text}, so ${listOf([...new Set(texts)])} can't go out by itself: each one waits in To send as a draft until you connect it in Settings › Integrations.`);
  return out;
}

/** Warnings for a campaign that sends by itself. */
export function campaignGaps(c: Pick<Campaign, "autoSend" | "steps">, conn: Connected): string[] {
  if (!c.autoSend) return [];
  const out: string[] = [];
  if (conn.email === false && c.steps.some((x) => x.kind === "email")) out.push(`${NOT_CONNECTED.email}, so its emails wait in To send as drafts until you connect it in Settings › Integrations.`);
  if (conn.text === false && c.steps.some((x) => x.kind === "text")) out.push(`${NOT_CONNECTED.text}, so its texts wait in To send as drafts until you connect it in Settings › Integrations.`);
  return out;
}

/** What's live that needs a connection that isn't there: for Automations › Home. */
export function liveGaps(s: Pick<AppState, "workflows" | "campaigns">, c: Connected): { provider: keyof Connected; text: string }[] {
  const live = s.workflows.filter((w): w is Workflow & { published: NonNullable<Workflow["published"]> } => w.status === "live" && !!w.published);
  const running = s.campaigns.filter((x) => x.status === "running" && x.autoSend);
  const out: { provider: keyof Connected; text: string }[] = [];
  for (const provider of ["email", "text"] as const) {
    if (c[provider] !== false) continue;
    const wfs = live.filter((w) => flatSteps(w.published.steps).some((x) => (provider === "email" ? EMAIL_STEPS.has(x.type) : x.type === "send_text"))).map((w) => w.name);
    const cs = running.filter((x) => x.steps.some((st) => st.kind === provider)).map((x) => x.name);
    const names = [...wfs, ...cs];
    if (!names.length) continue;
    out.push({ provider, text: `${NOT_CONNECTED[provider]}. ${listOf(names)} ${names.length === 1 ? "sends" : "send"} ${provider === "email" ? "emails" : "texts"} by ${names.length === 1 ? "itself" : "themselves"}, so ${names.length === 1 ? "its" : "their"} messages wait in To send as drafts.` });
  }
  return out;
}
