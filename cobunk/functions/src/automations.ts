// Automations on the server, so they run when nobody has CoBunk open. Exported from index.ts.
//
//   runAutomations  every 5 minutes: for each company, runs the app's own engine (src/lib/workflows.ts
//                   tickWorkflows) on its records, adds new alerts (src/lib/alerts.ts tickAlerts),
//                   writes back what changed, sends what's queued, and sends alerts (alerts-send.ts)
//   autoSend        when a "send" step queues a message (orgs/{orgId}/toSend/{id}, auto + queued):
//                   sends it now, from the company's own email or Twilio number
//   answerText      a text comes in: the AI answers a routine question, or drafts it for a person
//   answerEmail     the same for an email
//   runAutomationsNow  a team member presses "Run now" in Automations: the same as the schedule, for their company
//   sendToSendNow   a person presses Send on a draft in To send (with their edits): it goes the same way,
//                   from the company's own email or number, with their name on it and no AI rewrite
//
// What may go out by itself is decided by the engine (inProcess, the checks) and again here, at
// the moment it goes: still not paused, still not opted out, inside 8 AM to 9 PM, the document not
// already signed. A queued message is taken by one server at a time (claimedAt), so it goes once.
// When the company's email or texting isn't connected, the message becomes a draft in To send.

import { createHash } from "node:crypto";
import { FieldValue, getFirestore, Timestamp } from "firebase-admin/firestore";
import { onDocumentCreated } from "firebase-functions/firestore";
import { HttpsError, onCall } from "firebase-functions/https";
import * as logger from "firebase-functions/logger";
import { defineString } from "firebase-functions/params";
import { onSchedule } from "firebase-functions/scheduler";
import { memberPush, pushToMember } from "./app-push";
import type { AppState, Message, Task } from "../../src/lib/types";
import type { ToSend, Workflow, WorkflowRun } from "../../src/lib/workflow-types";
import { lastCheck, placeholderCheck } from "./send-checks";
import { queueHold } from "../../src/lib/automation-rules";
import { autoBlock, automationSettings, draftFlags, sentByHand, templateBlock, tickWorkflows } from "../../src/lib/workflows";
import { sendProblem } from "../../src/lib/ops-automations";
import { LINK_FIELD, finishAutoDoc, linkFor, prepareAutoDoc, staleReason, withLink } from "../../src/lib/auto-docs";
import { newToken } from "../../src/lib/signing";
import { parseReply, REPLY_SCHEMA, REPLY_SYSTEM, replyProblems, replyUserText, routeInbound, sampleReply, type AiReply } from "../../src/lib/ai-replies";
import { voiceOf } from "../../src/lib/ai-voice";
import { loadState, saveState } from "./org-state";
import { tickAlerts } from "../../src/lib/alerts";
import { settleEnrollments } from "../../src/lib/grow";
import { queueCampaigns } from "../../src/lib/campaign-send";
import { RESEND_API_KEY, sendAlerts } from "./alerts-send";
import { TWILIO_CRED_KEY, member, mustBeWritable } from "./mail-server";
import { sendAutomatic } from "./mail-reply";
import { clearWebInquiries, inviteReferrers, markPortal, takeWebInquiries } from "./web-intake";
import { askAi, deliverText, logSentEmail, takeAi, type HouseDoc, type PersonDoc } from "./outreach";

const APP_ORIGIN = defineString("APP_ORIGIN", { default: "https://app.cobunk.com", description: "Where the app runs, for the signing links in automatic emails." });
const emulated = () => process.env.FUNCTIONS_EMULATOR === "true";
export const appOrigin = () => (emulated() ? "http://localhost:3100" : APP_ORIGIN.value().replace(/\/+$/, ""));
const origin = appOrigin;
const okId = (x: unknown): x is string => typeof x === "string" && !!x && !x.includes("/") && x.length < 400;
type Rec = Record<string, unknown>;
const plain = <T>(o: T): T => JSON.parse(JSON.stringify(o)) as T;
const CLAIM_MS = 10 * 60_000;
const PER_TICK = 40;

/** An order key that puts a new record first (`top`), the way the app lists the newest documents and drafts, or last, as it adds tasks. */
async function orderKey(orgId: string, list: string, top = true): Promise<number> {
  const edge = await getFirestore().collection(`orgs/${orgId}/${list}`).orderBy("_o", top ? "asc" : "desc").limit(1).get();
  const n = Number(edge.docs[0]?.get("_o") ?? 0);
  return top ? n - 1 : n + 1;
}
const topOrder = (orgId: string, list: string) => orderKey(orgId, list, true);

async function writable(orgId: string) {
  try { await mustBeWritable(orgId); return true; } catch { return false; }
}

// ---------- the schedule ----------

export const runAutomations = onSchedule({ schedule: "every 5 minutes", timeoutSeconds: 540, memory: "1GiB", secrets: [TWILIO_CRED_KEY, RESEND_API_KEY], maxInstances: 1 }, async () => {
  const db = getFirestore();
  // Every company: alerts are on for all of them. tickOrg skips one whose trial ended without a plan.
  const orgs = new Set((await db.collection("orgs").select().get()).docs.map((d) => d.id).filter(okId));
  for (const orgId of orgs) {
    try { await tickOrg(orgId); } catch (e) { logger.error("Automations failed for a company", { orgId, error: String(e) }); }
  }
});

/** One company: move every run along, add new alerts, then send what's queued and the alerts. */
export async function tickOrg(orgId: string, now = new Date().toISOString()) {
  if (!(await writable(orgId))) return { ran: false, wrote: 0, sent: 0, alerts: 0 };
  const { state, orders } = await loadState(orgId);
  // Website messages and referrals first (web-intake.ts), so their alerts and automations start on this run.
  const web = await takeWebInquiries(orgId, state, now);
  const ready = await inviteReferrers(orgId, await markPortal(orgId, web.state), now);
  // Campaigns that a reply or opt-out ended stay ended, even if an older copy saved them as active.
  // Due steps in campaigns that send by themselves go into To send (campaign-send.ts), and out below.
  const next = tickAlerts(tickWorkflows(queueCampaigns(settleEnrollments(ready), now), now), now);
  const wrote = await saveState(orgId, state, next, orders);
  await clearWebInquiries(orgId, web.taken);
  // Held ones (a paused run or workflow) stay queued and don't take a place in this tick.
  const due = next.toSend.filter((t) => t.auto && t.status === "queued" && !(t.claimedAt && Date.parse(t.claimedAt) > Date.now() - CLAIM_MS) && !queueHold(next, t)).slice(0, PER_TICK);
  let sent = 0;
  for (const t of due) if ((await deliver(orgId, t.id, next)) === "sent") sent++;
  let alerts = 0;
  try { alerts = await sendAlerts(orgId, next, origin(), now); } catch (e) { logger.error("Alerts failed for a company", { orgId, error: String(e) }); }
  return { ran: true, wrote, sent, alerts };
}

/** "Run now": the schedule's work for one company, when a team member asks. */
export const runAutomationsNow = onCall({ secrets: [TWILIO_CRED_KEY, RESEND_API_KEY], maxInstances: 5, timeoutSeconds: 300, memory: "1GiB" }, async (req) => {
  const me = await member((req.data as Rec | undefined)?.orgId, req.auth?.uid);
  await mustBeWritable(me.orgId);
  return tickOrg(me.orgId);
});

// ---------- sending ----------

/** A person presses Send on a draft in To send. Returns how it went; anything that stops it is the error's message. */
export const sendToSendNow = onCall({ secrets: [TWILIO_CRED_KEY], maxInstances: 10, timeoutSeconds: 120, memory: "512MiB" }, async (req) => {
  const d = (req.data ?? {}) as Rec;
  const me = await member(d.orgId, req.auth?.uid);
  await mustBeWritable(me.orgId);
  if (!okId(d.id)) throw new HttpsError("invalid-argument", "Which message?");
  const cur = (await getFirestore().doc(`orgs/${me.orgId}/toSend/${d.id}`).get()).data() as ToSend | undefined;
  if (!cur) throw new HttpsError("not-found", "That message isn't in To send any more.");
  if (cur.leadId) throw new HttpsError("failed-precondition", "Messages to owners go out from their lead, with your mailing address and the 20-a-day limit.");
  const text = (x: unknown, max: number) => (typeof x === "string" ? x.slice(0, max) : undefined);
  const out = await deliver(me.orgId, d.id, undefined, { by: me.name || me.email || "your team", body: text(d.body, 5000), subject: text(d.subject, 150) });
  const after = (await getFirestore().doc(`orgs/${me.orgId}/toSend/${d.id}`).get()).data() as ToSend | undefined;
  if (out === "sent") return { status: "sent" };
  if (out === "taken") throw new HttpsError("failed-precondition", "It's already sending, or it was sent.");
  throw new HttpsError("failed-precondition", after?.note ?? "It didn't send.");
});

/**
 * The AI writes a reply for a person to check and send from Messages: from what they last wrote,
 * the company's records and the voice. `instruction`: what the team wants it to say. Nothing is sent.
 */
export const suggestReply = onCall({ maxInstances: 10, timeoutSeconds: 90, memory: "512MiB" }, async (req) => {
  const d = (req.data ?? {}) as Rec;
  const me = await member(d.orgId, req.auth?.uid);
  await mustBeWritable(me.orgId);
  if (!okId(d.personId)) throw new HttpsError("invalid-argument", "Who is it to?");
  const channel = d.channel === "text" ? "text" : "email";
  const instruction = typeof d.instruction === "string" ? d.instruction.replace(/\s+/g, " ").slice(0, 400) : "";
  const now = new Date().toISOString();
  const { state: s } = await loadState(me.orgId);
  const p = s.people.find((x) => x.id === d.personId);
  if (!p) throw new HttpsError("not-found", "They aren't in CoBunk any more.");
  const lastIn = s.messages.filter((m) => m.personId === p.id && m.dir === "in").sort((a, b) => (a.at < b.at ? 1 : -1))[0];
  const text = lastIn?.body ?? "(They haven't written yet. Write a short, friendly first message about where things stand.)";
  let ai: AiReply | null;
  if (emulated()) ai = sampleReply(s, p, text, now);
  else {
    await takeAi(me.orgId);
    ai = parseReply(await askAi(REPLY_SYSTEM, `${replyUserText(s, p, text, channel, now)}${instruction ? `\nWhat the team wants to say: ${instruction}` : ""}`, REPLY_SCHEMA as unknown as Record<string, unknown>));
  }
  if (!ai?.reply) throw new HttpsError("unavailable", "The AI couldn't write a reply just now. Try again in a minute.");
  return { reply: ai.reply, routine: ai.routine, why: ai.why, problems: replyProblems(s, p, ai.reply, channel, now) };
});

export const autoSend = onDocumentCreated({ document: "orgs/{orgId}/toSend/{id}", secrets: [TWILIO_CRED_KEY], maxInstances: 5, timeoutSeconds: 120, memory: "512MiB" }, async (event) => {
  const d = event.data?.data() as ToSend | undefined;
  if (!d?.auto || d.status !== "queued") return;
  try { await deliver(event.params.orgId, event.params.id); } catch (e) { logger.error("autoSend failed", { orgId: event.params.orgId, error: String(e) }); }
});

type Outcome = "sent" | "waiting" | "skipped" | "failed" | "later" | "taken";

/** A person sending a draft from To send: their name, and their edits. */
type Manual = { by: string; body?: string; subject?: string };

/**
 * Sends one queued message, once. `known`: the company's records, when they're already loaded.
 * `manual`: a person pressed Send on a draft (waiting or failed): it goes with their words, even
 * while automations are paused, and anything that stops it stays in To send with the reason.
 */
export async function deliver(orgId: string, id: string, known?: AppState, manual?: Manual): Promise<Outcome> {
  const db = getFirestore();
  const ref = db.doc(`orgs/${orgId}/toSend/${id}`);
  const now = new Date().toISOString();
  // A paused run, workflow or every automation: it stays exactly as it is (queued, not taken) and goes once the pause ends.
  if (!manual) {
    const cur = (await ref.get()).data() as ToSend | undefined;
    if (cur?.auto && cur.status === "queued") {
      known ??= (await loadState(orgId)).state;
      if (await held(orgId, known, cur)) return "later";
    }
  }
  const claimed = await db.runTransaction(async (tx) => {
    const d = (await tx.get(ref)).data() as ToSend | undefined;
    if (!d) return null;
    if (manual ? d.status !== "waiting" && d.status !== "failed" : !d.auto || d.status !== "queued") return null;
    if (d.claimedAt && Date.parse(d.claimedAt) > Date.now() - CLAIM_MS) return null;
    const edits = manual ? plain({ body: manual.body ?? d.body, ...(manual.subject !== undefined && d.channel === "email" ? { subject: manual.subject } : {}) }) : {};
    tx.update(ref, { claimedAt: now, ...edits });
    return { ...d, ...edits };
  });
  if (!claimed) return "taken";
  const t = claimed;
  const finish = async (status: ToSend["status"], patch: Partial<ToSend> = {}): Promise<Outcome> => {
    await ref.update({ ...plain(patch), status, doneAt: now, claimedAt: FieldValue.delete() });
    return status === "queued" ? "later" : (status as Outcome);
  };
  const later = async (note: string): Promise<Outcome> => { await ref.update({ note, claimedAt: FieldValue.delete() }); return "later"; };
  const toPerson = (note: string, patch: Partial<ToSend> = {}) => finish("waiting", { ...patch, auto: false, note });
  const by = manual?.by ?? (t.replyTo ? "AI answer" : "Automation");

  try {
    if (!(await writable(orgId))) return later("Waiting: the free trial has ended. An owner can choose a plan in Settings → Billing.");
    const s = known ?? (await loadState(orgId)).state;
    const set = automationSettings(s);
    if (set.paused && !manual) return later("Waiting: automations are paused.");
    const p = s.people.find((x) => x.id === t.personId);
    if (!p) return finish("skipped", { note: "They aren't in CoBunk any more." });
    if (p.unsubscribed) return finish("skipped", { note: "They asked you to stop contacting them." });
    if (t.channel === "text" && p.textOptOut) return finish("skipped", { note: "They texted STOP." });
    if (t.channel === "text" && !p.textOk) return toPerson("They haven't agreed to texts, so a person sends this one.");
    const stale = staleReason(s, t);
    if (stale) return finish("skipped", { note: stale });
    if (!manual) {
      // The person's switch, and what the team sent them by hand, may have changed since it was queued.
      if (p.autoMode === "off") return finish("skipped", { note: `Automations are off for ${p.name}.` });
      const block = autoBlock(p, t.channel);
      if (block) return toPerson(block);
      const hand = sentByHand(s, p.id, t.channel, now, { template: t.template, subject: t.replyTo ? undefined : t.subject });
      if (hand) return finish("skipped", { note: `Your team already sent it by hand on ${new Date(hand.at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}.` });
      const tb = t.replyTo ? null : templateBlock(s, t.template);
      if (tb?.skip) return finish("skipped", { note: `${tb.why}, so your team sends it.` });
      if (tb) return toPerson(tb.why);
    }
    if (manual) {
      const problem = sendProblem(s, { ...t, flags: draftFlags(`${t.subject ?? ""}
${t.body}`, set) });
      if (problem) return toPerson(problem);
    }
    // The run and workflow it came from, how long it waited, and your own calls and messages since.
    const last = lastCheck({ item: t, manual: !!manual, ...(await sourceOf(orgId, t)), contact: { messages: await messagesOf(orgId, p.id), toSend: s.toSend }, now });
    if (!last.go) {
      if (last.outcome === "later") return later(last.note);
      if (last.outcome === "skip") return finish("skipped", { note: last.note });
      return toPerson(last.note);
    }

    let body = t.body;
    let subject = t.subject;
    // With AI on, the message is written in the company's voice from the step's words.
    if (t.ai && set.aiDrafts && !t.replyTo && !manual) {
      const better = await rewrite(orgId, s, t).catch(() => null);
      if (better) { body = better.body; subject = better.subject ?? subject; }
    }
    // Nothing left to fill in, in the words that really go.
    const filled = placeholderCheck({ subject: t.channel === "email" ? subject : undefined, body, docId: t.docId });
    if (!filled.go) return toPerson(filled.note, manual ? {} : { body, ...(subject ? { subject } : {}) });

    // A document: make it and its signing links (once), then the email carries the link.
    let plan: ReturnType<typeof finishAutoDoc> | undefined;
    if (t.doc && t.docId && !s.docs.some((d) => d.id === t.docId)) {
      const prep = prepareAutoDoc(s, t, now, origin());
      if ("problem" in prep) return toPerson(prep.problem);
      const hash = createHash("sha256").update(prep.text).digest("hex");
      plan = finishAutoDoc(s, t, prep, prep.ctx.recipients.map(() => newToken()), hash, now, createHash("sha256").update(prep.template).digest("hex"));
      const batch = db.batch();
      for (const r of plan.requests) {
        const { expiresAt, ...rest } = plain(r);
        batch.set(db.doc(`signing/${r.token}`), expiresAt ? { ...rest, expiresAt: Timestamp.fromDate(new Date(expiresAt)) } : rest);
      }
      batch.set(db.doc(`orgs/${orgId}/docs/${plan.doc.id}`), { ...plain(plan.doc), orgId, _o: await topOrder(orgId, "docs") });
      await batch.commit();
    }
    if (plan || body.includes(LINK_FIELD)) {
      const link = linkFor(s, t, origin(), plan);
      if (!link) return toPerson("There's no signing link to put in it.");
      body = withLink(body, link);
    }

    // An earlier try may already have sent it (and only the record keeping failed): then it isn't sent again.
    let already = false;
    if (t.channel === "email") {
      if (!p.email) return toPerson(`${p.name} has no email address.`, { body });
      const key = `auto-${createHash("sha1").update(`${orgId}/${t.id}`).digest("hex")}`;
      const subj = subject || `A note from ${s.org.name}`;
      already = (await sendAutomatic(orgId, { key, to: p.email, subject: subj, text: body, threadId: t.threadId, by, retry: !!manual })).already;
      // In the Message center too, like texts (once, even after a retry). It went either way, so a
      // problem saving the record is logged, not turned into a failed send.
      await logSentEmail(orgId, { toSendId: t.id, personId: p.id, houseId: t.houseId, subject: subj, body, template: t.template, by: manual ? manual.by : t.replyTo ? "an AI answer" : "sent by an automation", name: p.name })
        .catch((e) => logger.warn("Couldn't add the email to Messages", { orgId, id: t.id, error: String(e) }));
    } else {
      const house = s.houses.find((h) => h.id === t.houseId);
      const person: PersonDoc = { id: p.id, name: p.name, phone: p.phone, email: p.email, unsubscribed: p.unsubscribed, textOptOut: p.textOptOut, roles: p.roles, mailingAddress: p.mailingAddress };
      already = !!(await deliverText(orgId, person, house as unknown as HouseDoc | undefined, body, manual ? manual.by : t.replyTo ? "an AI answer" : "sent by an automation", undefined, { toSendId: t.id, retry: !!manual })).already;
    }
    if (already) return finish("sent", { note: "It had already gone on an earlier try, so it wasn't sent again." });
    // The same news on the member's phone, if they use the member app (app-push.ts).
    await pushToMember(orgId, p.id, memberPush(s.org.name, { subject, text: body, template: t.template }));
    return finish("sent", { body, ...(subject ? { subject } : {}), note: manual ? `Sent by ${manual.by}.` : t.replyTo ? "The AI answered a routine question." : "Sent by the automation." });
  } catch (e) {
    const msg = e instanceof HttpsError ? e.message : "It didn't send.";
    // A blocked or held address is a person's decision, not a failed automation.
    if (e instanceof HttpsError && /^(Held|Blocked):/.test(msg)) return toPerson(msg);
    if (e instanceof HttpsError && /8am-9pm|8 AM|outside|for today|texts for today|limit/i.test(msg)) return later(`Waiting: ${msg}`);
    if (e instanceof HttpsError && /isn't connected|Connect your Resend|Add the address your team sends from|aren't set up|no mobile number/i.test(msg)) return toPerson(`${msg} A person can send this one.`);
    logger.warn("Automatic send failed", { orgId, id, error: String(e) });
    return finish("failed", { note: msg });
  }
}

/** Why a queued message waits (automation-rules queueHold), with its run and workflow read fresh. */
async function held(orgId: string, s: AppState, t: ToSend): Promise<string | null> {
  const { run, workflow } = await sourceOf(orgId, t);
  const fresh = <T extends { id: string }>(list: T[], x: T | undefined) => (x ? [...list.filter((y) => y.id !== x.id), x] : list);
  return queueHold({ settings: s.settings, campaigns: s.campaigns, workflowRuns: fresh(s.workflowRuns, run && { ...run, id: t.runId! }), workflows: fresh(s.workflows, workflow && { ...workflow, id: t.workflowId! }) }, t);
}

/** The run and the workflow a message came from, read as it goes (a person may have paused one a moment ago). */
async function sourceOf(orgId: string, t: ToSend): Promise<{ run?: WorkflowRun; workflow?: Workflow }> {
  const db = getFirestore();
  const [run, workflow] = await Promise.all([
    okId(t.runId) ? db.doc(`orgs/${orgId}/workflowRuns/${t.runId}`).get() : null,
    okId(t.workflowId) ? db.doc(`orgs/${orgId}/workflows/${t.workflowId}`).get() : null,
  ]);
  return { run: run?.data() as WorkflowRun | undefined, workflow: workflow?.data() as Workflow | undefined };
}

/** Their messages, for "you contacted them yourself": just theirs, not the whole company's. */
async function messagesOf(orgId: string, personId: string): Promise<Message[]> {
  const snap = await getFirestore().collection(`orgs/${orgId}/messages`).where("personId", "==", personId).get();
  return snap.docs.map((d) => d.data() as Message).filter((m) => typeof m.at === "string" && typeof m.body === "string");
}

/** The step's words, rewritten by the AI in the company's voice. Null when it can't, or what it wrote doesn't pass the checks. */
async function rewrite(orgId: string, s: AppState, t: ToSend): Promise<{ subject?: string; body: string } | null> {
  if (emulated()) return null;
  await takeAi(orgId);
  const p = s.people.find((x) => x.id === t.personId);
  const system = `You polish a message a small shared-housing company is about to send. Keep every fact, date, amount, link and {placeholder} exactly as written; change only the wording, to match the voice. Never add a promise, a fact or a link. Never say who would or wouldn't fit the house by any personal trait. Plain text, no markdown.${t.channel === "text" ? " Keep it under 300 characters." : ""}`;
  const user = `${voiceOf(automationSettings(s))}\nTo: ${p?.name ?? "them"}\nChannel: ${t.channel}\n${t.subject ? `Subject: ${t.subject}\n` : ""}Message:\n${t.body}`;
  const schema = { type: "object", properties: { subject: { type: "string" }, body: { type: "string" } }, required: ["body"] };
  const out = JSON.parse(await askAi(system, user, schema)) as { subject?: string; body?: string };
  const body = (out.body ?? "").trim();
  if (!body || draftFlags(`${out.subject ?? ""}\n${body}`, automationSettings(s)).length) return null;
  // Every link, amount and placeholder in the original must still be there.
  const keep = t.body.match(/https?:\/\/\S+|\$\s?\d[\d,.]*|\{[a-z_]+\}/g) ?? [];
  if (keep.some((k) => !body.includes(k))) return null;
  if (t.channel === "text" && body.length > 480) return null;
  return { body, ...(t.subject && out.subject?.trim() ? { subject: out.subject.trim().slice(0, 120) } : {}) };
}

// ---------- the AI's answers ----------

export const answerText = onDocumentCreated({ document: "orgs/{orgId}/messages/{id}", secrets: [TWILIO_CRED_KEY], maxInstances: 5, timeoutSeconds: 120, memory: "512MiB" }, async (event) => {
  const m = event.data?.data() as Rec | undefined;
  if (!m || m.dir !== "in" || m.channel !== "text" || typeof m.body !== "string") return;
  try { await answer(event.params.orgId, { id: event.params.id, personId: m.personId as string | undefined, channel: "text", text: m.body }); } catch (e) { logger.error("answerText failed", { orgId: event.params.orgId, error: String(e) }); }
});

export const answerEmail = onDocumentCreated({ document: "orgs/{orgId}/inboundEmails/{id}", secrets: [TWILIO_CRED_KEY], maxInstances: 5, timeoutSeconds: 120, memory: "512MiB" }, async (event) => {
  const m = event.data?.data() as Rec | undefined;
  if (!m || typeof m.text !== "string" || m.relay || (Array.isArray(m.alert) && m.alert.length)) return;
  try {
    await answer(event.params.orgId, { id: event.params.id, personId: m.personId as string | undefined, from: String(m.from ?? ""), channel: "email", text: m.text, subject: String(m.subject ?? ""), threadId: m.threadId as string | undefined });
  } catch (e) { logger.error("answerEmail failed", { orgId: event.params.orgId, error: String(e) }); }
});

type Inbound = { id: string; personId?: string; from?: string; channel: "text" | "email"; text: string; subject?: string; threadId?: string };

/** Reads what came in and answers: by itself when it's routine, or as a draft for a person. */
export async function answer(orgId: string, inb: Inbound): Promise<{ mode: string; toSendId?: string }> {
  const db = getFirestore();
  const now = new Date().toISOString();
  const tid = `ai-${inb.id}`;
  if ((await db.doc(`orgs/${orgId}/toSend/${tid}`).get()).exists) return { mode: "already" };
  const { state: s } = await loadState(orgId);
  const personId = inb.personId ?? (inb.from ? s.people.find((p) => p.email && p.email.toLowerCase() === inb.from!.toLowerCase())?.id : undefined);
  const route = routeInbound(s, personId, inb.text, now, inb.channel);
  if (route.mode === "skip") return { mode: "skip" };
  const p = s.people.find((x) => x.id === personId)!;

  let ai: AiReply | null = null;
  try {
    if (emulated()) ai = sampleReply(s, p, inb.text, now);
    else {
      await takeAi(orgId);
      ai = parseReply(await askAi(REPLY_SYSTEM, replyUserText(s, p, inb.text, inb.channel, now), REPLY_SCHEMA as unknown as Record<string, unknown>));
    }
  } catch (e) {
    logger.warn("AI answer unavailable", { orgId, error: String(e) });
  }
  const problems = ai ? replyProblems(s, p, ai.reply, inb.channel, now) : [];
  const canText = inb.channel === "email" || (!!p.textOk && !p.textOptOut);
  const auto = route.mode === "auto" && !!ai?.routine && !problems.length && canText;
  const note = auto ? "The AI answered a routine question."
    : !ai ? "The AI couldn't write this one. A person answers."
    : route.mode !== "auto" ? route.reason
    : !ai.routine ? `${ai.why || "It isn't a routine question."} A person checks the AI's answer.`
    : !canText ? "They haven't agreed to texts, so a person sends it."
    : `${problems[0]} A person checks the AI's answer.`;

  const house = s.houses.find((h) => h.rooms.some((r) => r.beds.some((b) => b.memberId === p.id))) ?? s.houses.find((h) => h.id === s.placements.find((x) => x.personId === p.id)?.houseId);
  const writes: Promise<unknown>[] = [];
  if (ai) {
    const item: ToSend = {
      id: tid, orgId, personId: p.id, ...(house ? { houseId: house.id } : {}), channel: inb.channel,
      ...(inb.channel === "email" ? { subject: /^re:/i.test(inb.subject ?? "") ? inb.subject : `Re: ${inb.subject || `your message to ${s.org.name}`}`, ...(okId(inb.threadId) ? { threadId: inb.threadId } : {}) } : {}),
      body: ai.reply, ai: true, replyTo: inb.id, flags: draftFlags(ai.reply, automationSettings(s)),
      ...(auto ? { auto: true } : {}), note, status: auto ? "queued" : "waiting", createdAt: now,
    };
    writes.push(db.doc(`orgs/${orgId}/toSend/${tid}`).create({ ...plain(item), _o: await topOrder(orgId, "toSend") }).catch(() => undefined));
  }
  if (route.urgent || !ai) {
    const task: Task = {
      id: `wft-${tid}`, orgId, title: `${route.urgent ? "Urgent: " : "Reply to "}${p.name} wrote: “${inb.text.replace(/\s+/g, " ").slice(0, 160)}”`, owner: route.urgent ? "House manager" : "VA",
      done: false, due: now.slice(0, 10), personId: p.id, ...(house ? { houseId: house.id } : {}), fromWorkflow: "AI answers", createdAt: now,
    };
    writes.push(db.doc(`orgs/${orgId}/tasks/${task.id}`).set({ ...plain(task), _o: await orderKey(orgId, "tasks", false) }));
  }
  await Promise.all(writes);
  if (auto) await deliver(orgId, tid, s).catch((e) => logger.warn("AI answer didn't send", { orgId, error: String(e) }));
  return { mode: auto ? "auto" : "draft", toSendId: ai ? tid : undefined };
}
