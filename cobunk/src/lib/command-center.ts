// Today, the command center: what to do first across members, houses, money and messages, the book's seven
// daily moves (Launch Pack 15, Chapter 6.7) ticked from what actually happened, and the week ahead.
// Pure functions of the store, tested in command-center.test.ts. The order is rules, so it's predictable.

import type { Activity, AppState, ISO, TaskOwner } from "./types";
import { activity, addDays, dayString } from "./ops";
import { alertsFor } from "./alerts";
import { memberRows } from "./lifecycle";
import { STAGE } from "./stages";
import { screeningOf } from "./screening";
import { lateRows } from "./money";
import { threads, safetyDue } from "./run-data";
import { cleaningDue } from "./cleaning";
import { openNotice } from "./membership-end";
import { postingOf } from "./fb-posting";
import { calendarItems, type CalItem } from "./calendar";

export type Role = TaskOwner | "all";
export type Area = "Members" | "Messages" | "Money" | "Houses" | "Tasks";

export type Priority = {
  key: string;
  /** Lower first. */
  rank: number;
  area: Area;
  tone: "r" | "y" | "b" | "g";
  title: string;
  why: string;
  href: string;
  /** The button: what to do about it. */
  action: string;
  /** Who it's for. Empty: everyone. */
  owners: TaskOwner[];
  /** A task: tick it right here. */
  taskId?: string;
};

const localDay = (iso: string) => dayString(new Date(iso));
const weekday = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { weekday: "long" });
const when = (d: string, today: string) => (d === today ? "today" : d === addDays(today, 1) ? "tomorrow" : weekday(d));
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

/**
 * Do these first, in this order: urgent alerts, decisions waiting, move-ins and move-outs in the next 3 days,
 * messages waiting on a reply (the book: answer the same day), late rent, new notices, overdue tasks, houses
 * that need a visit, and people stuck at a stage.
 */
export function doFirst(s: AppState, now: ISO, role: Role = "all"): Priority[] {
  const today = localDay(now);
  const soon = addDays(today, 3);
  const out: Priority[] = [];
  const rows = memberRows(s, now);
  const listed = new Set<string>();
  const name = (id?: string) => s.people.find((p) => p.id === id)?.name ?? "Someone";

  // 0. Urgent alerts from the last two days: emergencies and problems members reported.
  for (const a of alertsFor(s, "all").filter((x) => x.urgent && localDay(x.at) >= addDays(today, -2))) {
    out.push({ key: a.id, rank: 0, area: "Houses", tone: "r", title: a.title, why: a.body ?? `Came in ${localDay(a.at) === today ? `at ${time(a.at)}` : "yesterday"}`, href: a.url, action: "Open", owners: a.roles ?? [] });
  }

  // 1. Screening decisions waiting.
  for (const r of rows.filter((x) => x.stage === "decision")) {
    const p = s.placements.find((x) => x.id === r.placementId);
    const sc = p ? screeningOf(s, p, now) : undefined;
    listed.add(r.personId);
    out.push({ key: `decide-${r.personId}`, rank: 1, area: "Members", tone: "b", title: `Decide on ${r.name}`, why: sc?.ready ? "Every screening rule passes" : sc ? `${sc.waiting} ${sc.waiting === 1 ? "rule" : "rules"} still to check` : "Screening", href: r.href, action: "Decide", owners: ["Owner", "VA"] });
  }

  // 2. Move-ins and move-outs in the next 3 days.
  for (const p of s.placements.filter((x) => x.status === "active" && x.decision === "approved" && x.fields.moveIn && x.fields.moveIn >= today && x.fields.moveIn <= soon)) {
    listed.add(p.personId);
    out.push({ key: `in-${p.id}`, rank: 2, area: "Members", tone: "g", title: `${name(p.personId)} moves in ${when(p.fields.moveIn, today)}`, why: p.fields.moveInTime ? `At ${p.fields.moveInTime}. Keys, the walk-through and the Room Inventory Form` : "Keys, the walk-through and the Room Inventory Form", href: `/members/${p.personId}`, action: "Get ready", owners: ["House manager", "VA"] });
  }
  for (const person of s.people) {
    const n = openNotice(person);
    if (!n || n.moveOutOn < today || n.moveOutOn > soon) continue;
    listed.add(person.id);
    out.push({ key: `out-${n.id}`, rank: 2, area: "Members", tone: "y", title: `${person.name} moves out ${when(n.moveOutOn, today)}`, why: "The move-out inspection against their Room Inventory Form", href: `/members/${person.id}`, action: "Plan it", owners: ["House manager"] });
  }

  // 3. Messages waiting on a reply: the last word is theirs.
  for (const t of threads(s).filter((x) => x.last.dir === "in" && localDay(x.last.at) >= addDays(today, -7) && x.group !== "team")) {
    const since = localDay(t.last.at);
    out.push({ key: `reply-${t.person.id}`, rank: since < today ? 3 : 4, area: "Messages", tone: since < today ? "r" : "y", title: `Reply to ${t.person.name}`, why: since === today ? `Wrote at ${time(t.last.at)}. The book: answer the same day` : `Waiting since ${since === addDays(today, -1) ? "yesterday" : weekday(since)}`, href: `/inbox?p=${t.person.id}`, action: "Reply", owners: t.group === "members" ? ["House manager", "VA"] : t.group === "landlords" ? ["Owner"] : ["VA"] });
  }

  // 4. Late rent, one line per person.
  const late = new Map<string, { amount: number; days: number; who: string }>();
  for (const r of lateRows(s, today)) {
    const id = r.person?.id ?? r.key;
    const cur = late.get(id) ?? { amount: 0, days: 0, who: r.person?.name ?? r.bed };
    late.set(id, { who: cur.who, amount: cur.amount + (r.amount - r.paid), days: Math.max(cur.days, r.daysLate) });
  }
  for (const [id, l] of late) {
    out.push({ key: `late-${id}`, rank: 4, area: "Money", tone: "r", title: `${l.who} is late on rent`, why: `$${Math.round(l.amount).toLocaleString("en-US")} owed, ${l.days} ${l.days === 1 ? "day" : "days"} late`, href: s.people.some((p) => p.id === id) ? `/members/${id}` : "/money", action: "Remind", owners: ["Bookkeeper", "Owner"] });
  }

  // 5. Notices given in the last 3 days: plan the move-out and offer the bed.
  for (const person of s.people) {
    const n = openNotice(person);
    if (!n || listed.has(person.id) || n.givenOn < addDays(today, -3)) continue;
    listed.add(person.id);
    out.push({ key: `notice-${n.id}`, rank: 5, area: "Members", tone: "y", title: `${person.name} gave notice`, why: `Moves out ${new Date(`${n.moveOutOn}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" })}. Offer the bed to who's next`, href: `/members/${person.id}`, action: "Plan it", owners: ["House manager", "VA"] });
  }

  // 6. Tasks due today or overdue.
  for (const t of s.tasks.filter((x) => !x.done && x.due && x.due <= today)) {
    out.push({ key: `task-${t.id}`, rank: t.due! < today ? 6 : 7, area: "Tasks", tone: t.due! < today ? "r" : "y", title: t.title, why: t.due! < today ? `Overdue since ${new Date(`${t.due}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" })}` : "Due today", href: t.personId ? `/members/${t.personId}` : t.dealId ? `/deals/${t.dealId}` : t.launchId ? `/launch/${t.launchId}` : t.houseId ? `/houses/${t.houseId}` : "/today", action: "Done", owners: [t.owner], taskId: t.id });
  }

  // 7. Houses: safety checks, cleaning and new repair requests.
  for (const h of safetyDue(s, today)) out.push({ key: `safety-${h.id}`, rank: 8, area: "Houses", tone: "y", title: `Safety check due at ${h.address}`, why: "Smoke and CO alarms, extinguisher, exits", href: "/upkeep/safety", action: "Check", owners: ["House manager"] });
  for (const c of cleaningDue(s, today)) out.push({ key: `clean-${c.h.id}`, rank: 8, area: "Houses", tone: c.state === "overdue" ? "r" : "y", title: `Monthly cleaning ${c.state === "overdue" ? "overdue" : "due"} at ${c.h.address}`, why: c.state === "overdue" ? "Past the cleaning day" : `Due ${new Date(`${c.due}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`, href: `/houses/${c.h.id}`, action: "Open", owners: ["House manager"] });
  for (const r of s.repairs.filter((x) => x.status === "new")) {
    const h = s.houses.find((x) => x.id === r.houseId);
    out.push({ key: `repair-${r.id}`, rank: 8, area: "Houses", tone: "y", title: `New repair request${h ? ` at ${h.address}` : ""}`, why: r.title, href: "/upkeep", action: "Look", owners: ["House manager"] });
  }

  // 8. People stuck at a stage longer than it allows.
  for (const r of rows.filter((x) => x.stuck && !listed.has(x.personId))) {
    out.push({ key: `stuck-${r.personId}`, rank: 9, area: "Members", tone: "y", title: `${r.name} is stuck at ${STAGE[r.stage].label}`, why: `${r.days} days here${r.waitingOn[0] ? `. Waiting on ${r.waitingOn[0].charAt(0).toLowerCase()}${r.waitingOn[0].slice(1)}` : ""}`, href: r.href, action: "Move it on", owners: [STAGE[r.stage].owner as TaskOwner] });
  }

  return out
    .filter((p) => role === "all" || !p.owners.length || p.owners.includes(role))
    .sort((a, b) => a.rank - b.rank);
}

// ---------- the book's seven daily moves (Launch Pack 15) ----------

export type RoutineKey = "respond" | "contact" | "repost" | "tour" | "follow" | "rooms" | "visibility";
/** Brandi's seven daily prompts, her words, and what in CoBunk counts as doing each one. */
export const ROUTINE: { key: RoutineKey; title: string; what: string; href: string; counts: string }[] = [
  { key: "respond", title: "Check & Respond", what: "Spend 10 minutes checking your Facebook Marketplace DMs and reply using the scripts.", href: "/inbox", counts: "Every message from today answered" },
  { key: "contact", title: "Reach Out to ONE New Contact", what: "Message one caseworker, hospital discharge planner, or community housing contact.", href: "/partners", counts: "A message to a caseworker or partner" },
  { key: "repost", title: "Repost Your Listing", what: "Re-share your room listing on Facebook Marketplace or a local group.", href: "/members/listings", counts: "A listing or group post on Facebook" },
  { key: "tour", title: "Send the Two-Minute Tour", what: "Pick one person you talked to this week and send the quick virtual tour video.", href: "/members", counts: "The tour video sent to someone" },
  { key: "follow", title: "Follow Up with One Lead", what: "Message someone who showed interest but didn’t confirm yet.", href: "/members", counts: "A message or call to an applicant" },
  { key: "rooms", title: "Review Your Open Rooms", what: "Take 5 minutes to double-check what rooms are ready and which will open soon.", href: "/members/beds", counts: "Ticked here once you've looked" },
  { key: "visibility", title: "Do ONE Visibility Action", what: "Post something in a local community group, ask for referrals, or share a quick housing update on your personal page.", href: "/members/listings", counts: "A Page or group post, or ticked here" },
];

export type RoutineRow = (typeof ROUTINE)[number] & { done: boolean; byHand: boolean; detail: string };

const ROUTINE_TEXT = (title: string) => `Daily routine: ${title}`;

export function routineToday(s: AppState, now: ISO): RoutineRow[] {
  const today = localDay(now);
  const out = s.messages.filter((m) => m.dir === "out" && localDay(m.at) === today);
  const groupOfId = (id: string) => {
    const p = s.people.find((x) => x.id === id);
    return p?.roles.includes("caseworker") ? "partner" : p?.roles.includes("applicant") && !p.roles.includes("member") ? "applicant" : "other";
  };
  const posting = postingOf(s);
  const posts = posting.log.filter((x) => x.status !== "pending" && (localDay(x.postedAt) === today || (!!x.renewedAt && localDay(x.renewedAt) === today)));
  const hand = new Set(s.activities.filter((a) => a.routine && localDay(a.at) === today).map((a) => a.routine));
  const waiting = threads(s).filter((t) => t.last.dir === "in" && localDay(t.last.at) === today && t.group !== "team").length;
  const answeredToday = out.length > 0;
  const tours = out.filter((m) => m.template === "video-tour").length + s.placements.filter((p) => p.prescreen?.tourSentOn === today).length;
  const auto: Record<RoutineKey, { done: boolean; detail: string }> = {
    respond: { done: waiting === 0 && answeredToday, detail: waiting ? `${waiting} waiting on a reply` : answeredToday ? "All answered" : "Nothing sent yet today" },
    contact: (() => { const n = new Set(out.filter((m) => groupOfId(m.personId) === "partner").map((m) => m.personId)).size; return { done: n > 0, detail: n ? `${n} ${n === 1 ? "partner" : "partners"} messaged` : "No partner messaged yet" }; })(),
    repost: (() => { const n = posts.filter((x) => x.where === "marketplace" || x.where === "group").length; return { done: n > 0, detail: n ? `${n} ${n === 1 ? "post" : "posts"} today` : "Not reposted yet" }; })(),
    tour: { done: tours > 0, detail: tours ? `Sent to ${tours} ${tours === 1 ? "person" : "people"}` : "No tour sent yet" },
    follow: (() => {
      const ids = new Set([...out.filter((m) => groupOfId(m.personId) === "applicant" && m.template !== "video-tour").map((m) => m.personId), ...s.activities.filter((a) => a.kind === "call" && a.personId && localDay(a.at) === today && groupOfId(a.personId) === "applicant").map((a) => a.personId!)]);
      return { done: ids.size > 0, detail: ids.size ? `${ids.size} followed up` : "No follow-up yet" };
    })(),
    rooms: { done: false, detail: "Tick it once you've looked" },
    visibility: (() => { const n = posts.filter((x) => x.where === "page" || x.where === "group").length; return { done: n > 0, detail: n ? `${n} ${n === 1 ? "post" : "posts"} today` : "Not yet" }; })(),
  };
  return ROUTINE.map((r) => ({ ...r, done: auto[r.key].done || hand.has(r.key), byHand: hand.has(r.key) && !auto[r.key].done, detail: hand.has(r.key) && !auto[r.key].done ? "Done, ticked by hand" : auto[r.key].detail }));
}

/** Ticks a daily move by hand (or takes the tick back). Kept as an activity, so it shows in What happened. */
export function markRoutine(s: AppState, key: RoutineKey, done: boolean, now: ISO): AppState {
  const today = localDay(now);
  const r = ROUTINE.find((x) => x.key === key)!;
  const mine = (a: Activity) => a.routine === key && localDay(a.at) === today;
  if (!done) return { ...s, activities: s.activities.filter((a) => !mine(a)) };
  if (s.activities.some(mine)) return s;
  return activity(s, { at: now, kind: "note", text: ROUTINE_TEXT(r.title), routine: key });
}

// ---------- the pulse and the week ----------

/** One sentence on the day. */
export function pulseLine(items: Priority[], routine: RoutineRow[]): string {
  const urgent = items.filter((p) => p.rank === 0).length;
  const late = items.filter((p) => p.rank > 0 && p.tone === "r").length;
  const left = routine.filter((r) => !r.done).length;
  const areas = [...new Set(items.slice(0, 6).map((p) => p.area.toLowerCase()))];
  if (!items.length) return left ? `Nothing is waiting on you. ${left} of the book's daily moves left.` : "Nothing is waiting on you, and the daily routine is done.";
  const parts = [urgent ? `${urgent} urgent` : "", late ? `${late} past due` : ""].filter(Boolean);
  const head = `${items.length} ${items.length === 1 ? "thing needs" : "things need"} you${parts.length ? ` (${parts.join(", ")})` : ""}`;
  const across = areas.length > 1 ? `, across ${areas.slice(0, -1).join(", ")} and ${areas.at(-1)}` : areas.length ? ` in ${areas[0]}` : "";
  return `${head}${across}. ${left ? `${left} of the book's daily moves left.` : "The daily routine is done."}`;
}

export type Day = { date: string; items: CalItem[] };

/** The next 7 days: move-ins, move-outs, tours and events, rent due, bills, lease ends and opening days. */
export function weekAhead(s: AppState, now: ISO): Day[] {
  const today = localDay(now);
  const to = addDays(today, 6);
  // Dated events only: tasks are in Do these first and Coming up.
  const all = calendarItems(s, today, to).filter((i) => !i.done && i.from !== "task");
  return Array.from({ length: 7 }, (_, i) => addDays(today, i)).map((date) => ({ date, items: all.filter((x) => x.date === date) }));
}
