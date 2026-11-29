// The AI's answers to replies (functions/src/automations.ts runs them when a text or email comes in).
//
// When someone already working with the company writes in, the AI reads their records and answers
// routine questions by itself: where the house is, their tour or move-in time, what rent is due,
// which documents are waiting, what happens next. It answers only from the facts below; anything
// it can't answer from them, and anything sensitive, goes to a person with the answer drafted.
//
// Always a person, never the AI by itself:
//   - New owners, cold leads and anyone not yet working with the company.
//   - Emergencies (a person is also told right away, with a task due today).
//   - Complaints, money disputes, deposits, legal words, screening and decisions, disability,
//     assistance animals, vouchers: anything a fair housing or tenant rule could turn on.
//   - A conversation a team member is already in (they wrote in the last 2 hours).
//   - After the AI has answered someone 3 times in a day.
//   - Anything the fair housing check flags, and any amount, link or number not in the records.

import type { AppState, Person } from "./types";
import { autoBlock, automationSettings, draftFlags, inProcess } from "./workflows";
import { addDays, dayString } from "./ops";
import { lateRows, rentRows } from "./money";
import { companyValues } from "./company-profile";
import { voiceOf } from "./ai-voice";

export const AI_REPLIES_PER_DAY = 3;
export const REPLY_TEXT_MAX = 320;
export const REPLY_EMAIL_MAX = 1200;

export const ROUTINE_TOPICS = ["address", "tour", "move_in", "rent", "documents", "repair", "next_steps", "thanks", "hours", "other"] as const;
export type ReplyTopic = (typeof ROUTINE_TOPICS)[number];

const URGENT = /\b(fire|smoke|gas (leak|smell)|smell(s)? gas|flood(ing|ed)?|burst pipe|carbon monoxide|co alarm|police|911|ambulance|hurt|injur(ed|y)|bleeding|emergency|break[- ]?in|broke in|unsafe|threat(en)?|weapon|overdose|suicid|kill (my|him|her|them)self)\b/i;
const SENSITIVE: [RegExp, string][] = [
  [/\b(lawyer|attorney|sue|court|legal|evict(ion)?|notice to (quit|vacate))\b/i, "legal matters"],
  [/\b(discriminat\w*|fair housing|harass\w*|retaliat\w*)\b/i, "a fair housing concern"],
  [/\b(complain\w*|unacceptable|furious|ridiculous|terrible|worst)\b/i, "a complaint"],
  [/\b(refund|deposit|dispute|overcharg\w*|chargeback|late fee)\b/i, "money they question"],
  [/\b(denied|declined|rejected|approve[ds]?|background check|credit check|criminal|record|screening)\b/i, "their application decision"],
  [/\b(disabilit\w*|wheelchair|service animal|support animal|esa|assistance animal|accommodat\w*|medical|medication|diagnos\w*)\b/i, "a disability or accommodation"],
  [/\b(voucher|section 8|hud|subsid\w*)\b/i, "housing assistance"],
  [/\b(move out|moving out|cancel|terminate|end (my|the) (lease|agreement|membership))\b/i, "ending their stay"],
];

export type Route = { mode: "skip" | "draft" | "auto"; reason: string; urgent?: boolean };

/** Whether the AI may answer this one by itself, should draft it for a person, or stays out. */
export function routeInbound(s: AppState, personId: string | undefined, text: string, now: string, channel: "text" | "email"): Route {
  const set = automationSettings(s);
  const p = s.people.find((x) => x.id === personId);
  if (!p) return { mode: "skip", reason: "Not matched to anyone yet." };
  if (/^\s*(stop|stopall|unsubscribe|cancel|end|quit|optout|revoke|start|unstop|yes|help|info)\s*$/i.test(text)) return { mode: "skip", reason: "A keyword the texting rules answer." };
  if (!text.trim()) return { mode: "skip", reason: "Nothing to answer." };
  if (p.unsubscribed || (channel === "text" && p.textOptOut)) return { mode: "skip", reason: "They asked not to be contacted." };
  if (URGENT.test(text)) return { mode: "draft", reason: "It may be an emergency, so a person answers right away.", urgent: true };
  if (set.aiReplies === false) return { mode: "draft", reason: "AI answers are off, so a person sends this one." };
  if (set.paused) return { mode: "draft", reason: "Automations are paused, so a person sends this one." };
  if (p.autoMode === "off") return { mode: "draft", reason: `Automations are off for ${p.name}, so a person answers.` };
  const block = autoBlock(p, channel);
  if (block) return { mode: "draft", reason: block.replace("sends this one", "answers") };
  const hit = SENSITIVE.find(([re]) => re.test(text));
  if (hit) return { mode: "draft", reason: `It's about ${hit[1]}, so a person answers.` };
  if (!inProcess(s, p, now)) return { mode: "draft", reason: `${p.name} is new to you, so a person answers.` };
  const since = new Date(new Date(now).getTime() - 2 * 3_600_000).toISOString();
  if (s.messages.some((m) => m.personId === p.id && m.dir === "out" && m.at > since && !m.body.startsWith("[AI]")) && !s.toSend.some((t) => t.personId === p.id && t.replyTo && t.status === "sent" && (t.doneAt ?? "") > since)) {
    return { mode: "draft", reason: "Someone on your team is in this conversation." };
  }
  const today = dayString(new Date(now));
  if (s.toSend.filter((t) => t.personId === p.id && t.replyTo && t.auto && dayString(new Date(t.createdAt)) === today).length >= AI_REPLIES_PER_DAY) {
    return { mode: "draft", reason: `The AI has answered ${AI_REPLIES_PER_DAY} times today, so a person takes it from here.` };
  }
  return { mode: "auto", reason: "A routine question from someone already working with you." };
}

const longDay = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
const money = (n: number) => `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

/** What the AI may say: the facts on their records, one per line. Nothing else. */
export function replyFacts(s: AppState, p: Person, now: string): string[] {
  const today = dayString(new Date(now));
  const co = companyValues(s);
  const out: string[] = [`Company: ${s.org.name}`];
  if (co.phone) out.push(`Company phone: ${co.phone}`);
  if (co.company_email) out.push(`Company email: ${co.company_email}`);
  out.push(`They are: ${p.name} (${p.roles.join(", ") || "contact"})`);
  const bedOf = s.houses.flatMap((h) => h.rooms.flatMap((r) => r.beds.map((b) => ({ h, r, b })))).find((x) => x.b.memberId === p.id);
  if (bedOf) out.push(`They live at ${bedOf.h.address}${bedOf.h.city ? `, ${bedOf.h.city}` : ""}, ${bedOf.r.name} · ${bedOf.b.label}`);
  const pl = s.placements.filter((x) => x.personId === p.id && x.status !== "withdrawn").sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0];
  if (pl) {
    const h = s.houses.find((x) => x.id === pl.houseId);
    out.push(`Their application: ${pl.status === "moved_in" ? "moved in" : pl.status === "declined" ? "closed" : "in progress"}${h ? ` for ${h.address}${h.city ? `, ${h.city}` : ""}` : ""}`);
    if (/^\d{4}-\d{2}-\d{2}$/.test(pl.fields.moveIn ?? "")) out.push(`Move-in date: ${longDay(pl.fields.moveIn)}`);
  }
  for (const e of s.events.filter((x) => x.personId === p.id && x.kind === "tour" && x.date >= today).slice(0, 2)) {
    const h = s.houses.find((x) => x.id === e.houseId);
    out.push(`Tour: ${longDay(e.date)}${e.time ? ` at ${e.time}` : ""}${h ? ` at ${h.address}` : ""}`);
  }
  const acc = s.accounts.find((a) => a.personId === p.id && !a.endOn);
  if (acc) {
    out.push(`Their fee: ${money(acc.amount)} ${acc.plan === "monthly" ? "a month" : acc.plan === "weekly" ? "a week" : "every two weeks"}${acc.autopay ? ", on autopay" : ""}`);
    const due = rentRows(s, today, addDays(today, 31), today).find((r) => r.account?.id === acc.id && r.paid < r.amount);
    if (due) out.push(`Next payment: ${money(due.amount - due.paid)} due ${longDay(due.due)}`);
    const late = lateRows(s, today).filter((r) => r.account?.id === acc.id);
    if (late.length) out.push(`Past due: ${money(late.reduce((n, r) => n + r.amount - r.paid, 0))}`);
    if (co.pay_link) out.push(`Pay online: ${co.pay_link}`);
  }
  for (const d of s.docs.filter((x) => (x.personId === p.id || x.esign?.signers.some((g) => g.personId === p.id)) && (x.status === "sent" || x.status === "opened")).slice(0, 3)) {
    out.push(`Waiting for their signature: ${d.title} (the link was emailed to them${d.sentOn ? ` on ${longDay(d.sentOn)}` : ""})`);
  }
  for (const r of s.repairs.filter((x) => x.memberId === p.id && x.status !== "done").slice(0, 3)) out.push(`Their repair request: ${r.title}, ${String(r.status).replace(/_/g, " ")}`);
  if (co.application_link && !acc) out.push(`Apply online: ${co.application_link}`);
  return out;
}

/** The last few messages with them, oldest first. */
export function recentThread(s: AppState, personId: string, n = 8): string[] {
  return s.messages.filter((m) => m.personId === personId).sort((a, b) => (a.at < b.at ? -1 : 1)).slice(-n)
    .map((m) => `${m.dir === "in" ? "Them" : "Us"} (${m.channel}): ${m.body.replace(/\s+/g, " ").slice(0, 300)}`);
}

export const REPLY_SYSTEM = `You answer messages for a small shared-housing company, as the company. You read what the person wrote, the facts from the company's records, and the last few messages.

Answer only routine questions, and only from the facts given: where the house is, their tour or move-in time, what is due and when, which documents are waiting, the status of a repair, what happens next, a thank-you.
Set "routine" to false, write a helpful draft anyway for a person to check, and say why in "why" when: the facts don't hold the answer; they ask for something to change (a date, an amount, a room); they are upset; it involves money they question, deposits, legal matters, screening or a decision, disability or accommodations, animals, vouchers or assistance, or ending their stay; or it could be an emergency.
Never invent a date, time, amount, address, link or phone number: use only those in the facts. Never promise anything (approval, a room, a repair date, a refund). Never say who would or wouldn't fit the house by any personal trait. Never give legal, medical or financial advice. Keep a text under 300 characters and an email to a few short paragraphs. Write plain text, no markdown.`;

export const REPLY_SCHEMA = {
  type: "object",
  properties: {
    routine: { type: "boolean" },
    topic: { type: "string", enum: [...ROUTINE_TOPICS] },
    reply: { type: "string" },
    why: { type: "string" },
  },
  required: ["routine", "topic", "reply", "why"],
} as const;

export type AiReply = { routine: boolean; topic: ReplyTopic; reply: string; why: string };

export function replyUserText(s: AppState, p: Person, text: string, channel: "text" | "email", now: string): string {
  return [
    voiceOf(automationSettings(s)),
    `Channel: ${channel}`,
    `Today: ${longDay(dayString(new Date(now)))}`,
    "Facts:", ...replyFacts(s, p, now).map((x) => `- ${x}`),
    "Recent messages:", ...recentThread(s, p.id).map((x) => `- ${x}`),
    `They just wrote: ${text.replace(/\s+/g, " ").slice(0, 1500)}`,
  ].join("\n");
}

export function parseReply(raw: string): AiReply | null {
  try {
    const o = JSON.parse(raw) as Partial<AiReply>;
    if (typeof o.reply !== "string" || !o.reply.trim()) return null;
    const topic = (ROUTINE_TOPICS as readonly string[]).includes(String(o.topic)) ? (o.topic as ReplyTopic) : "other";
    return { routine: o.routine === true, topic, reply: o.reply.trim(), why: String(o.why ?? "").slice(0, 200) };
  } catch {
    return null;
  }
}

/** What's wrong with an answer before it can go by itself: flagged words, its length, or a number, amount or link the records don't have. */
export function replyProblems(s: AppState, p: Person, reply: string, channel: "text" | "email", now: string): string[] {
  const out = draftFlags(reply, automationSettings(s)).map((f) => `“${f.text}”: ${f.why}`);
  if (reply.length > (channel === "text" ? REPLY_TEXT_MAX : REPLY_EMAIL_MAX)) out.push("It's too long.");
  const facts = replyFacts(s, p, now).join("\n");
  const digits = (x: string) => x.replace(/\D/g, "");
  for (const m of reply.match(/\$\s?\d[\d,]*(\.\d\d)?/g) ?? []) if (!facts.includes(m.replace(/\s/g, ""))) out.push(`It says ${m}, which isn't in the records.`);
  for (const m of reply.match(/https?:\/\/\S+/g) ?? []) if (!facts.includes(m.replace(/[.,)]+$/, ""))) out.push("It has a link that isn't in the records.");
  for (const m of reply.match(/\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/g) ?? []) if (!digits(facts).includes(digits(m))) out.push("It has a phone number that isn't in the records.");
  return out;
}

/** The answer without the AI (Sample companies and the emulator): the facts that match what they asked. */
export function sampleReply(s: AppState, p: Person, text: string, now: string): AiReply {
  const facts = replyFacts(s, p, now);
  const find = (re: RegExp) => facts.find((f) => re.test(f));
  const first = p.name.split(" ")[0];
  const sign = automationSettings(s).signOff;
  const say = (topic: ReplyTopic, fact: string | undefined, line: (f: string) => string): AiReply | null => (fact ? { routine: true, topic, reply: `Hi ${first}, ${line(fact.replace(/^[^:]+:\s*/, ""))} ${sign}`, why: "" } : null);
  const t = text.toLowerCase();
  const hit =
    (/\b(rent|owe|due|pay|payment)\b/.test(t) && say("rent", find(/^Next payment|^Past due/), (f) => `your ${/^Past due/.test(find(/^Next payment|^Past due/) ?? "") ? "past-due balance is" : "next payment is"} ${f}.`))
    || (/\btour\b/.test(t) && say("tour", find(/^Tour/), (f) => `your tour is ${f}.`))
    || (/\bmove[- ]?in\b/.test(t) && say("move_in", find(/^Move-in date/), (f) => `your move-in date is ${f}.`))
    || (/\b(sign|document|agreement|paperwork|form)\b/.test(t) && say("documents", find(/^Waiting for their signature/), (f) => `this is waiting for your signature: ${f}.`))
    || (/\b(address|where)\b/.test(t) && say("address", find(/^They live at|^Their application/), (f) => `that's ${f}.`))
    || (/\b(thank|thanks|thx|ty)\b/.test(t) ? { routine: true, topic: "thanks" as const, reply: `You're welcome, ${first}! ${sign}`, why: "" } : null);
  return hit ?? { routine: false, topic: "other", reply: `Hi ${first}, thanks for your message. Someone from ${s.org.name} will get back to you shortly. ${sign}`, why: "The records don't answer this one." };
}
