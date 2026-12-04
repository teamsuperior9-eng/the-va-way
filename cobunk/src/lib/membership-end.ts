// Ending a membership (the book's chapter 6.4). A member, or the company, gives written notice;
// CoBunk keeps the notice on the member (Person.notices), counts down to the move-out date, and on
// that day hands off to the move-out the bed board already runs (startTurnover: the bed's
// turnover, the end of their rent, the deposit's return-by date, and the Move-out automation).
//
//   The notice period is the number of days written into the company's Member Agreement
//   (Settings › notice.days). The agreement leaves it blank ("[X days]"), so CoBunk asks for it
//   and never assumes one. The move-out date can't be sooner than that.
//   The company's notice goes to the member by email in the Launch Pack's own cancellation words
//   (lp-12-1), and the same notice to the caseworker who placed them (ending-membership-caseworker).
//   Each follows its template's switch: Automatic queues it, Draft first leaves a draft in To
//   send, By hand only leaves it to the team. Anything still in [brackets] stays a draft.
//   Either way there's a Today task to call the caseworker: the book says to call them when a
//   member needs to leave, so they can find them somewhere else.

import type { AppNotice, AppState, EndNotice, House, Person } from "./types";
import type { ToSend } from "./workflow-types";
import { activity, addDays, dayString, task, uid, updatePerson } from "./ops";
import { startTurnover } from "./ops-launch";
import { automationSettings, inProcess, templateMode } from "./workflows";
import { fillFor, missingIn } from "./message-center";
import { snippetFor } from "./template-library";

export const NOTICE_TEMPLATES = { member: "lp-12-1", caseworker: "ending-membership-caseworker" } as const;
export type NoticeTo = keyof typeof NOTICE_TEMPLATES;

/** The days of written notice in the company's Member Agreement, or undefined until it's filled in. */
export function noticeDays(s: AppState): number | undefined {
  const d = s.settings.notice?.days;
  return typeof d === "number" && Number.isInteger(d) && d > 0 && d <= 365 ? d : undefined;
}

/** The notice still running for a member: not moved out, not taken back. */
export const openNotice = (p: Person | undefined): EndNotice | undefined => p?.notices?.filter((n) => !n.movedOutAt && !n.cancelledAt).at(-1);

/** Where a member lives now: the house and bed they're in. */
export function stayOf(s: AppState, personId: string): { house: House; bedId: string; bed: string } | undefined {
  for (const h of s.houses) for (const r of h.rooms) for (const b of r.beds) if (b.memberId === personId) return { house: h, bedId: b.id, bed: `${r.name} · ${b.label}` };
  return undefined;
}

/** The caseworker who placed the member: from their placement. */
export function caseworkerOf(s: AppState, personId: string): Person | undefined {
  const pl = s.placements.filter((p) => p.personId === personId && p.caseworkerId && p.status !== "withdrawn" && p.status !== "declined").sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0];
  return s.people.find((p) => p.id === pl?.caseworkerId);
}

/** Days from one day to another (both yyyy-mm-dd). */
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);

/** Days left until move-out: 0 on the day, negative once it's passed. */
export const daysLeft = (n: Pick<EndNotice, "moveOutOn">, today: string) => daysBetween(today, n.moveOutOn);

export function countdownLabel(n: Pick<EndNotice, "moveOutOn">, today: string): string {
  const d = daysLeft(n, today);
  if (d > 1) return `${d} days to move-out`;
  if (d === 1) return "Move-out is tomorrow";
  if (d === 0) return "Move-out is today";
  return `Move-out was ${-d} day${d === -1 ? "" : "s"} ago`;
}

const isDay = (x: unknown): x is string => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x) && !Number.isNaN(Date.parse(`${x}T12:00:00Z`));
const longDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

export type NoticeInput = { personId: string; by: EndNotice["by"]; reason: string; givenOn: string; moveOutOn: string };

/** Why the notice can't be saved yet, or null. */
export function noticeProblem(s: AppState, f: NoticeInput): string | null {
  const days = noticeDays(s);
  if (!days) return "Fill in how many days of written notice your Member Agreement gives first.";
  if (!stayOf(s, f.personId)) return "They aren't in a bed, so there's nothing to end.";
  if (openNotice(s.people.find((p) => p.id === f.personId))) return "They already have a notice running.";
  if (!isDay(f.givenOn)) return "Add the day the notice was given.";
  if (!isDay(f.moveOutOn)) return "Add the move-out date.";
  if (!f.reason.trim()) return "Add the reason, in one short line.";
  if (f.reason.length > 200) return "Keep the reason to one short line.";
  if (daysBetween(f.givenOn, f.moveOutOn) < days) return `The move-out date has to be at least ${days} days after the notice (${addDays(f.givenOn, days)} or later).`;
  return null;
}

/** The earliest move-out date for a notice given on this day. */
export const earliestMoveOut = (s: AppState, givenOn: string) => { const d = noticeDays(s); return d && isDay(givenOn) ? addDays(givenOn, d) : ""; };

/**
 * The notice's own blanks filled in: the end date, the final move-out date and the reason, and
 * the member's first name (the caseworker's copy is the same notice). The rest from the records.
 */
export function noticeText(s: AppState, member: Person, n: EndNotice, text: string, now: string): string {
  const first = member.name.split(" ")[0];
  const filled = text
    .replace(/\[Renter[’']s First Name\]/g, first)
    .replace(/\[insert date\]/g, longDay(n.moveOutOn))
    .replace(/\[insert final date\]/g, longDay(n.moveOutOn))
    .replace(/\[brief reason[^\]]*\]/g, n.reason.trim())
    .replace(/\[Property Address\]/g, s.houses.find((h) => h.id === n.houseId)?.address ?? "[Property Address]");
  return fillFor(s, member, filled, now);
}

/** Leaves out the notice's optional closing line; the team can add it back in the draft. */
export function withoutOptionalLine(body: string): string {
  const i = body.search(/\n\s*Optional Line if You Want to Keep It Cordial:/);
  return i < 0 ? body : body.slice(0, i).trimEnd();
}

/** The notice, filled in for one recipient, ready to send or to leave as a draft. */
export function noticeMessage(s: AppState, member: Person, n: EndNotice, to: NoticeTo, now: string): { key: string; subject: string; body: string; missing: string[] } {
  const key = NOTICE_TEMPLATES[to];
  const x = snippetFor(s, key);
  const subject = noticeText(s, member, n, x?.subject ?? x?.title ?? "", now);
  const body = noticeText(s, member, n, withoutOptionalLine(x?.body ?? ""), now);
  return { key, subject, body, missing: missingIn(`${subject}\n${body}`) };
}

/** The company's notice by email, per each template's switch. */
function noticeSends(s: AppState, member: Person, n: EndNotice, now: string): ToSend[] {
  if (n.by !== "company") return [];
  const out: ToSend[] = [];
  const cw = caseworkerOf(s, member.id);
  const paused = !!automationSettings(s).paused;
  for (const [to, who] of [["member", member], ["caseworker", cw]] as const) {
    if (!who?.email) continue;
    const m = noticeMessage(s, member, n, to, now);
    const mode = templateMode(s, m.key);
    if (mode === "manual") continue;
    const auto = mode === "auto" && !paused && !m.missing.length && (who.autoMode ?? "on") === "on" && inProcess(s, who, now);
    out.push({
      id: `ts-notice-${n.id}-${to}`, orgId: s.org.id, personId: who.id, houseId: n.houseId, channel: "email", subject: m.subject, body: m.body, template: m.key,
      status: auto ? "queued" : "waiting", ...(auto ? { auto: true } : {}),
      note: auto ? undefined : m.missing.length ? `Fill in ${m.missing.join(", ")} before you send it.` : mode === "draft" ? "This template is set to always be a draft." : "Read it, then send.",
      createdAt: now,
    });
  }
  return out;
}

/** Records written notice: the countdown, the caseworker call, the move-out day, and the notice emails. */
export function giveNotice(s: AppState, f: NoticeInput, now: string): { state: AppState; noticeId?: string; problem?: string } {
  const problem = noticeProblem(s, f);
  if (problem) return { state: s, problem };
  const member = s.people.find((p) => p.id === f.personId)!;
  const stay = stayOf(s, f.personId)!;
  const n: EndNotice = {
    id: uid("nt"), houseId: stay.house.id, bedId: stay.bedId, by: f.by, reason: f.reason.trim(), givenOn: f.givenOn,
    days: noticeDays(s)!, moveOutOn: f.moveOutOn, createdAt: now,
  };
  let state = updatePerson(s, member.id, { notices: [...(member.notices ?? []), n] });
  const who = f.by === "member" ? `${member.name} gave notice` : `Written notice given to ${member.name}`;
  state = activity(state, { at: now, kind: "note", text: `${who} on ${f.givenOn}: ${n.reason}. Move-out from ${stay.house.address} (${stay.bed}) on ${f.moveOutOn}.`, personId: member.id, houseId: stay.house.id });
  const cw = caseworkerOf(state, member.id);
  if (cw) state = task(state, { title: `Call ${cw.name}${cw.company ? ` (${cw.company})` : ""}: ${member.name} is leaving ${stay.house.address} on ${f.moveOutOn}`, owner: "VA", due: dayString(new Date(now)), personId: cw.id, houseId: stay.house.id, fromWorkflow: "Ending a membership" }, now);
  state = task(state, { title: `Move-out day: ${member.name} leaves ${stay.house.address} (${stay.bed}). Start the move-out.`, owner: "House manager", due: f.moveOutOn, personId: member.id, houseId: stay.house.id, fromWorkflow: "Ending a membership", cal: "move" }, now);
  const sends = noticeSends(state, state.people.find((p) => p.id === member.id)!, n, now);
  if (sends.length) state = { ...state, toSend: [...state.toSend.filter((t) => !sends.some((x) => x.id === t.id)), ...sends] };
  return { state, noticeId: n.id };
}

const editNotice = (s: AppState, personId: string, id: string, patch: Partial<EndNotice>): AppState => {
  const p = s.people.find((x) => x.id === personId);
  return p ? updatePerson(s, personId, { notices: (p.notices ?? []).map((n) => (n.id === id ? { ...n, ...patch } : n)) }) : s;
};

/** Closes the notice's open tasks and drafts. */
function closeLoose(s: AppState, member: Person, n: EndNotice, now: string, note: string): AppState {
  const mine = (title: string) => title.startsWith(`Move-out day: ${member.name} `) || (title.startsWith("Call ") && title.includes(`: ${member.name} is leaving`));
  return {
    ...s,
    tasks: s.tasks.map((t) => (!t.done && t.fromWorkflow === "Ending a membership" && t.houseId === n.houseId && mine(t.title) ? { ...t, done: true } : t)),
    toSend: s.toSend.map((t) => (t.id.startsWith(`ts-notice-${n.id}-`) && (t.status === "waiting" || t.status === "queued" || t.status === "failed") ? { ...t, status: "skipped", doneAt: now, note } : t)),
  };
}

/** Takes a notice back before the move-out: the tasks and unsent notice emails go with it. */
export function cancelNotice(s: AppState, personId: string, id: string, now: string): AppState {
  const member = s.people.find((p) => p.id === personId);
  const n = member?.notices?.find((x) => x.id === id);
  if (!member || !n || n.movedOutAt || n.cancelledAt) return s;
  let state = editNotice(s, personId, id, { cancelledAt: now });
  state = closeLoose(state, member, n, now, "The notice was taken back.");
  return activity(state, { at: now, kind: "note", text: `Notice for ${member.name} taken back. They stay.`, personId, houseId: n.houseId });
}

/** Notices whose move-out date has come, oldest first. */
export function moveOutsDue(s: AppState, today: string): { member: Person; notice: EndNotice }[] {
  return s.people.flatMap((member) => {
    const n = openNotice(member);
    return n && n.moveOutOn <= today ? [{ member, notice: n }] : [];
  }).sort((a, b) => a.notice.moveOutOn.localeCompare(b.notice.moveOutOn));
}

/** Running notices at a house, soonest move-out first. */
export function noticesAt(s: AppState, houseId: string): { member: Person; notice: EndNotice }[] {
  return s.people.flatMap((member) => {
    const n = openNotice(member);
    return n && n.houseId === houseId ? [{ member, notice: n }] : [];
  }).sort((a, b) => a.notice.moveOutOn.localeCompare(b.notice.moveOutOn));
}

/** How long the bed's turnover gets before it's ready again. The default on the bed board. */
export const TURNOVER_DAYS = 3;

/**
 * The move-out date has come: hand off to the Beds page's move-out (startTurnover), which turns
 * the bed over with a cleaning task, ends their rent and sets the deposit's return-by date.
 */
export function startMoveOut(s: AppState, personId: string, id: string, now: string): AppState {
  const member = s.people.find((p) => p.id === personId);
  const n = member?.notices?.find((x) => x.id === id);
  if (!member || !n || n.movedOutAt || n.cancelledAt) return s;
  const day = dayString(new Date(now));
  const stay = stayOf(s, personId);
  let state = s;
  if (stay) state = startTurnover(state, stay.house.id, stay.bedId, addDays(day, TURNOVER_DAYS), now);
  state = editNotice(state, personId, id, { movedOutAt: now });
  return closeLoose(state, state.people.find((p) => p.id === personId)!, n, now, "The member moved out.");
}

/**
 * Notices members send from the member app (Message.notice). Each is saved as their written notice,
 * given the day they sent it, with the same countdown, tasks and caseworker call as one the team
 * records. If it can't be saved (too little notice, say), the team gets a task to write back.
 */
export function noticesFromApp(s: AppState, now: string): AppState {
  let state = s;
  for (const m of s.messages) {
    const ask = m.notice;
    if (m.dir !== "in" || m.channel !== "app" || !ask || ask.noticeId || ask.problem) continue;
    const member = state.people.find((p) => p.id === m.personId);
    if (!member) continue;
    const r = giveNotice(state, { personId: member.id, by: "member", reason: ask.reason.trim() || "No reason given", givenOn: dayString(new Date(m.at)), moveOutOn: ask.moveOutOn }, now);
    const mark = (x: AppState, patch: Partial<AppNotice>): AppState => ({ ...x, messages: x.messages.map((y) => (y.id === m.id ? { ...y, notice: { ...ask, ...patch } } : y)) });
    if (r.noticeId) {
      state = editNotice(mark(r.state, { noticeId: r.noticeId }), member.id, r.noticeId, { messageId: m.id });
      state = activity(state, { at: now, kind: "system", text: `${member.name}'s notice came in from the member app.`, personId: member.id, houseId: m.houseId });
    } else {
      state = mark(state, { problem: r.problem });
      state = task(state, { title: `Write back to ${member.name}: the notice they sent from the member app (move-out ${ask.moveOutOn}) can't be saved yet. ${r.problem}`, owner: "VA", due: dayString(new Date(now)), personId: member.id, houseId: m.houseId, fromWorkflow: "Ending a membership" }, now);
    }
  }
  return state;
}

/** A member-app notice is waiting to be saved. */
export const appNoticesWaiting = (s: AppState) => s.messages.some((m) => m.dir === "in" && m.channel === "app" && !!m.notice && !m.notice.noticeId && !m.notice.problem);
