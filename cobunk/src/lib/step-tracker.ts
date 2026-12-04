// Skipped and overdue steps, for every house and person: the tracker on Today.
// A row is a deal, a launch, a placement or a running house. It lists the steps someone skipped
// (and why) that still have unfinished items, what's overdue, and what's next, with a link to the
// page where it's done.

import type { Activity, AppState, Deal, House, Launch, Placement } from "./types";
import type { Need } from "./flow";
import { DEAL_STEPS, stepTitle } from "./deal-steps";
import { LAUNCH_STEPS, launchCtx } from "./launch-steps";
import { PLACEMENT_STEPS, placementCtx } from "./placement-steps";
import { RHYTHM, rhythmDue, rhythmState, runsRhythm, ymOf } from "./book-checks";
import { noteSkip, openSkips, stepsJumped, type SkipFlow } from "./step-skips";

const STEPS = { deal: DEAL_STEPS, launch: LAUNCH_STEPS, placement: PLACEMENT_STEPS } as const;
const recOf = (s: AppState, flow: SkipFlow, id: string): Deal | Launch | Placement | undefined =>
  flow === "deal" ? s.deals.find((x) => x.id === id) : flow === "launch" ? s.launches.find((x) => x.id === id) : s.placements.find((x) => x.id === id);

/** What any step of a record needs, today. */
export function stepNeeds(s: AppState, flow: SkipFlow, id: string, step: number): Need[] {
  if (flow === "deal") {
    const d = s.deals.find((x) => x.id === id);
    const h = d && s.houses.find((x) => x.id === d.houseId);
    const p = d && s.people.find((x) => x.id === d.ownerId);
    return d && h && p && DEAL_STEPS[step] ? DEAL_STEPS[step].needs(d, h, p) : [];
  }
  if (flow === "launch") {
    const l = s.launches.find((x) => x.id === id);
    const c = l && launchCtx(s, l);
    return c && LAUNCH_STEPS[step] ? LAUNCH_STEPS[step].needs(c) : [];
  }
  const p = s.placements.find((x) => x.id === id);
  const c = p && placementCtx(s, p);
  return c && PLACEMENT_STEPS[step] ? PLACEMENT_STEPS[step].needs(c) : [];
}

export const stepName = (s: AppState, flow: SkipFlow, id: string, step: number) =>
  flow === "deal" ? stepTitle(step, s.deals.find((x) => x.id === id)) : STEPS[flow][step]?.title ?? "";

/** The unfinished steps a jump ahead to `to` would pass, each with what it still needs. Empty: nothing to ask. */
export function jumpSkips(s: AppState, flow: SkipFlow, id: string, to: number): { step: number; title: string; missing: string[] }[] {
  const r = recOf(s, flow, id);
  if (!r) return [];
  // Only steps from where the record is now: going back to look at an earlier step never asks.
  const from = Math.min(r.step, STEPS[flow].length - 1);
  return stepsJumped(r.completed, to)
    .filter((step) => step >= from)
    .map((step) => ({ step, title: stepName(s, flow, id, step), missing: stepNeeds(s, flow, id, step).filter((n) => !n.ok).map((n) => n.label) }))
    .filter((x) => x.missing.length > 0);
}

/** Jump ahead to `to`, saving a skip (with the reason) for every unfinished step passed on the way. */
export function skipAhead(s: AppState, flow: SkipFlow, id: string, to: number, reason: string, now: string): AppState {
  const r = recOf(s, flow, id);
  if (!r || !reason.trim()) return s;
  const where = whereOf(s, flow, r);
  let state = s;
  for (const j of jumpSkips(s, flow, id, to)) state = noteSkip(state, { flow, id, step: j.step, title: j.title, where: where.text, reason, missing: j.missing, links: where.links }, now);
  const max = STEPS[flow].length - 1;
  const key = flow === "deal" ? "deals" : flow === "launch" ? "launches" : "placements";
  return { ...state, [key]: (state[key] as (Deal | Launch | Placement)[]).map((x) => (x.id === id ? { ...x, step: Math.max(0, Math.min(to, max)), savedAt: now } : x)) } as AppState;
}

function whereOf(s: AppState, flow: SkipFlow, r: Deal | Launch | Placement): { text: string; links: Pick<Activity, "personId" | "houseId" | "dealId" | "launchId" | "placementId"> } {
  if (flow === "placement") {
    const p = r as Placement;
    return { text: s.people.find((x) => x.id === p.personId)?.name ?? "Applicant", links: { personId: p.personId, placementId: p.id, houseId: p.houseId } };
  }
  const h = s.houses.find((x) => x.id === r.houseId);
  if (flow === "deal") return { text: h?.address ?? "Deal", links: { houseId: r.houseId, dealId: r.id, personId: (r as Deal).ownerId } };
  return { text: h?.address ?? "Launch", links: { houseId: r.houseId, launchId: r.id } };
}

// ---------- Run homes: marking the monthly rhythm ----------

const actId = (now: string, k: string) => `act-rhythm-${Date.parse(now) || 0}-${k}`;

export function markRhythm(s: AppState, houseId: string, ym: string, key: string, done: boolean, now: string): AppState {
  return {
    ...s,
    houses: s.houses.map((h) => {
      if (h.id !== houseId) return h;
      const m = h.rhythm?.[ym] ?? {};
      const doneMap = { ...(m.done ?? {}) };
      if (done) doneMap[key] = now;
      else delete doneMap[key];
      return { ...h, rhythm: { ...(h.rhythm ?? {}), [ym]: { ...m, done: doneMap } } };
    }),
  };
}

export function skipRhythm(s: AppState, houseId: string, ym: string, key: string, reason: string, now: string): AppState {
  const h = s.houses.find((x) => x.id === houseId);
  const item = RHYTHM.find((x) => x.key === key);
  if (!h || !item || !reason.trim()) return s;
  const m = h.rhythm?.[ym] ?? {};
  const house: House = { ...h, rhythm: { ...(h.rhythm ?? {}), [ym]: { ...m, skipped: { ...(m.skipped ?? {}), [key]: { at: now, reason: reason.trim() } } } } };
  const a: Activity = { id: actId(now, key), orgId: s.org.id, at: now, kind: "step", text: `Skipped "${item.label}" for ${h.address} (${ym}). Why: ${reason.trim()}.`, houseId };
  return { ...s, houses: s.houses.map((x) => (x.id === houseId ? house : x)), activities: [a, ...s.activities] };
}

// ---------- the tracker ----------

export type TrackSkip = { step: string; reason: string; at: string; missing: string[] };
export type TrackRow = {
  key: string;
  kind: "Deal" | "Launch" | "Member" | "House";
  title: string;
  sub: string;
  href: string;
  skipped: TrackSkip[];
  overdue: { text: string; due: string }[];
  next: string;
};

const prevYm = (ym: string) => {
  const y = Number(ym.slice(0, 4));
  const m = Number(ym.slice(5, 7));
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
};

function nextOf(s: AppState, flow: SkipFlow, r: Deal | Launch | Placement, done: boolean, doneText: string) {
  if (done) return doneText;
  const max = STEPS[flow].length - 1;
  const i = Math.min(r.step, max);
  const first = stepNeeds(s, flow, r.id, i).find((n) => !n.ok);
  return `Step ${i + 1}: ${stepName(s, flow, r.id, i)}${first ? ` · ${first.label}` : ""}`;
}

export function trackerRows(s: AppState, today: string): TrackRow[] {
  const rows: TrackRow[] = [];
  const late = (match: (t: AppState["tasks"][number]) => boolean) =>
    s.tasks.filter((t) => !t.done && t.due && t.due < today && match(t)).map((t) => ({ text: t.title, due: t.due! }));
  const skipsOf = (flow: SkipFlow, r: Deal | Launch | Placement): TrackSkip[] =>
    openSkips(r.skips, (step) => stepNeeds(s, flow, r.id, step)).map((x) => ({ step: stepName(s, flow, r.id, x.step), reason: x.skip.reason, at: x.skip.at, missing: x.missing }));

  for (const d of s.deals) {
    if (d.status === "lost") continue;
    const h = s.houses.find((x) => x.id === d.houseId);
    const owner = s.people.find((x) => x.id === d.ownerId);
    rows.push({ key: d.id, kind: "Deal", title: h?.address ?? "Deal", sub: `Deal · ${owner?.name ?? "Owner"}`, href: `/deals/${d.id}`, skipped: skipsOf("deal", d), overdue: d.status === "active" ? late((t) => t.dealId === d.id) : [], next: nextOf(s, "deal", d, d.status === "signed", "Signed") });
  }
  for (const l of s.launches) {
    const h = s.houses.find((x) => x.id === l.houseId);
    rows.push({ key: l.id, kind: "Launch", title: h?.address ?? "Launch", sub: "Launch", href: `/launch/${l.id}`, skipped: skipsOf("launch", l), overdue: l.status === "active" ? late((t) => t.launchId === l.id) : [], next: nextOf(s, "launch", l, l.status === "open", "Open") });
  }
  for (const p of s.placements) {
    if (p.status === "declined" || p.status === "withdrawn") continue;
    const who = s.people.find((x) => x.id === p.personId);
    rows.push({ key: p.id, kind: "Member", title: who?.name ?? "Applicant", sub: "Joining steps", href: `/members/${p.personId}`, skipped: skipsOf("placement", p), overdue: p.status === "active" ? late((t) => t.placementId === p.id) : [], next: nextOf(s, "placement", p, p.status === "moved_in", "Moved in") });
  }

  const ym = ymOf(today);
  for (const h of s.houses.filter(runsRhythm)) {
    const opened = s.launches.find((l) => l.id === h.launchId)?.openedAt ?? h.createdAt;
    // Last month's leftovers count once the house used the rhythm that month (not before it existed).
    const last = prevYm(ym);
    const months = [ym, ...(ymOf(opened) <= last && h.rhythm?.[last] ? [last] : [])];
    const overdue: TrackRow["overdue"] = [];
    const skipped: TrackSkip[] = [];
    let next: { label: string; due: string } | null = null;
    for (const m of months) {
      for (const item of RHYTHM) {
        const st = rhythmState(h, m, item, today);
        const due = rhythmDue(h, m, item);
        if (st === "overdue" && ymOf(opened) <= m) overdue.push({ text: item.label, due });
        if (st === "skipped" && m === ym) skipped.push({ step: item.label, reason: h.rhythm![m].skipped![item.key].reason, at: h.rhythm![m].skipped![item.key].at, missing: [] });
        if (st === "open" && m === ym && (!next || due < next.due)) next = { label: item.label, due };
      }
    }
    rows.push({ key: h.id, kind: "House", title: h.address, sub: "Run houses · this month", href: `/houses/${h.id}#this-month`, skipped, overdue, next: next ? next.label : "This month's list is done" });
  }

  return rows
    .filter((r) => r.skipped.length || r.overdue.length)
    .sort((a, b) => (oldest(a) < oldest(b) ? -1 : 1));
}

const oldest = (r: TrackRow) => [...r.overdue.map((o) => o.due), ...r.skipped.map((k) => k.at.slice(0, 10))].sort()[0] ?? "9";
