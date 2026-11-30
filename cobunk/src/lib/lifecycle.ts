// Where everyone stands, from the first inquiry to moving out (stages.ts names the stages). Pure functions,
// tested in lifecycle.test.ts. Members, Today and the waitlist read this, so a person's stage, how long
// they've waited and what they wait on are worked out once.

import type { AppState, House, ID, ISO, Person, Placement } from "./types";
import { FLOW, STAGE, placementStage, type StageKey } from "./stages";
import { PLACEMENT_STEPS, placementCtx } from "./placement-steps";
import { screeningOf } from "./screening";

export type MemberRow = {
  personId: ID;
  name: string;
  placementId?: ID;
  stage: StageKey;
  /** Last change: the placement saved, the move-in, the notice. */
  since: ISO;
  /** Days since then. */
  days: number;
  /** No change for longer than the stage allows (Members › Rules). */
  stuck: boolean;
  /** What they're waiting on, first thing first. */
  waitingOn: string[];
  houseId?: ID;
  bedId?: ID;
  caseworkerId?: ID;
  /** Living here: moved in within the last 30 days. */
  firstMonth?: boolean;
  /** Leaving: the move-out day. */
  moveOutOn?: string;
  /** Their member record. */
  href: string;
};

/** Days before someone shows as stuck at a stage: yours from Members › Rules, or the default. */
export const stageDaysOf = (s: Pick<AppState, "settings">, k: StageKey) => s.settings.stageDays?.[k] ?? STAGE[k].days;

const dayMs = 86_400_000;
const daysSince = (iso: string, now: string) => Math.max(0, Math.floor((Date.parse(now) - Date.parse(iso)) / dayMs));
const openNoticeOf = (p: Person) => p.notices?.filter((n) => !n.movedOutAt && !n.cancelledAt).at(-1);
function bedOf(s: AppState, personId: ID): { house: House; bedId: ID } | undefined {
  for (const h of s.houses) for (const r of h.rooms) for (const b of r.beds) if (b.memberId === personId) return { house: h, bedId: b.id };
  return undefined;
}

/** What a placement waits on now: the step's missing items, or the screening rules still open. */
function waitingFor(s: AppState, p: Placement, stage: StageKey, now: string): string[] {
  if (stage === "decision") {
    const sc = screeningOf(s, p, now);
    const out = sc.rows.filter((x) => x.v.result !== "pass").map((x) => (x.v.result === "fail" ? `Doesn't meet: ${x.rule.text}` : x.v.why));
    const c = placementCtx(s, p);
    if (c && !c.bed) out.push("A bed");
    return out;
  }
  const c = placementCtx(s, p);
  const def = PLACEMENT_STEPS[Math.min(p.step, PLACEMENT_STEPS.length - 1)];
  return c && def ? def.needs(c).filter((n) => !n.ok).map((n) => n.label) : [];
}

/** One person's row: their latest placement, or their stay if they live here without one. */
export function rowFor(s: AppState, person: Person, now: string): MemberRow | null {
  const placements = s.placements.filter((p) => p.personId === person.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const p = placements.find((x) => x.status === "active") ?? placements[0];
  const stay = bedOf(s, person.id);
  const notice = openNoticeOf(person);
  const base = { personId: person.id, name: person.name, placementId: p?.id, caseworkerId: p?.caseworkerId };

  // Lives here (moved in through a placement, or added as a member).
  if (stay || (person.roles.includes("member") && (!p || p.status === "moved_in"))) {
    const account = s.accounts.filter((a) => a.personId === person.id).sort((a, b) => b.startOn.localeCompare(a.startOn))[0];
    if (!stay && (account?.endOn || person.notices?.some((n) => n.movedOutAt))) {
      const at = person.notices?.filter((n) => n.movedOutAt).at(-1)?.movedOutAt ?? `${account?.endOn ?? now.slice(0, 10)}T12:00:00.000Z`;
      return { ...base, stage: "moved_out", since: at, days: daysSince(at, now), stuck: false, waitingOn: [], href: `/members/${person.id}` };
    }
    if (notice) {
      return { ...base, stage: "leaving", since: notice.createdAt, days: daysSince(notice.createdAt, now), stuck: false, waitingOn: [`The move-out on ${new Date(`${notice.moveOutOn}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`], houseId: stay?.house.id, bedId: stay?.bedId, moveOutOn: notice.moveOutOn, href: `/members/${person.id}` };
    }
    const since = p?.movedInAt ?? (account ? `${account.startOn}T12:00:00.000Z` : person.createdAt);
    return { ...base, stage: "living", since, days: daysSince(since, now), stuck: false, waitingOn: [], houseId: stay?.house.id, bedId: stay?.bedId, firstMonth: daysSince(since, now) < 30, href: `/members/${person.id}` };
  }
  if (!p) return null;
  const stage = placementStage(p);
  const closed = STAGE[stage].part === "closed";
  const days = daysSince(p.savedAt, now);
  const limit = stageDaysOf(s, stage);
  return {
    ...base, stage, since: p.savedAt, days,
    stuck: !closed && limit > 0 && days > limit,
    waitingOn: closed ? [] : waitingFor(s, p, stage, now),
    houseId: p.houseId, bedId: p.bedId, href: `/members/${person.id}`,
  };
}

/** Everyone on the way in, living here, leaving or gone. Newest change first. */
export function memberRows(s: AppState, now: string): MemberRow[] {
  const ids = new Set([...s.placements.map((p) => p.personId), ...s.people.filter((p) => p.roles.includes("member")).map((p) => p.id)]);
  const out: MemberRow[] = [];
  for (const person of s.people) {
    if (!ids.has(person.id)) continue;
    const r = rowFor(s, person, now);
    if (r) out.push(r);
  }
  return out.sort((a, b) => b.since.localeCompare(a.since));
}

export type StageCount = { key: StageKey; count: number; stuck: number };

/** How many are at each stage, and how many of them are stuck, in the funnel's order. */
export function stageCounts(rows: MemberRow[]): StageCount[] {
  return [...FLOW, "declined" as const, "withdrew" as const].map((key) => {
    const at = rows.filter((r) => r.stage === key);
    return { key, count: at.length, stuck: at.filter((r) => r.stuck).length };
  });
}

/** One person's stage, for a chip anywhere. */
export function stageOfPerson(s: AppState, personId: ID, now: string): StageKey | null {
  const p = s.people.find((x) => x.id === personId);
  return p ? rowFor(s, p, now)?.stage ?? null : null;
}
