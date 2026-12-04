// No skipped steps: moving past a step with unfinished items asks "Skip it? Why?", and the skip is
// saved on the record (deal, launch or placement) with the reason and what was left, plus a line
// in its history. A skip stays open until everything that step needs is done.

import type { Activity, AppState, Deal, Launch, Placement, StepSkip } from "./types";
import type { Need } from "./flow";

export type SkipFlow = "deal" | "launch" | "placement";
const LIST = { deal: "deals", launch: "launches", placement: "placements" } as const;

let n = 0;
const skipId = (now: string) => `act-skip-${Date.parse(now) || 0}-${(n++).toString(36)}`;

type Rec = Deal | Launch | Placement;
function mapRec(s: AppState, flow: SkipFlow, id: string, fn: (r: Rec) => Rec, now: string): AppState {
  const key = LIST[flow];
  return { ...s, [key]: (s[key] as Rec[]).map((r) => (r.id === id ? { ...fn(r), savedAt: now } : r)) } as AppState;
}

/** The history line for a skip. */
export function skipText(step: string, where: string, reason: string, missing: string[]) {
  return `Skipped "${step}" for ${where}. Why: ${reason.trim()}. Not done: ${missing.join("; ")}.`;
}

/** Saves a skip on the record and in its history. */
export function noteSkip(
  s: AppState,
  i: { flow: SkipFlow; id: string; step: number; title: string; where: string; reason: string; missing: string[]; links: Pick<Activity, "personId" | "houseId" | "dealId" | "launchId" | "placementId"> },
  now: string,
): AppState {
  const skip: StepSkip = { step: i.step, at: now, reason: i.reason.trim(), missing: i.missing };
  const state = mapRec(s, i.flow, i.id, (r) => ({ ...r, skips: [...(r.skips ?? []), skip] }), now);
  const a: Activity = { id: skipId(now), orgId: s.org.id, at: now, kind: "step", text: skipText(i.title, i.where, i.reason, i.missing), ...i.links };
  return { ...state, activities: [a, ...state.activities] };
}

/** Steps before `to` that aren't done yet: what jumping ahead to `to` would skip. */
export function stepsJumped(completed: number[], to: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < to; i++) if (!completed.includes(i)) out.push(i);
  return out;
}

/** Each step's latest skip, while that step still has unfinished items (needsOf gives them today). */
export function openSkips(skips: StepSkip[] | undefined, needsOf: (step: number) => Need[]): { step: number; skip: StepSkip; missing: string[] }[] {
  const latest = new Map<number, StepSkip>();
  for (const k of skips ?? []) if (!latest.has(k.step) || latest.get(k.step)!.at <= k.at) latest.set(k.step, k);
  return [...latest.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([step, skip]) => ({ step, skip, missing: needsOf(step).filter((x) => !x.ok).map((x) => x.label) }))
    .filter((x) => x.missing.length > 0);
}
