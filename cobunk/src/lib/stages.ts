// The member lifecycle's stages, defined once: from the first "is the room available?" to the day they
// move out. Members, the waitlist, Today, the partner portal and the member app all name a person's stage
// from here, so it means the same thing everywhere (docs/MEMBERS_TODAY_REDESIGN.md).
//
// A stage is worked out from the records (the placement, the bed, the notice): there's no stage field to
// keep in step. lifecycle.ts adds the rest (who's stuck, what each one waits on).

import type { Placement, TaskOwner } from "./types";

export type StageKey =
  | "interested"
  | "applied"
  | "documents"
  | "decision"
  | "ready"
  | "moving_in"
  | "living"
  | "leaving"
  | "moved_out"
  | "declined"
  | "withdrew";

export type StageDef = {
  key: StageKey;
  label: string;
  /** For a chip: "Documents needed". */
  status: string;
  /** chip tone (globals.css .chip.g/.y/.r/.b/.dark) */
  tone: "" | "g" | "y" | "r" | "b" | "dark";
  owner: TaskOwner;
  /** What happens here, in a line. */
  what: string;
  /** Flagged as stuck after this many days with no change. 0: never. */
  days: number;
  /** On the way in (the funnel), living there, or closed. */
  part: "joining" | "member" | "closed";
};

export const STAGES: StageDef[] = [
  { key: "interested", label: "Interested", status: "New", tone: "", owner: "VA", part: "joining", days: 3, what: "Asked about a room. Quick pre-screen, the tour video, and onto the waitlist." },
  { key: "applied", label: "Applied", status: "Applied", tone: "b", owner: "VA", part: "joining", days: 2, what: "The Member Application, the same questions for everyone." },
  { key: "documents", label: "Documents", status: "Documents needed", tone: "y", owner: "VA", part: "joining", days: 3, what: "Photo ID, proof of income from any lawful source, background check consent." },
  { key: "decision", label: "Decision", status: "Screening", tone: "b", owner: "Owner", part: "joining", days: 1, what: "Checked against your written screening rules. A no names the rule." },
  { key: "ready", label: "Ready to move in", status: "Approved", tone: "g", owner: "VA", part: "joining", days: 3, what: "Bed held, agreement signed, hold payment and deposit in, move-in details sent." },
  { key: "moving_in", label: "Moving in", status: "Moving in", tone: "g", owner: "House manager", part: "joining", days: 2, what: "Keys, the walk-through and inventory, first rent logged, welcome." },
  { key: "living", label: "Living here", status: "Member", tone: "dark", owner: "House manager", part: "member", days: 0, what: "Rent, chores, repairs and check-ins. The first 30 days get extra care." },
  { key: "leaving", label: "Leaving", status: "Notice given", tone: "y", owner: "House manager", part: "member", days: 0, what: "Notice given. The bed is offered to the waitlist for the day it opens." },
  { key: "moved_out", label: "Moved out", status: "Moved out", tone: "", owner: "Bookkeeper", part: "closed", days: 0, what: "Move-out inspection, deposit back or itemized within 14 days, turnover." },
  { key: "declined", label: "Not approved", status: "Not approved", tone: "r", owner: "VA", part: "closed", days: 0, what: "Based on a written rule, with the notice sent." },
  { key: "withdrew", label: "Withdrew", status: "Withdrew", tone: "", owner: "VA", part: "closed", days: 0, what: "Left the waitlist." },
];

export const STAGE: Record<StageKey, StageDef> = Object.fromEntries(STAGES.map((d) => [d.key, d])) as Record<StageKey, StageDef>;
/** The stages in order, the way the funnel shows them. */
export const FLOW: StageKey[] = ["interested", "applied", "documents", "decision", "ready", "moving_in", "living", "leaving", "moved_out"];
export const JOINING: StageKey[] = FLOW.filter((k) => STAGE[k].part === "joining");

/**
 * Where a placement stands. Steps past the decision with no approval stay at Decision: nobody is
 * ready to move in without one (the old screens could skip past it).
 */
export function placementStage(p: Pick<Placement, "status" | "decision" | "step">): StageKey {
  if (p.status === "withdrawn") return "withdrew";
  if (p.status === "declined" || p.decision === "declined") return "declined";
  if (p.status === "moved_in") return "living";
  if (p.decision === "approved") return p.step >= 5 ? "moving_in" : "ready";
  if (p.step <= 0) return "interested";
  if (p.step === 1) return "applied";
  if (p.step === 2) return "documents";
  return "decision";
}

/** The step in the guided placement each joining stage works on. */
export const STAGE_STEP: Partial<Record<StageKey, number>> = { interested: 0, applied: 1, documents: 2, decision: 3, ready: 4, moving_in: 5 };
