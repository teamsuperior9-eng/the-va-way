// Reaching a house owner from a lead: AI drafts, texts and calls through the company's own Twilio
// account, and emails with the company's postal address. Exported from index.ts.
//
//   draftOutreach     a draft text, email, call notes, listing message or follow-up (nudge, standby, negotiate) (Gemini). Never sent by the AI.
//   summarizeCall     rough call notes in; a summary, the owner's answer, the next step out (Gemini)
//
// Gemini runs on Vertex AI in this same Google Cloud project, signed in as the functions' own
// service account: there's no API key to keep, and it bills to the project's billing account. It
// needs the Vertex AI API turned on in the project (aiplatform.googleapis.com).
//   connectTwilio     an owner connects the company's own Twilio account and picks its number
//   disconnectTwilio  an owner disconnects it
//   sendText          one text to one person, sent by the team member who pressed Send
//   startCall         Twilio rings the team member's own phone, then connects the owner
//   twilioVoice       Twilio asks what to do when the team member answers (press 1 to connect)
//   twilioInbound     the webhook each company sets on its Twilio number: replies, STOP, START, HELP
//   emailOwner        an email to an owner, with the company's postal address and an unsubscribe line
//
// Firestore (firestore.rules):
//   twilioAccounts/{orgId}          the credentials, sealed with TWILIO_CRED_KEY. No rule allows it.
//   twilioNumbers/{+1...}           which company a number belongs to, for the webhook. No rule.
//   twilioCalls/{id}                a call waiting for the team member to press 1. No rule.
//   aiCounts/{orgId}                AI drafts and summaries today. No rule.
//   orgs/{orgId}/twilio/status      connected, the number, the webhook address. The team reads it.
//   orgs/{orgId}/twilio/counts      texts and calls today. The team reads it.
//   orgs/{orgId}/smsContacts/{+1…}  first text sent, opted out (STOP). The team reads it.
//   orgs/{orgId}/textSends/{toSendId}  a text from To send: "sending" before Twilio is asked, "sent"
//                                   after, so a retry never sends it twice. No rule.
// Only these functions write any of them. Texts and calls are also saved as messages (the Inbox
// thread) and activities on the lead, like everything else the team does.

import { createHash, randomBytes } from "node:crypto";
import { FieldValue, getFirestore, type DocumentReference, type Transaction } from "firebase-admin/firestore";
import { HttpsError, onCall, onRequest } from "firebase-functions/https";
import * as logger from "firebase-functions/logger";
import { defineSecret, defineString } from "firebase-functions/params";
import {
  AI_DAY_LIMIT, DRAFT_CHANNELS, DRAFT_SYSTEM, DRAFT_VIAS, INSTRUCTION_MAX, NEGOTIATE_DEFAULT, NEGOTIATE_MAX, isFollowUp, type DraftVia, NOTES_MAX, SUMMARY_SCHEMA, SUMMARY_SYSTEM, draftProblems, draftSchema, draftUserText, nameFix, parseDraft,
  parseSummary, sampleDraft, sampleSummary, summaryUserText, type DraftChannel, type DraftFacts, type DraftResult,
} from "./ai";
import { OWNER_EMAIL_BLOCKED, dayKey, mailProblem, ownerEmailFooter, validAddress, type TeamRole } from "./compose";
import { access, type BillingDoc } from "./plans";
import { MAYBE_TEXT, enrollmentAfterText, textAttempt, type TextSend } from "./send-checks";
import {
  CALL_DAY_LIMIT, OPTED_OUT_CODES, TEXT_DAY_LIMIT, TEXT_MAX, bridgeTwiml, candidateUrls, credKey, credsProblem, dialTwiml, emulatorKey, finalText, formFields, friendlyTwilio,
  helpReply, keyAuth, keywordOf, nextDayCount, prettyPhone, quietCheck, quietMessage, replyTwiml, samePhone, seal, stateOfAddress, textProblem, toE164, toNumbers, twilio,
  unseal, validSignature, xml, zonesFor, type Sealed, type TwilioCreds, type TwilioError, type TwilioNumber,
} from "./twilio";

const GEMINI_MODEL = defineString("GEMINI_MODEL", {
  default: "gemini-3.5-flash",
  description: "The Gemini model on Vertex AI for AI drafts and call summaries.",
});
const GEMINI_LOCATION = defineString("GEMINI_LOCATION", {
  default: "global",
  description: "The Vertex AI location Gemini is called in (global serves the newest models).",
});
const TWILIO_CRED_KEY = defineSecret("TWILIO_CRED_KEY");
const TWILIO_WEBHOOK_BASE = defineString("TWILIO_WEBHOOK_BASE", {
  default: "",
  description: "Where twilioInbound and twilioVoice are reached, e.g. https://us-central1-PROJECT.cloudfunctions.net. Empty: worked out from the project.",
});

const emulated = () => process.env.FUNCTIONS_EMULATOR === "true";
const okId = (x: unknown): x is string => typeof x === "string" && !!x && !x.includes("/") && x.length < 200;
const newId = (prefix: string) => `${prefix}-${randomBytes(6).toString("hex")}`;
const project = () => process.env.GCLOUD_PROJECT || process.env.GCP_PROJECT || "demo-cobunk";
/** The address of these functions, for the Twilio webhook and the call's "press 1" step. */
export function webhookBase() {
  const set = TWILIO_WEBHOOK_BASE.value().trim().replace(/\/+$/, "");
  if (set) return set;
  return emulated() ? `http://127.0.0.1:5101/${project()}/us-central1` : `https://us-central1-${project()}.cloudfunctions.net`;
}
/** Leaves out undefined fields (Firestore refuses them). */
const compact = <T extends Record<string, unknown>>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

type Member = { role?: TeamRole; name?: string; email?: string; phone?: string };

export async function teamMember(orgId: unknown, uid: string | undefined): Promise<Member & { uid: string }> {
  if (!uid) throw new HttpsError("unauthenticated", "Sign in again.");
  if (!okId(orgId)) throw new HttpsError("invalid-argument", "Which company?");
  const m = await getFirestore().doc(`orgs/${orgId}/members/${uid}`).get();
  if (!m.exists) throw new HttpsError("permission-denied", "Only people on the team can do that.");
  return { ...(m.data() as Member), uid };
}

async function ownerOnly(orgId: unknown, uid: string | undefined, what: string) {
  const me = await teamMember(orgId, uid);
  if (me.role !== "owner") throw new HttpsError("permission-denied", `Only an owner can ${what}.`);
  return me;
}

/** Sending stops when the free trial has ended without a plan, like every other change. */
async function mustBeWritable(orgId: string) {
  const db = getFirestore();
  const [org, sub] = await Promise.all([db.doc(`orgs/${orgId}`).get(), db.doc(`orgs/${orgId}/billing/subscription`).get()]);
  const t = org.get("trialStart") as { toMillis?: () => number } | undefined;
  const a = access(typeof t?.toMillis === "function" ? t.toMillis() : null, sub.data() as BillingDoc | undefined, Date.now());
  if (!a.writable) throw new HttpsError("failed-precondition", "The company's free trial has ended. An owner can choose a plan in Settings → Billing.");
  return org;
}

// ---------- the lead, the house and who to write to (read here, never taken from the app) ----------

type Rec = Record<string, unknown>;
export type PersonDoc = { id: string; name?: string; phone?: string; email?: string; unsubscribed?: boolean; textOptOut?: boolean; roles?: string[]; mailingAddress?: string };
export type HouseDoc = { id: string; address?: string; city?: string; state?: string; bedrooms?: number; bathrooms?: number; askingRent?: number; source?: string; ownerId?: string; listing?: { contactKind?: string; noAgent?: boolean }; ownerRecord?: { mailing?: string; personId?: string } };

async function leadContext(orgId: string, leadId: unknown, personId: unknown) {
  const db = getFirestore();
  let lead: Rec | undefined;
  if (leadId !== undefined && leadId !== null && leadId !== "") {
    if (!okId(leadId)) throw new HttpsError("invalid-argument", "Which lead?");
    lead = (await db.doc(`orgs/${orgId}/leads/${leadId}`).get()).data();
    if (!lead) throw new HttpsError("not-found", "That lead isn't in your records any more.");
  }
  const houseId = lead ? String(lead.houseId ?? "") : "";
  let house = houseId && okId(houseId) ? ((await db.doc(`orgs/${orgId}/houses/${houseId}`).get()).data() as HouseDoc | undefined) : undefined;
  // Who to reach: the lead's contact, or the owner on record when an agent listed the house.
  const allowed = new Set([lead?.personId, house?.ownerRecord?.personId].filter(okId));
  const pid = okId(personId) ? personId : okId(lead?.personId) ? (lead!.personId as string) : null;
  if (!pid || (lead && !allowed.has(pid))) throw new HttpsError("invalid-argument", "Who is this to?");
  const person = (await db.doc(`orgs/${orgId}/people/${pid}`).get()).data() as PersonDoc | undefined;
  if (!person) throw new HttpsError("not-found", "That person isn't in your records any more.");
  if (!house) {
    const q = await db.collection(`orgs/${orgId}/houses`).where("ownerId", "==", pid).limit(1).get();
    house = q.docs[0]?.data() as HouseDoc | undefined;
  }
  return { lead, house, person: { ...person, id: pid } };
}

const placeholder = (name?: string) => !name || name.startsWith("Owner of ") || /^unknown number/i.test(name);

function factsOf(orgName: string, senderName: string, house: HouseDoc | undefined, person: PersonDoc, today: string): DraftFacts {
  const kind = house?.listing?.contactKind;
  // An agent or office listed it, and this isn't the owner on record: write to them as the listing contact.
  const listingContact = (kind === "agent" || kind === "office") && house?.ownerRecord?.personId !== person.id;
  return {
    orgName,
    senderName,
    house: {
      address: house?.address ?? "",
      city: house?.city,
      state: house?.state,
      bedrooms: house?.bedrooms,
      bathrooms: house?.bathrooms,
      askingRent: house?.askingRent,
      source: house?.source,
      listedBy: house?.listing?.noAgent ? "none" : kind === "agent" ? "agent" : kind === "office" ? "office" : "unknown",
    },
    to: { name: placeholder(person.name) ? undefined : person.name, role: listingContact ? "listing contact" : "owner" },
    today,
  };
}

// ---------- AI ----------

/** Takes one AI request from today's allowance (aiCounts/{orgId}, which no one can read or write from the app). */
export async function takeAi(orgId: string) {
  const db = getFirestore();
  const ref = db.doc(`aiCounts/${orgId}`);
  const today = dayKey(new Date().toISOString());
  const n = await db.runTransaction(async (tx) => {
    const c = nextDayCount((await tx.get(ref)).data(), today, AI_DAY_LIMIT);
    if (c !== null) tx.set(ref, { day: today, count: c });
    return c;
  });
  if (n === null) throw new HttpsError("resource-exhausted", `Your company has used its ${AI_DAY_LIMIT} AI drafts for today. Write this one yourself, or try again tomorrow.`);
}

/** One request to Gemini on Vertex AI for a JSON answer in `schema`. */
export async function askAi(system: string, user: string, schema: Record<string, unknown>): Promise<string> {
  // Loaded here, not at the top: the SDK takes about a second to load, and every function in this
  // codebase pays the top-level load time when it starts (and the deploy has a 10s load limit).
  const { ApiError, FinishReason, GoogleGenAI, ThinkingLevel } = await import("@google/genai");
  const ai = new GoogleGenAI({ vertexai: true, project: project(), location: GEMINI_LOCATION.value() || "global", httpOptions: { timeout: 60_000 } });
  try {
    const res = await ai.models.generateContent({
      model: GEMINI_MODEL.value() || "gemini-3.5-flash",
      contents: [{ role: "user", parts: [{ text: user }] }],
      config: {
        systemInstruction: system,
        responseMimeType: "application/json",
        responseJsonSchema: schema,
        // Short drafts don't need deep thinking; low keeps it quick and cheap.
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        maxOutputTokens: 4000,
      },
    });
    if (res.promptFeedback?.blockReason) throw new HttpsError("failed-precondition", "The AI wouldn't write this one. Write it yourself.");
    const finish = res.candidates?.[0]?.finishReason;
    if (finish === FinishReason.SAFETY || finish === FinishReason.PROHIBITED_CONTENT || finish === FinishReason.BLOCKLIST) {
      throw new HttpsError("failed-precondition", "The AI wouldn't write this one. Write it yourself.");
    }
    if (finish === FinishReason.MAX_TOKENS) throw new HttpsError("unavailable", "The AI's answer ran long. Try again.");
    const text = res.text ?? "";
    if (!text.trim()) throw new HttpsError("unavailable", "The AI didn't answer. Try again.");
    return text;
  } catch (e) {
    if (e instanceof HttpsError) throw e;
    if (e instanceof ApiError && e.status === 429) throw new HttpsError("resource-exhausted", "The AI is busy. Try again in a minute.");
    if (e instanceof ApiError && (e.status === 401 || e.status === 403 || e.status === 404)) {
      // The Vertex AI API is off in the project, the service account lacks access, or the model name is wrong.
      logger.error("Gemini refused the request", { status: e.status, error: e.message });
      throw new HttpsError("unavailable", "AI drafts aren't working on this server right now. Write it yourself for now.");
    }
    logger.error("Gemini request failed", { error: String(e) });
    throw new HttpsError("unavailable", "The AI didn't answer. Try again in a minute.");
  }
}

function readDraft(channel: DraftChannel, raw: string, orgName: string, follow?: DraftFacts["followUp"]): { d: DraftResult; problems: string[] } {
  let d: DraftResult;
  try {
    d = parseDraft(channel, raw, follow?.via);
  } catch {
    return { d: { channel, body: "" }, problems: ["It didn't come back in the right shape."] };
  }
  if (channel !== "call") d = { ...d, ...nameFix(channel, d, orgName, follow?.via) };
  return { d, problems: draftProblems(channel, d, orgName, { via: follow?.via, amount: follow?.amount }) };
}

/** A follow-up's options from the app (how it goes out, which nudge, the amount to ask off), checked here. */
function followUpOf(ch: DraftChannel, data: Rec): DraftFacts["followUp"] {
  if (!isFollowUp(ch)) return undefined;
  const via = DRAFT_VIAS.includes(data.via as DraftVia) ? (data.via as DraftVia) : "text";
  const nudge: 1 | 2 | undefined = ch === "nudge" ? (data.nudge === 2 ? 2 : 1) : undefined;
  const n = Number(data.amount);
  const amount = ch === "negotiate" ? (Number.isFinite(n) && n >= 25 && n <= NEGOTIATE_MAX ? Math.round(n) : NEGOTIATE_DEFAULT) : undefined;
  const firstVia = typeof data.firstVia === "string" && /^[a-z -]{2,30}$/i.test(data.firstVia) ? data.firstVia : undefined;
  return compact({ via, nudge, amount, firstVia });
}

/** A draft for one owner. Nothing is sent: the team member edits it and presses Send themselves. */
export const draftOutreach = onCall({ maxInstances: 10, timeoutSeconds: 120 }, async (req) => {
  const { orgId, leadId, personId, channel, instruction, previous } = (req.data ?? {}) as Rec;
  const me = await teamMember(orgId, req.auth?.uid);
  if (!DRAFT_CHANNELS.includes(channel as DraftChannel)) throw new HttpsError("invalid-argument", "A text, an email, call notes, a listing message or a follow-up?");
  const ch = channel as DraftChannel;
  const ins = typeof instruction === "string" ? instruction.slice(0, INSTRUCTION_MAX) : undefined;
  const prev = typeof previous === "string" ? previous.slice(0, 2000) : undefined;
  const id = orgId as string;
  const [ctx, org] = await Promise.all([leadContext(id, leadId, personId), getFirestore().doc(`orgs/${id}`).get()]);
  const follow = followUpOf(ch, req.data as Rec);
  const facts: DraftFacts = { ...factsOf(String(org.data()?.name ?? ""), String(me.name ?? ""), ctx.house, ctx.person, dayKey(new Date().toISOString())), ...(follow ? { followUp: follow } : {}) };

  if (emulated()) return { draft: sampleDraft(facts, ch, ins), sample: true };
  await takeAi(id);
  const user = draftUserText(facts, ch, { instruction: ins, previous: prev });
  let r = readDraft(ch, await askAi(DRAFT_SYSTEM, user, draftSchema(ch, follow?.via)), facts.orgName, follow);
  if (r.problems.length) {
    // Once more, saying what was wrong. The check runs again on the new draft.
    const fix = `${draftUserText(facts, ch, { instruction: ins, previous: r.d.body })}\n\nCoBunk's checks found problems with the current draft. Rewrite it to fix them:\n${r.problems.map((p) => `- ${p}`).join("\n")}`;
    r = readDraft(ch, await askAi(DRAFT_SYSTEM, fix, draftSchema(ch, follow?.via)), facts.orgName, follow);
    if (r.problems.length) {
      logger.warn("Draft failed the checks twice", { orgId: id, channel: ch, problems: r.problems });
      throw new HttpsError("failed-precondition", `The AI's draft didn't pass CoBunk's checks (${r.problems[0].replace(/\.$/, "")}). Try again, or write it yourself.`);
    }
  }
  return { draft: r.d, sample: false };
});

/** Rough call notes in; a summary, the owner's answer, the next step and whether another house is coming out. */
export const summarizeCall = onCall({ maxInstances: 10, timeoutSeconds: 120 }, async (req) => {
  const { orgId, leadId, personId, notes } = (req.data ?? {}) as Rec;
  await teamMember(orgId, req.auth?.uid);
  if (typeof notes !== "string" || notes.trim().length < 3) throw new HttpsError("invalid-argument", "Type a few notes from the call first.");
  if (notes.length > NOTES_MAX) throw new HttpsError("invalid-argument", `Keep the notes under ${NOTES_MAX} characters.`);
  const id = orgId as string;
  const [ctx, org] = await Promise.all([leadContext(id, leadId, personId), getFirestore().doc(`orgs/${id}`).get()]);
  const today = dayKey(new Date().toISOString());
  const facts = factsOf(String(org.data()?.name ?? ""), "", ctx.house, ctx.person, today);
  if (emulated()) return { summary: sampleSummary(notes, today), sample: true };
  await takeAi(id);
  try {
    return { summary: parseSummary(await askAi(SUMMARY_SYSTEM, summaryUserText(facts, notes), SUMMARY_SCHEMA)), sample: false };
  } catch (e) {
    if (e instanceof HttpsError) throw e;
    throw new HttpsError("unavailable", "The summary didn't come back right. Try again.");
  }
});

// ---------- Twilio: connecting the company's own account ----------

function sealKey(): Buffer {
  if (emulated()) return emulatorKey();
  try {
    return credKey(TWILIO_CRED_KEY.value());
  } catch {
    logger.error("TWILIO_CRED_KEY is missing or not 32 bytes");
    throw new HttpsError("failed-precondition", "Texting and calling aren't set up on this CoBunk server yet.");
  }
}

type AccountDoc = { sealed: Sealed; phone: string; phoneSid: string; connectedBy: string; connectedAt: string; test?: boolean };
type Twilio = { creds: TwilioCreds; phone: string; test: boolean };

async function loadTwilio(orgId: string): Promise<Twilio> {
  const d = (await getFirestore().doc(`twilioAccounts/${orgId}`).get()).data() as AccountDoc | undefined;
  if (!d) throw new HttpsError("failed-precondition", "Twilio isn't connected. An owner can connect it in Settings → Integrations.");
  return { creds: unseal<TwilioCreds>(sealKey(), d.sealed, orgId), phone: d.phone, test: !!d.test || emulated() };
}

const TEST_NUMBER: TwilioNumber = { phone: "+15005550006", sid: `PN${"0".repeat(32)}`, name: "Twilio test number", sms: true, voice: true };

/** An owner pastes the account's SID, an API key and the Auth Token, then picks the number. */
export const connectTwilio = onCall({ secrets: [TWILIO_CRED_KEY], maxInstances: 5, timeoutSeconds: 30 }, async (req) => {
  const { orgId, accountSid, keySid, keySecret, authToken, phone } = (req.data ?? {}) as Rec;
  const me = await ownerOnly(orgId, req.auth?.uid, "connect the company's Twilio account");
  const id = orgId as string;
  const creds: TwilioCreds = { accountSid: String(accountSid ?? "").trim(), keySid: String(keySid ?? "").trim(), keySecret: String(keySecret ?? "").trim(), authToken: String(authToken ?? "").trim() };
  const problem = credsProblem(creds);
  if (problem) throw new HttpsError("invalid-argument", problem);

  let numbers: TwilioNumber[];
  if (emulated()) numbers = [TEST_NUMBER];
  else {
    try {
      await twilio(creds.accountSid, keyAuth(creds), "GET", ".json");
    } catch (e) {
      logger.warn("Twilio API key refused", { orgId: id, status: (e as TwilioError).status });
      throw new HttpsError("invalid-argument", "Twilio didn't accept that Account SID and API key. Check you copied the key's SID and secret from the same account.");
    }
    try {
      await twilio(creds.accountSid, { user: creds.accountSid, pass: creds.authToken }, "GET", ".json");
    } catch {
      throw new HttpsError("invalid-argument", "Twilio didn't accept that Auth Token. Copy it again from the Twilio Console's home page.");
    }
    numbers = toNumbers(await twilio(creds.accountSid, keyAuth(creds), "GET", "/IncomingPhoneNumbers.json", { PageSize: "100" }).catch(() => ({})));
  }
  if (!numbers.length) throw new HttpsError("failed-precondition", "This Twilio account has no phone numbers yet. Buy one in the Twilio Console, then connect again.");
  const list = numbers.map((n) => ({ phone: n.phone, name: n.name, sms: n.sms, voice: n.voice }));
  const pick = toE164(typeof phone === "string" ? phone : "");
  if (!pick) return { saved: false, numbers: list };
  const chosen = numbers.find((n) => n.phone === pick);
  if (!chosen) throw new HttpsError("invalid-argument", "Pick one of the account's own numbers.");

  const db = getFirestore();
  const now = new Date().toISOString();
  const accountRef = db.doc(`twilioAccounts/${id}`);
  const indexRef = db.doc(`twilioNumbers/${pick}`);
  const webhookUrl = `${webhookBase()}/twilioInbound`;
  await db.runTransaction(async (tx) => {
    const [idx, cur] = await Promise.all([tx.get(indexRef), tx.get(accountRef)]);
    if (idx.exists && idx.get("orgId") !== id) throw new HttpsError("already-exists", "That number is connected to another company on CoBunk.");
    const old = cur.get("phone") as string | undefined;
    if (old && old !== pick) tx.delete(db.doc(`twilioNumbers/${old}`));
    tx.set(indexRef, { orgId: id });
    const doc: AccountDoc = { sealed: seal(sealKey(), creds, id), phone: pick, phoneSid: chosen.sid, connectedBy: me.uid, connectedAt: now, ...(emulated() ? { test: true } : {}) };
    tx.set(accountRef, doc);
    tx.set(db.doc(`orgs/${id}/twilio/status`), compact({ connected: true, phone: pick, connectedAt: now, connectedBy: String(me.name ?? ""), accountEnd: creds.accountSid.slice(-4), webhookUrl, test: emulated() ? true : undefined }));
  });
  return { saved: true, phone: pick, webhookUrl, numbers: list };
});

export const disconnectTwilio = onCall({ maxInstances: 5, timeoutSeconds: 30 }, async (req) => {
  const { orgId } = (req.data ?? {}) as Rec;
  await ownerOnly(orgId, req.auth?.uid, "disconnect the company's Twilio account");
  const db = getFirestore();
  const id = orgId as string;
  await db.runTransaction(async (tx) => {
    const cur = await tx.get(db.doc(`twilioAccounts/${id}`));
    const phone = cur.get("phone") as string | undefined;
    if (phone) {
      const idx = await tx.get(db.doc(`twilioNumbers/${phone}`));
      if (idx.get("orgId") === id) tx.delete(idx.ref);
    }
    tx.delete(cur.ref);
    tx.set(db.doc(`orgs/${id}/twilio/status`), { connected: false, disconnectedAt: new Date().toISOString() });
  });
  return { ok: true };
});

// ---------- texts and calls ----------

/** Where the person may be, for quiet hours: the house's state, the owner's mailing address and the area code. */
function quietFor(house: HouseDoc | undefined, person: PersonDoc, phone: string) {
  return quietCheck(new Date(), zonesFor({ state: [house?.state, stateOfAddress(house?.ownerRecord?.mailing), stateOfAddress(person.mailingAddress)], phone }).zones);
}

const firstOf = (name?: string) => (name ?? "").split(" ")[0] || "them";
const short = (s: string, n = 80) => (s.length > n ? `${s.slice(0, n)}…` : s);

/** The Inbox message and the lead's activity, saved the same way the app saves its own records. */
function logRecords(tx: Transaction | null, orgId: string, m: { personId: string; houseId?: string; channel: "text" | "email" | "call"; dir: "in" | "out"; body: string; subject?: string; via: "sent" | "received"; twilioSid?: string; mailId?: string; simulated?: boolean; read: boolean; id?: string; template?: string; toSendId?: string }, a?: { kind: "text" | "email" | "call" | "note"; text: string }) {
  const db = getFirestore();
  const at = new Date().toISOString();
  const writes: [DocumentReference, Rec][] = [];
  if (m.channel !== "call") {
    const id = m.id ?? newId("msg");
    writes.push([db.doc(`orgs/${orgId}/messages/${id}`), compact({ id, orgId, personId: m.personId, channel: m.channel, dir: m.dir, at, subject: m.subject, body: m.body, houseId: m.houseId, read: m.read, via: m.via, twilioSid: m.twilioSid, mailId: m.mailId, simulated: m.simulated ? true : undefined, template: m.template, toSendId: m.toSendId, _o: Date.now() })]);
  }
  if (a) {
    const id = newId("a");
    // Activities are newest first in the app: a smaller order key puts this one at the top.
    writes.push([db.doc(`orgs/${orgId}/activities/${id}`), compact({ id, orgId, at, kind: a.kind, text: a.text, personId: m.personId, houseId: m.houseId, _o: -Date.now() })]);
  }
  if (tx) writes.forEach(([r, d]) => tx.set(r, d));
  else return Promise.all(writes.map(([r, d]) => r.set(d)));
}

/** Marks a number opted out (or back in), on the server's own list and on the person records with that number. */
async function setOptOut(orgId: string, phone: string, out: boolean, personId?: string) {
  const db = getFirestore();
  const now = new Date().toISOString();
  await db.doc(`orgs/${orgId}/smsContacts/${phone}`).set(compact({ phone, optedOut: out, optedOutAt: out ? now : undefined, optedInAt: out ? undefined : now, personId }), { merge: true });
  const people = await db.collection(`orgs/${orgId}/people`).select("phone").get();
  await Promise.all(people.docs.filter((d) => samePhone(d.get("phone"), phone)).map((d) => d.ref.update({ textOptOut: out })));
}

type Counts = { day?: string; texts?: number; calls?: number };

/** One text to one person, written and sent by the team member who pressed Send. */
export const sendText = onCall({ secrets: [TWILIO_CRED_KEY], maxInstances: 10, timeoutSeconds: 30 }, async (req) => {
  const { orgId, personId, leadId, body, template } = (req.data ?? {}) as Rec;
  const me = await teamMember(orgId, req.auth?.uid);
  const id = orgId as string;
  if (typeof body !== "string" || !body.trim()) throw new HttpsError("invalid-argument", "Write the text first.");
  if (body.length > TEXT_MAX) throw new HttpsError("invalid-argument", `Keep the text under ${TEXT_MAX} characters.`);
  const { house, person } = await leadContext(id, leadId, personId);
  // Which message template it came from, so automations don't send the same one again.
  const tpl = typeof template === "string" && /^[a-z0-9-]{1,60}$/.test(template) ? template : undefined;
  return deliverText(id, person, house, body, `sent from CoBunk by ${firstOf(me.name)}`, tpl);
});

/**
 * One text to one person, through the company's own Twilio number: the same checks whether a
 * person pressed Send or an automation sent it (STOP, quiet hours, the daily limit). `by` says
 * who sent it, for the activity on their record.
 */
export async function deliverText(id: string, person: PersonDoc, house: HouseDoc | undefined, body: string, by: string, template?: string, from?: { toSendId: string; retry?: boolean }) {
  const org = await mustBeWritable(id);
  const orgName = String(org.data()?.name ?? "");
  // A message from To send has a record of its own (textSends/{toSendId}), written before Twilio is
  // asked and marked sent after: one that went is never sent again; one that may have gone waits for a person.
  const sendRef = from && okId(from.toSendId) ? getFirestore().doc(`orgs/${id}/textSends/${from.toSendId}`) : null;
  if (sendRef) {
    const was = (await sendRef.get()).data() as TextSend | undefined;
    if (textAttempt(was, !!from?.retry) === "went") return textWent(id, person, house, was!, from!.toSendId);
  }
  const tw = await loadTwilio(id);
  const phone = toE164(person.phone);
  if (!phone) throw new HttpsError("failed-precondition", "There's no mobile number on their record.");
  if (person.textOptOut) throw new HttpsError("failed-precondition", "They opted out of texts (they texted STOP). CoBunk won't text them.");
  if (person.unsubscribed) throw new HttpsError("failed-precondition", "They asked you to stop contacting them. CoBunk won't text them.");
  const q = quietFor(house, person, phone);
  if (!q.ok) throw new HttpsError("failed-precondition", quietMessage(q) ?? "It's outside 8am-9pm where they are.");

  const db = getFirestore();
  const countsRef = db.doc(`orgs/${id}/twilio/counts`);
  const contactRef = db.doc(`orgs/${id}/smsContacts/${phone}`);
  const today = dayKey(new Date().toISOString());
  type Claim = { blocked: string; limit?: boolean } | { went: TextSend } | { n: number; first: boolean };
  const claim = await db.runTransaction(async (tx): Promise<Claim> => {
    const [c, contact, sent] = await Promise.all([tx.get(countsRef), tx.get(contactRef), sendRef ? tx.get(sendRef) : null]);
    const was = sent?.data() as TextSend | undefined;
    const attempt = textAttempt(was, !!from?.retry);
    if (attempt === "went") return { went: was! };
    if (attempt === "unknown") return { blocked: MAYBE_TEXT };
    if (contact.get("optedOut") === true) return { blocked: "They opted out of texts (they texted STOP). CoBunk won't text them." };
    const cur = (c.data() ?? {}) as Counts;
    const n = nextDayCount({ day: cur.day, count: cur.texts }, today, TEXT_DAY_LIMIT);
    if (n === null) return { blocked: `Your company has sent its ${TEXT_DAY_LIMIT} texts for today. They start again tomorrow.`, limit: true };
    tx.set(countsRef, { day: today, texts: n, calls: cur.day === today ? cur.calls ?? 0 : 0 });
    if (sendRef) tx.set(sendRef, { status: "sending", personId: person.id, at: new Date().toISOString() } satisfies TextSend);
    return { n, first: !contact.get("firstTextAt") };
  });
  if ("went" in claim) return textWent(id, person, house, claim.went, from!.toSendId);
  if ("blocked" in claim) throw new HttpsError(claim.limit ? "resource-exhausted" : "failed-precondition", claim.blocked);
  // It didn't go: the day's count back, and this message's record gone, so it can be tried again.
  // `maybe`: Twilio never answered, so it may have gone: the record stays, and a person decides.
  const refund = async (maybe = false) => {
    await db.runTransaction(async (tx) => {
      const cur = ((await tx.get(countsRef)).data() ?? {}) as Counts;
      if (cur.day === today && (cur.texts ?? 0) > 0) tx.set(countsRef, { ...cur, texts: (cur.texts ?? 1) - 1 });
    });
    if (sendRef && !maybe) await sendRef.delete();
  };

  const text = finalText(body, orgName, claim.first);
  const bad = textProblem(text);
  if (bad) { await refund(); throw new HttpsError("invalid-argument", bad); }
  let sid = "";
  if (tw.test) logger.info("Text not sent (Twilio test mode or the emulator)", { orgId: id, to: phone, text });
  else {
    try {
      sid = String((await twilio<{ sid: string }>(tw.creds.accountSid, keyAuth(tw.creds), "POST", "/Messages.json", { To: phone, From: tw.phone, Body: text })).sid ?? "");
    } catch (e) {
      // Twilio said no (4xx): it didn't go. No answer, or Twilio's own trouble (5xx): it may have.
      const status = (e as TwilioError).status;
      const answered = typeof status === "number" && status < 500;
      await refund(!answered);
      const code = (e as TwilioError).code;
      if (code && OPTED_OUT_CODES.includes(code)) await setOptOut(id, phone, true, person.id);
      logger.warn("Text failed", { orgId: id, code, status: (e as TwilioError).status });
      throw new HttpsError("failed-precondition", sendRef && !answered ? MAYBE_TEXT : friendlyTwilio(e));
    }
  }
  const now = new Date().toISOString();
  // First, so a retry never sends it twice even if what follows fails.
  if (sendRef) await sendRef.set(compact({ status: "sent" as const, personId: person.id, at: now, sid: sid || undefined, body: text, simulated: tw.test ? true : undefined }));
  await contactRef.set(compact({ phone, personId: person.id, firstTextAt: claim.first ? now : undefined, lastTextAt: now }), { merge: true });
  await logRecords(null, id, { id: sendRef ? outMessageId(from!.toSendId) : undefined, personId: person.id, houseId: house?.id, channel: "text", dir: "out", body: text, via: "sent", twilioSid: sid || undefined, simulated: tw.test, read: true, template, toSendId: sendRef ? from!.toSendId : undefined },
    { kind: "text", text: `Text to ${person.name ?? "the owner"} (${by}${tw.test ? ", test mode: not delivered" : ""}): ${short(text)}` });
  return { sent: true, already: false, body: text, first: claim.first, test: tw.test, sentToday: claim.n, limit: TEXT_DAY_LIMIT, sid };
}

/** The Inbox message for a text sent from To send: one per message, so logging it again changes nothing. */
const outMessageId = (toSendId: string) => `msg-out-${createHash("sha1").update(toSendId).digest("hex").slice(0, 24)}`;

/**
 * An email from To send (a workflow, an AI answer, or a person pressing Send) in the Message center,
 * like texts: one message per To send item, so logging it again changes nothing. With the To send
 * id, so it never counts as your team's own message and never pauses their automations.
 */
export async function logSentEmail(orgId: string, m: { toSendId: string; personId: string; houseId?: string; subject?: string; body: string; template?: string; by: string; name?: string }) {
  const ref = getFirestore().doc(`orgs/${orgId}/messages/${outMessageId(m.toSendId)}`);
  if ((await ref.get()).exists) return;
  await logRecords(null, orgId, { id: ref.id, personId: m.personId, houseId: m.houseId, channel: "email", dir: "out", subject: m.subject, body: m.body, via: "sent", read: true, template: m.template, toSendId: m.toSendId },
    { kind: "email", text: `Email to ${m.name ?? "a contact"} (${m.by}): ${short(m.subject || m.body)}` });
}

/** A text from To send that went on an earlier try: not sent again. Its Inbox message is added if that's what failed. */
async function textWent(orgId: string, person: PersonDoc, house: HouseDoc | undefined, was: TextSend, toSendId: string) {
  const msgRef = getFirestore().doc(`orgs/${orgId}/messages/${outMessageId(toSendId)}`);
  if (was.body && !(await msgRef.get()).exists) {
    await logRecords(null, orgId, { id: msgRef.id, personId: person.id, houseId: house?.id, channel: "text", dir: "out", body: was.body, via: "sent", twilioSid: was.sid, simulated: was.simulated, read: true, toSendId });
  }
  return { sent: true, already: true, body: was.body ?? "", sid: was.sid ?? "" };
}

/**
 * An alert texted to someone on the team (alerts-send.ts), from the company's Twilio number. It counts
 * toward the day's texts like any other; nothing goes in a Contact's thread. `test`: not delivered.
 */
export async function textTeam(orgId: string, to: string | undefined, body: string): Promise<{ test: boolean }> {
  const tw = await loadTwilio(orgId);
  const phone = toE164(to);
  if (!phone) throw new HttpsError("failed-precondition", "No mobile number in Settings › Team.");
  const db = getFirestore();
  const countsRef = db.doc(`orgs/${orgId}/twilio/counts`);
  const today = dayKey(new Date().toISOString());
  const ok = await db.runTransaction(async (tx) => {
    const cur = ((await tx.get(countsRef)).data() ?? {}) as Counts;
    const n = nextDayCount({ day: cur.day, count: cur.texts }, today, TEXT_DAY_LIMIT);
    if (n === null) return false;
    tx.set(countsRef, { day: today, texts: n, calls: cur.day === today ? cur.calls ?? 0 : 0 });
    return true;
  });
  if (!ok) throw new HttpsError("resource-exhausted", `Your company has sent its ${TEXT_DAY_LIMIT} texts for today.`);
  const text = body.slice(0, TEXT_MAX);
  if (tw.test) { logger.info("Alert text not sent (Twilio test mode or the emulator)", { orgId, to: phone }); return { test: true }; }
  try {
    await twilio(tw.creds.accountSid, keyAuth(tw.creds), "POST", "/Messages.json", { To: phone, From: tw.phone, Body: text });
  } catch (e) {
    throw new HttpsError("failed-precondition", friendlyTwilio(e));
  }
  return { test: false };
}

/**
 * A call made by a person. Twilio rings the team member's own phone first; when they press 1, it
 * connects the owner, showing the company's number. No AI voice talks to the owner; not recorded.
 */
export const startCall = onCall({ secrets: [TWILIO_CRED_KEY], maxInstances: 10, timeoutSeconds: 30 }, async (req) => {
  const { orgId, personId, leadId } = (req.data ?? {}) as Rec;
  const me = await teamMember(orgId, req.auth?.uid);
  const id = orgId as string;
  await mustBeWritable(id);
  const myPhone = toE164(me.phone);
  if (!myPhone) throw new HttpsError("failed-precondition", "Add your own phone number first. Twilio rings it, then connects you.");
  const tw = await loadTwilio(id);
  const { lead, house, person } = await leadContext(id, leadId, personId);
  const phone = toE164(person.phone);
  if (!phone) throw new HttpsError("failed-precondition", "There's no phone number on their record.");
  if (samePhone(phone, myPhone)) throw new HttpsError("invalid-argument", "That's your own number.");
  if (person.unsubscribed) throw new HttpsError("failed-precondition", "They asked you to stop contacting them.");
  const q = quietFor(house, person, phone);
  if (!q.ok) throw new HttpsError("failed-precondition", quietMessage(q) ?? "It's outside 8am-9pm where they are.");

  const db = getFirestore();
  const countsRef = db.doc(`orgs/${id}/twilio/counts`);
  const today = dayKey(new Date().toISOString());
  const ok = await db.runTransaction(async (tx) => {
    const cur = ((await tx.get(countsRef)).data() ?? {}) as Counts;
    const n = nextDayCount({ day: cur.day, count: cur.calls }, today, CALL_DAY_LIMIT);
    if (n === null) return false;
    tx.set(countsRef, { day: today, calls: n, texts: cur.day === today ? cur.texts ?? 0 : 0 });
    return true;
  });
  if (!ok) throw new HttpsError("resource-exhausted", `Your company has started ${CALL_DAY_LIMIT} calls through CoBunk today. Call from your own phone, or try again tomorrow.`);

  const callRef = db.collection("twilioCalls").doc();
  if (!tw.test) {
    await callRef.set({ orgId: id, to: phone, callerId: tw.phone, personId: person.id, by: me.uid, createdAt: new Date().toISOString() });
    try {
      const twiml = bridgeTwiml({ ownerName: person.name ?? "", action: `${webhookBase()}/twilioVoice?c=${callRef.id}` });
      const call = await twilio<{ sid: string }>(tw.creds.accountSid, keyAuth(tw.creds), "POST", "/Calls.json", { To: myPhone, From: tw.phone, Twiml: twiml, Timeout: "25" });
      await callRef.update({ sid: String(call.sid ?? "") });
    } catch (e) {
      await callRef.delete();
      logger.warn("Call failed", { orgId: id, code: (e as TwilioError).code, status: (e as TwilioError).status });
      throw new HttpsError("failed-precondition", friendlyTwilio(e));
    }
  } else logger.info("Call not placed (Twilio test mode or the emulator)", { orgId: id, to: phone });
  // The call counts on the lead, like a call logged by hand.
  if (lead && okId(leadId)) await getFirestore().doc(`orgs/${id}/leads/${leadId}`).update({ attempts: FieldValue.increment(1), lastCallAt: new Date().toISOString() });
  await logRecords(null, id, { personId: person.id, houseId: house?.id, channel: "call", dir: "out", body: "", via: "sent", read: true },
    { kind: "call", text: `Called ${person.name ?? "the owner"} through CoBunk (${firstOf(me.name)}'s phone rang first${tw.test ? "; test mode: no call placed" : ""}).` });
  return { started: true, test: tw.test, ringing: prettyPhone(myPhone) };
});

/** The URLs Twilio may have signed: the configured address, and what this request says it was. */
function signedUrls(req: { get(n: string): string | undefined; originalUrl: string }, fn: string, query: string) {
  const host = req.get("x-forwarded-host") ?? req.get("host") ?? "";
  return [...candidateUrls([webhookBase(), host ? `https://${host}` : ""], fn, query), ...(host ? [`https://${host}${req.originalUrl}`] : [])];
}

const twiml = (res: { type(t: string): { send(b: string): void } }, body: string) => res.type("text/xml").send(body);

/** The team member answered: on 1, connect the owner. Only for calls startCall made, within 15 minutes, once. */
export const twilioVoice = onRequest({ secrets: [TWILIO_CRED_KEY], maxInstances: 10, timeoutSeconds: 20 }, async (req, res) => {
  const hang = (say: string) => twiml(res, `<?xml version="1.0" encoding="UTF-8"?><Response><Say>${xml(say)}</Say><Hangup/></Response>`);
  if (req.method !== "POST") { res.status(405).send("POST only"); return; }
  const c = String(req.query.c ?? "");
  if (!okId(c)) { res.status(400).send("Bad request"); return; }
  const db = getFirestore();
  const ref = db.doc(`twilioCalls/${c}`);
  const call = (await ref.get()).data() as { orgId: string; to: string; callerId: string; createdAt: string; usedAt?: string } | undefined;
  if (!call) { hang("This call has ended."); return; }
  let tw: Twilio;
  try { tw = await loadTwilio(call.orgId); } catch { res.status(403).send("Not connected"); return; }
  const fields = formFields(req.body);
  if (!validSignature(tw.creds.authToken, req.get("x-twilio-signature"), signedUrls(req, "twilioVoice", `c=${c}`), fields) || fields.AccountSid !== tw.creds.accountSid) {
    logger.warn("twilioVoice: bad signature", { orgId: call.orgId });
    res.status(403).send("Bad signature");
    return;
  }
  if (call.usedAt || Date.now() - Date.parse(call.createdAt) > 15 * 60_000) { hang("This call has ended."); return; }
  if (fields.Digits !== "1") { await ref.delete(); hang("Call cancelled."); return; }
  await ref.update({ usedAt: new Date().toISOString() });
  twiml(res, dialTwiml({ to: call.to, callerId: call.callerId }));
});

/**
 * A text came in: every campaign they're in stops ("replied"), or for STOP, "unsubscribed" (the
 * server's copy of ops-grow stopOnReply and setUnsubscribed). Only active ones change, so it's safe to repeat.
 */
async function stopCampaigns(orgId: string, personId: string, stop: boolean) {
  const db = getFirestore();
  const mine = await db.collection(`orgs/${orgId}/enrollments`).where("personId", "==", personId).get();
  const batch = db.batch();
  let n = 0;
  for (const d of mine.docs) {
    const next = enrollmentAfterText(String(d.get("status") ?? ""), stop);
    if (!next) continue;
    batch.update(d.ref, { status: next, nextOn: FieldValue.delete() });
    n++;
  }
  if (n) await batch.commit();
}

/** The webhook on each company's Twilio number: a reply, or STOP / START / HELP. */
export const twilioInbound = onRequest({ secrets: [TWILIO_CRED_KEY], maxInstances: 10, timeoutSeconds: 30 }, async (req, res) => {
  if (req.method !== "POST") { res.status(405).send("POST only"); return; }
  const fields = formFields(req.body);
  const to = toE164(fields.To);
  const from = toE164(fields.From);
  if (!to || !from) { res.status(400).send("Bad request"); return; }
  const db = getFirestore();
  const orgId = (await db.doc(`twilioNumbers/${to}`).get()).get("orgId") as string | undefined;
  if (!okId(orgId)) { res.status(404).send("Unknown number"); return; }
  let tw: Twilio;
  try { tw = await loadTwilio(orgId); } catch { res.status(403).send("Not connected"); return; }
  const query = req.originalUrl.includes("?") ? req.originalUrl.slice(req.originalUrl.indexOf("?") + 1) : "";
  if (!validSignature(tw.creds.authToken, req.get("x-twilio-signature"), signedUrls(req, "twilioInbound", query), fields) || fields.AccountSid !== tw.creds.accountSid) {
    logger.warn("twilioInbound: bad signature", { orgId });
    res.status(403).send("Bad signature");
    return;
  }
  try {
    const body = String(fields.Body ?? "").slice(0, 1600);
    const kw = keywordOf(body);
    const org = await db.doc(`orgs/${orgId}`).get();
    const orgName = String(org.data()?.name ?? "");
    const contact = await db.doc(`orgs/${orgId}/smsContacts/${from}`).get();

    // Who it's from: the person CoBunk last texted at this number, or anyone with it on their record.
    let personId = contact.get("personId") as string | undefined;
    let name = "";
    if (personId) {
      const p = await db.doc(`orgs/${orgId}/people/${personId}`).get();
      if (p.exists) name = String(p.get("name") ?? "");
      else personId = undefined;
    }
    if (!personId) {
      const people = await db.collection(`orgs/${orgId}/people`).select("phone", "name").get();
      const hit = people.docs.find((d) => samePhone(d.get("phone"), from));
      if (hit) { personId = hit.id; name = String(hit.get("name") ?? ""); }
    }
    if (!personId) {
      personId = newId("p");
      name = `Unknown number ${prettyPhone(from)}`;
      await db.doc(`orgs/${orgId}/people/${personId}`).set({ id: personId, orgId, name, phone: prettyPhone(from), textOk: false, roles: [], notes: "Texted the company's number. Not matched to anyone yet.", createdAt: new Date().toISOString(), _o: Date.now() });
    }
    if (kw === "stop") await setOptOut(orgId, from, true, personId);
    if (kw === "start") await setOptOut(orgId, from, false, personId);
    const lead = await db.collection(`orgs/${orgId}/leads`).where("personId", "==", personId).limit(1).get();
    const houseId = lead.docs[0]?.get("houseId") as string | undefined;
    const sid = okId(fields.MessageSid) ? fields.MessageSid : newId("in");
    // The message id comes from Twilio's, so a retried webhook doesn't add it twice.
    const msgRef = db.doc(`orgs/${orgId}/messages/msg-${sid}`);
    if (!(await msgRef.get()).exists) {
      await db.runTransaction(async (tx) => {
        logRecords(tx, orgId, { id: `msg-${sid}`, personId: personId!, houseId, channel: "text", dir: "in", body, via: "received", twilioSid: sid, read: false },
          kw === "stop" ? { kind: "note", text: `${name || "They"} texted ${body.trim().toUpperCase().slice(0, 20)}: no more texts to ${prettyPhone(from)}.` }
          : kw === "start" ? { kind: "note", text: `${name || "They"} texted START: texts to ${prettyPhone(from)} are back on.` } : undefined);
      });
    }
    // They wrote back, so their campaigns stop (STOP: for good), the same as when the app logs a reply.
    // Every time, so a retried webhook finishes what a failed one started.
    await stopCampaigns(orgId, personId, kw === "stop");
    // STOP and START: Twilio sends its own confirmation, so nothing is added here.
    twiml(res, replyTwiml(kw === "help" ? helpReply(orgName) : undefined));
  } catch (e) {
    logger.error("twilioInbound failed", { orgId, error: String(e) });
    res.status(500).send("Try again");
  }
});

// ---------- email to an owner ----------

/**
 * An email to an owner from the contact panel. The server adds the company's postal address and
 * an unsubscribe line (CAN-SPAM) and won't email someone who unsubscribed; then it goes out like any
 * other email (orgs/{orgId}/outbox, sent by sendMail, counted against the daily email limit).
 */
export const emailOwner = onCall({ maxInstances: 10, timeoutSeconds: 30 }, async (req) => {
  const { orgId, personId, leadId, subject, text } = (req.data ?? {}) as Rec;
  const me = await teamMember(orgId, req.auth?.uid);
  const id = orgId as string;
  const s = typeof subject === "string" ? subject : "";
  const t = typeof text === "string" ? text : "";
  const problem = mailProblem({ subject: s, text: t });
  if (problem) throw new HttpsError("invalid-argument", problem);
  const org = await mustBeWritable(id);
  const db = getFirestore();
  const [{ house, person }, meta] = await Promise.all([leadContext(id, leadId, personId), db.doc(`orgs/${id}/meta/settings`).get()]);
  if (!validAddress(String(person.email ?? "").trim().toLowerCase())) throw new HttpsError("failed-precondition", "There's no email address on their record.");
  if (person.unsubscribed) throw new HttpsError("failed-precondition", OWNER_EMAIL_BLOCKED.unsubscribed);
  const address = String((meta.data()?.settings as { outreach?: { mailingAddress?: string } } | undefined)?.outreach?.mailingAddress ?? "").trim();
  if (!address) throw new HttpsError("failed-precondition", OWNER_EMAIL_BLOCKED.noAddress);
  const full = `${t.replace(/\r\n?/g, "\n").trim()}${ownerEmailFooter(String(org.data()?.name ?? ""), address)}`;
  const mailId = newId("mail");
  const now = new Date().toISOString();
  await db.doc(`orgs/${id}/outbox/${mailId}`).set({ id: mailId, kind: "message", personId: person.id, subject: s.trim(), text: full, createdBy: me.uid, createdAt: now, status: "queued" });
  await logRecords(null, id, { personId: person.id, houseId: house?.id, channel: "email", dir: "out", subject: s.trim(), body: full, via: "sent", mailId, read: true },
    { kind: "email", text: `Email to ${person.name ?? "the owner"} (sent from CoBunk by ${firstOf(me.name)}): ${short(s.trim())}` });
  return { mailId, text: full };
});
