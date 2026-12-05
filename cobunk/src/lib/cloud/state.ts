// Turns the app's state into Firestore documents and back. Pure functions with tests.
//
// Each list in AppState (people, houses, tasks...) is a collection under orgs/{orgId}/, one
// document per record. Settings live in orgs/{orgId}/meta/settings and the company's name in
// orgs/{orgId}. After every change the store writes only the records that change touched:
// the ops functions return new objects for what they change and keep the rest as they were.

import type { AppState, Org, Settings } from "../types";
import { seed } from "../seed";
import { defaultSettings } from "../settings-data";

export const LISTS = [
  "people", "houses", "leads", "deals", "activities", "tasks", "launches", "placements", "agencies", "events",
  "accounts", "payments", "bills", "deposits", "repairs", "vendors", "turnovers", "safety", "policies",
  "incidents", "docs", "docSources", "files", "messages", "campaigns", "enrollments", "posts",
  "workflows", "workflowRuns", "toSend", "alerts",
] as const satisfies readonly (keyof AppState)[];
export type ListKey = (typeof LISTS)[number];
// Fails to compile if AppState gains a list that isn't saved above.
type Unsaved = Exclude<keyof AppState, ListKey | "version" | "org" | "settings">;
const everyListSaved: [Unsaved] extends [never] ? true : Unsaved = true;
void everyListSaved;

type Rec = Record<string, unknown>;

/** Lists whose records are keyed by something other than `id`. */
const KEY_FIELD: Partial<Record<ListKey, string>> = { safety: "houseId" };
/** Lists whose records don't carry `orgId` in the app (it is added in Firestore for the rules). */
const NO_ORG = new Set<ListKey>(["safety"]);
/** Field that keeps each list in the same order as in the app. */
export const ORDER = "_o";

export function recordId(list: ListKey, r: Rec): string {
  return String(r[KEY_FIELD[list] ?? "id"]);
}

export function toDoc(r: Rec, orgId: string, order: number): Rec {
  return { ...r, orgId, [ORDER]: order };
}

export function fromDoc(list: ListKey, data: Rec): Rec {
  const { [ORDER]: _o, ...rest } = data;
  void _o;
  if (NO_ORG.has(list)) delete rest.orgId;
  return rest;
}

/** A write relative to orgs/{orgId}: `[]` is the company document itself. */
export type Write =
  | { kind: "set"; path: string[]; data: Rec; merge?: boolean }
  | { kind: "delete"; path: string[] };

/** The order key of every record we know about, by list. */
export type Orders = Map<ListKey, Map<string, number>>;

function listOf(s: AppState, list: ListKey): Rec[] {
  return (s[list] as unknown as Rec[]) ?? [];
}

/** Order keys for `next`, keeping known ones and fitting new records between their neighbours. */
export function orderKeys(ids: string[], known: Map<string, number>): { keys: number[]; renumbered: boolean } {
  const kept = ids.map((id) => known.get(id));
  const seen = kept.filter((k): k is number => k !== undefined);
  const rising = seen.every((k, i) => i === 0 || k > seen[i - 1]);
  if (!rising) return { keys: ids.map((_, i) => i), renumbered: true };
  const keys = [...kept] as (number | undefined)[];
  const maxKnown = seen.length ? Math.max(...seen) : -1;
  let i = 0;
  while (i < keys.length) {
    if (keys[i] !== undefined) { i++; continue; }
    let j = i;
    while (j < keys.length && keys[j] === undefined) j++;
    const run = j - i;
    const lo = i > 0 ? keys[i - 1] : undefined;
    const hi = j < keys.length ? keys[j] : undefined;
    for (let n = 0; n < run; n++) {
      keys[i + n] =
        lo === undefined && hi === undefined ? maxKnown + 1 + n
        : lo === undefined ? (hi as number) - (run - n)
        : hi === undefined ? lo + 1 + n
        : lo + ((hi - lo) * (n + 1)) / (run + 1);
    }
    i = j;
  }
  return { keys: keys as number[], renumbered: false };
}

/** What to write to Firestore so it matches `next`. Updates `orders` in place. */
export function diffState(prev: AppState, next: AppState, orders: Orders): Write[] {
  const writes: Write[] = [];
  for (const list of LISTS) {
    const a = listOf(prev, list);
    const b = listOf(next, list);
    if (a === b) continue;
    const before = new Map(a.map((r) => [recordId(list, r), r]));
    const known = orders.get(list) ?? new Map<string, number>();
    const ids = b.map((r) => recordId(list, r));
    const { keys, renumbered } = orderKeys(ids, known);
    const after = new Map<string, number>();
    b.forEach((r, i) => {
      const id = ids[i];
      after.set(id, keys[i]);
      if (renumbered || before.get(id) !== r || known.get(id) !== keys[i]) {
        writes.push({ kind: "set", path: [list, id], data: toDoc(r, next.org.id, keys[i]) });
      }
    });
    for (const id of before.keys()) if (!after.has(id)) writes.push({ kind: "delete", path: [list, id] });
    orders.set(list, after);
  }
  if (prev.settings !== next.settings) writes.push({ kind: "set", path: ["meta", "settings"], data: settingsDoc(next) });
  if (prev.org !== next.org) {
    writes.push({ kind: "set", path: [], data: { name: next.org.name, city: next.org.city, ownerName: next.org.ownerName }, merge: true });
  }
  return writes;
}

export function settingsDoc(s: AppState): Rec {
  return { version: s.version, settings: s.settings };
}

/** Every write needed to save a whole company's records (used when a company is created). */
export function allWrites(s: AppState, orders: Orders): Write[] {
  const writes: Write[] = [{ kind: "set", path: ["meta", "settings"], data: settingsDoc(s) }];
  for (const list of LISTS) {
    const map = new Map<string, number>();
    listOf(s, list).forEach((r, i) => {
      const id = recordId(list, r);
      map.set(id, i);
      writes.push({ kind: "set", path: [list, id], data: toDoc(r, s.org.id, i) });
    });
    orders.set(list, map);
  }
  return writes;
}

/** Builds the app's state from what was read. Missing settings fall back to the defaults. */
export function assemble(org: Org, meta: Rec | undefined, lists: Partial<Record<ListKey, Rec[]>>): AppState {
  // The Grow plan was removed; drop the setting companies already have saved.
  const { grow: _oldGrow, ...saved } = (meta?.settings ?? {}) as Partial<Settings> & { grow?: unknown };
  void _oldGrow;
  const base = defaultSettings();
  const settings: Settings = {
    ...base,
    ...saved,
    money: { ...base.money, ...saved.money },
    outreach: { ...base.outreach, ...saved.outreach },
    memberApp: { ...base.memberApp, ...saved.memberApp },
  };
  const out: Rec = { version: 4, org, settings };
  for (const list of LISTS) out[list] = lists[list] ?? [];
  return out as unknown as AppState;
}

/** A new company: empty, or the sample company's records moved into it. */
export function newCompanyState(org: Org, sample: boolean): AppState {
  if (!sample) return assemble(org, undefined, {});
  const s = seed();
  const out: Rec = { ...s, org, settings: { ...s.settings, outreach: { ...s.settings.outreach, mailingAddress: "" } } };
  for (const list of LISTS) {
    out[list] = listOf(s, list).map((r) => ("orgId" in r ? { ...r, orgId: org.id } : r));
  }
  return out as unknown as AppState;
}
