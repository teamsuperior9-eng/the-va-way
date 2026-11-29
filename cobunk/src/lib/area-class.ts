// The Open Door, Chapter 2.2: real estate comes in three classes, and you search class B. The book tells the
// classes apart by how old the houses are: class A 1 to 4 years old, class B built 5 to 10 years ago, class C
// older. The helper reads "Built in" on each Zillow listing, so Leads can show which class a house's area
// looks like. A hint only: nothing is filtered out by it.

import type { AppState } from "./types";

export type AreaClass = "A" | "B" | "C";

/** A year a house could have been built in, else undefined. */
export function builtYear(raw: unknown): number | undefined {
  const y = typeof raw === "number" ? raw : Number(String(raw ?? "").trim());
  return Number.isInteger(y) && y >= 1800 && y <= 2100 ? y : undefined;
}

/** The class a house's age points to, and a short tag for it: "Built 2018 · class B". */
export function areaClass(yearBuilt: unknown, now: string): { cls: AreaClass; age: number; tag: string } | null {
  const y = builtYear(yearBuilt);
  if (!y) return null;
  const age = Math.max(0, new Date(now).getFullYear() - y);
  if (age <= 4) return { cls: "A", age, tag: `Built ${y} · class A, brand new` };
  if (age <= 10) return { cls: "B", age, tag: `Built ${y} · class B` };
  return { cls: "C", age, tag: `Built ${y} · older than class B` };
}

/** Puts the year built on the lead's house and on the post, where they don't have one yet. */
export function withYearBuilt(s: AppState, at: { leadId?: string; postId?: string }, raw: unknown): AppState {
  const yearBuilt = builtYear(raw);
  if (!yearBuilt) return s;
  const houseId = at.leadId ? s.leads.find((l) => l.id === at.leadId)?.houseId : undefined;
  const houseNeeds = !!houseId && s.houses.some((h) => h.id === houseId && !h.yearBuilt);
  const postNeeds = !!at.postId && s.posts.some((p) => p.id === at.postId && !p.yearBuilt);
  if (!houseNeeds && !postNeeds) return s;
  return {
    ...s,
    houses: houseNeeds ? s.houses.map((h) => (h.id === houseId ? { ...h, yearBuilt } : h)) : s.houses,
    posts: postNeeds ? s.posts.map((p) => (p.id === at.postId ? { ...p, yearBuilt } : p)) : s.posts,
  };
}

/** The year built saved on any of these (a house, a post), if any. */
export const yearOf = (...from: (object | undefined)[]): number | undefined => {
  for (const o of from) {
    const y = builtYear((o as { yearBuilt?: unknown } | undefined)?.yearBuilt);
    if (y) return y;
  }
  return undefined;
};
