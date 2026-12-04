// Reaching a house owner from a lead (the contact panel). Pure functions with tests.
//
// In accounts mode the server decides: draftOutreach, sendText, startCall and emailOwner in
// functions/src/outreach.ts run every check again before anything is sent. The app runs the same
// checks (functions/src/sms.ts) to explain a disabled button, and in sample mode to record a
// pretend send. Nothing here sends anything.

import { sampleDraft, type CallAnswer, type CallSummary, type DraftChannel, type DraftFacts, type DraftResult } from "../../functions/src/ai";
import { finalText, quietCheck, quietMessage, samePhone, stateOfAddress, TEXT_DAY_LIMIT, CALL_DAY_LIMIT, toE164, zonesFor } from "../../functions/src/sms";
import { activity, addDays, dayString, task } from "./ops";
import { logMessage } from "./ops-run";
import type { AppState, House, LeadStatus, Person } from "./types";

export type { CallAnswer, CallSummary, DraftChannel, DraftResult };

const placeholder = (name?: string) => !name || name.startsWith("Owner of ") || /^unknown number/i.test(name);

/** Who on a lead can be reached: the lead's contact, and the owner on record if that's someone else. */
export function recipients(s: AppState, leadId: string): Person[] {
  const lead = s.leads.find((l) => l.id === leadId);
  if (!lead) return [];
  const house = s.houses.find((h) => h.id === lead.houseId);
  const ids = [lead.personId, house?.ownerRecord?.personId].filter((x): x is string => !!x);
  return [...new Set(ids)].map((id) => s.people.find((p) => p.id === id)).filter((p): p is Person => !!p);
}

/** The same facts the server gives the AI (functions/src/outreach.ts factsOf), for sample drafts. */
export function contactFacts(s: AppState, i: { leadId: string; personId: string; senderName: string; now: string }): DraftFacts {
  const lead = s.leads.find((l) => l.id === i.leadId);
  const house = s.houses.find((h) => h.id === lead?.houseId);
  const person = s.people.find((p) => p.id === i.personId);
  const kind = house?.listing?.contactKind;
  return {
    orgName: s.org.name,
    senderName: i.senderName,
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
    to: { name: placeholder(person?.name) ? undefined : person?.name, role: (kind === "agent" || kind === "office") && house?.ownerRecord?.personId !== person?.id ? "listing contact" : "owner" },
    today: dayString(new Date(i.now)),
  };
}

/** Sample mode: a canned draft, marked as such. */
export function sampleDraftFor(s: AppState, i: { leadId: string; personId: string; senderName: string; now: string; channel: DraftChannel; instruction?: string; followUp?: DraftFacts["followUp"] }): DraftResult {
  return sampleDraft({ ...contactFacts(s, i), ...(i.followUp ? { followUp: i.followUp } : {}) }, i.channel, i.instruction);
}

// ---------- why a button is off ----------

/** Quiet hours for this person: the house's state, the owner's mailing address and the area code. */
export function quietFor(p: Person, house: House | undefined, at: Date) {
  const zones = zonesFor({ state: [house?.state, stateOfAddress(house?.ownerRecord?.mailing), stateOfAddress(p.mailingAddress)], phone: toE164(p.phone) }).zones;
  return quietCheck(at, zones);
}

const today = (now: string) => dayString(new Date(now));

/** Texts and calls CoBunk recorded today (UTC day, like the server's count). Sample mode counts its own. */
export function sentToday(s: AppState, now: string) {
  const day = now.slice(0, 10);
  const texts = s.messages.filter((m) => m.channel === "text" && m.dir === "out" && m.via === "sent" && m.at.slice(0, 10) === day).length;
  const calls = s.activities.filter((a) => a.kind === "call" && a.at.slice(0, 10) === day && /through CoBunk/.test(a.text)).length;
  return { texts, calls };
}

export type Reach = { connected: boolean; textsToday: number; callsToday: number; myPhone?: string; mailingAddress: string; yourZone?: string };

/** Why this person can't be texted now, or null. */
export function textBlock(p: Person, house: House | undefined, r: Reach, now: string): string | null {
  if (!toE164(p.phone)) return "There's no mobile number on their record.";
  if (p.textOptOut) return "They opted out of texts (they texted STOP). CoBunk won't text them.";
  if (p.unsubscribed) return "They asked you to stop contacting them.";
  if (!r.connected) return "Texting is off until an owner connects Twilio in Settings → Integrations.";
  if (r.textsToday >= TEXT_DAY_LIMIT) return `Your company has sent its ${TEXT_DAY_LIMIT} texts for today. They start again tomorrow.`;
  return quietMessage(quietFor(p, house, new Date(now)), r.yourZone);
}

/** Why CoBunk can't place a call to this person now, or null. Calling from your own phone is separate. */
export function callBlock(p: Person, house: House | undefined, r: Reach, now: string): string | null {
  if (!toE164(p.phone)) return "There's no phone number on their record.";
  if (p.unsubscribed) return "They asked you to stop contacting them.";
  const quiet = quietMessage(quietFor(p, house, new Date(now)), r.yourZone);
  if (quiet) return quiet;
  if (!r.connected) return "Calling through CoBunk is off until an owner connects Twilio in Settings → Integrations.";
  if (!toE164(r.myPhone)) return "Add your own phone number first. CoBunk rings it, then connects you.";
  if (r.callsToday >= CALL_DAY_LIMIT) return `Your company has started its ${CALL_DAY_LIMIT} calls for today.`;
  return null;
}

/** Why this person can't be emailed, or null. */
export function emailBlock(p: Person, r: Pick<Reach, "mailingAddress">): string | null {
  if (!p.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email.trim())) return "There's no email address on their record.";
  if (p.unsubscribed) return "They asked not to get emails from you. CoBunk won't email them.";
  if (!r.mailingAddress.trim()) return "Add your company's mailing address in Campaigns → Sending safeguards first. Every email to an owner has to include it.";
  return null;
}

/** Has CoBunk texted this number before? (The first text names the company and says how to opt out.) */
export function textedBefore(s: AppState, p: Person): boolean {
  const ids = new Set(s.people.filter((x) => samePhone(x.phone, p.phone)).map((x) => x.id));
  return s.messages.some((m) => m.channel === "text" && m.dir === "out" && m.via === "sent" && ids.has(m.personId));
}

/** The text exactly as it would go: with the company name and the STOP line on a first text. */
export function textAsSent(s: AppState, p: Person, body: string) {
  return finalText(body, s.org.name, !textedBefore(s, p));
}

/** The email as it goes: the company's postal address and an unsubscribe line at the bottom (as emailOwner adds). */
export function emailAsSent(orgName: string, mailingAddress: string, text: string) {
  const addr = mailingAddress.replace(/\r\n?/g, "\n").trim();
  return `${text.replace(/\r\n?/g, "\n").trim()}\n\n—\n${orgName.trim() || "Our company"}${addr ? `\n${addr}` : ""}\nDon't want emails from us? Reply "unsubscribe" and we won't email you again.`;
}

// ---------- recording what happened ----------

/** Sample mode: a text recorded as if sent. Nothing leaves the browser. */
export function sampleText(s: AppState, i: { personId: string; houseId?: string; body: string; template?: string }, now: string): AppState {
  const p = s.people.find((x) => x.id === i.personId);
  if (!p) return s;
  return logMessage(s, { personId: p.id, houseId: i.houseId, channel: "text", dir: "out", at: now, body: textAsSent(s, p, i.body), via: "sent", simulated: true, ...(i.template ? { template: i.template } : {}) });
}

/** Sample mode: an email recorded as if sent, with the footer the server adds. */
export function sampleEmail(s: AppState, i: { personId: string; houseId?: string; subject: string; text: string; mailingAddress: string }, now: string): AppState {
  return logMessage(s, { personId: i.personId, houseId: i.houseId, channel: "email", dir: "out", at: now, subject: i.subject.trim(), body: emailAsSent(s.org.name, i.mailingAddress, i.text), via: "sent", simulated: true });
}

/** Sample mode: a call through CoBunk, recorded as if placed. Counts as a call on the lead, as startCall does. */
export function sampleCall(s: AppState, i: { leadId?: string; personId: string; houseId?: string }, now: string): AppState {
  const p = s.people.find((x) => x.id === i.personId);
  const state = { ...s, leads: s.leads.map((l) => (l.id === i.leadId ? { ...l, attempts: l.attempts + 1, lastCallAt: now } : l)) };
  return activity(state, { at: now, kind: "call", text: `Called ${p?.name ?? "the owner"} through CoBunk (sample mode: no call placed).`, personId: i.personId, houseId: i.houseId });
}

/** A message copied to paste into a listing site (Zillow, Facebook, Craigslist...). You send it there. */
export function logListingMessage(s: AppState, i: { personId?: string; houseId?: string; body: string }, now: string): AppState {
  const p = s.people.find((x) => x.id === i.personId);
  const short = i.body.length > 80 ? `${i.body.slice(0, 80)}…` : i.body;
  return activity(s, { at: now, kind: "listing-message", text: `Listing message to ${p?.name ?? "the listing contact"} copied (you send it on the listing site): ${short}`, personId: i.personId, houseId: i.houseId });
}

/** The lead stage that fits the owner's answer. */
export const STAGE_FOR: Record<CallAnswer, Exclude<LeadStatus, "new" | "deal">> = { yes: "interested", no: "not_interested", maybe: "call_back", call_back: "call_back" };
export const ANSWER_LABEL: Record<CallAnswer, string> = { yes: "Yes", no: "No", maybe: "Maybe", call_back: "Call back" };

/**
 * Saves a call's summary on the lead: the summary as an activity, the lead's stage, and a
 * follow-up task. `placed`: "cobunk" when startCall already logged the call itself (so this
 * doesn't count it twice), "own" when they called from their own phone.
 */
export function saveCallSummary(
  s: AppState,
  i: { leadId: string; summary: CallSummary; stage?: Exclude<LeadStatus, "new" | "deal"> | null; followUp?: { title: string; due?: string } | null; placed: "cobunk" | "own" },
  now: string,
): AppState {
  const lead = s.leads.find((l) => l.id === i.leadId);
  if (!lead) return s;
  const p = s.people.find((x) => x.id === lead.personId);
  const sum = i.summary;
  const bits = [sum.summary.trim(), `Answer: ${ANSWER_LABEL[sum.answer]}.`, sum.nextStep.trim() ? `Next: ${sum.nextStep.trim()}${sum.nextDate ? ` (${sum.nextDate})` : ""}.` : "", sum.anotherHouse ? `Another house coming${sum.anotherHouseNote ? `: ${sum.anotherHouseNote.trim().replace(/\.+$/, "")}` : ""}.` : ""].filter(Boolean);
  let state: AppState = {
    ...s,
    leads: s.leads.map((l) => l.id !== lead.id ? l : {
      ...l,
      status: l.status === "deal" || !i.stage ? l.status : i.stage,
      // A call through CoBunk was already counted when it started (startCall, sampleCall).
      ...(i.placed === "own" ? { attempts: l.attempts + 1, lastCallAt: now } : {}),
    }),
  };
  state = activity(state, { at: now, kind: i.placed === "own" ? "call" : "note", text: `${i.placed === "own" ? `Called ${p?.name ?? "the owner"}` : "Call summary"}: ${bits.join(" ")}`, personId: lead.personId, houseId: lead.houseId });
  if (i.followUp?.title.trim()) {
    state = task(state, { title: i.followUp.title.trim(), owner: "VA", due: i.followUp.due || addDays(today(now), 1), personId: lead.personId, houseId: lead.houseId }, now);
  }
  return state;
}

/** The follow-up task a summary suggests, for the form. */
export function suggestedFollowUp(sum: CallSummary, name: string | undefined, now: string): { title: string; due: string } {
  const who = name && !placeholder(name) ? name.split(" ")[0] : "the owner";
  const title = sum.nextStep.trim() ? `${sum.nextStep.trim().replace(/\.$/, "")} (${who})` : `Follow up with ${who}`;
  return { title: title.slice(0, 140), due: sum.nextDate ?? addDays(today(now), sum.answer === "no" ? 30 : 2) };
}
