// Reads data saved in the browser by any stage and brings it up to the current shape.

import type { AppState } from "./types";
import { seed } from "./seed";

type Saved = { version: number } & Omit<Partial<AppState>, "version">;

const STAGE3 = ["accounts", "payments", "bills", "deposits", "loans", "repairs", "vendors", "turnovers", "safety", "policies", "incidents", "docs", "files", "messages"] as const;

/** Saved data as the app uses it now, or null if it isn't CoBunk data we know. */
export function fromSaved(raw: unknown): AppState | null {
  const s = raw as Saved | null;
  if (!s || typeof s !== "object") return null;
  if (s.version === 3) return s as AppState;
  if (s.version === 1 || s.version === 2) return upgrade(s);
  return null;
}

/**
 * Data saved by an earlier stage keeps everything it had and gets the sample records for
 * what's new: stage 2 (launches, placements, partners, calendar, settings) and stage 3
 * (money, upkeep, documents, inbox).
 */
function upgrade(old: Saved): AppState {
  const fresh = seed();
  const s = { ...fresh, ...old, version: 3 } as AppState;
  if (old.version === 1) Object.assign(s, { launches: fresh.launches, placements: fresh.placements, agencies: fresh.agencies, events: fresh.events, settings: fresh.settings });
  s.settings = { ...fresh.settings, ...s.settings, money: s.settings.money ?? fresh.settings.money, supportServices: s.settings.supportServices ?? false };
  for (const k of STAGE3) (s as Record<string, unknown>)[k] = old[k] ?? fresh[k];
  // People, house details and tasks the stage 3 samples refer to.
  const ids = new Set(s.people.map((p) => p.id));
  s.people = [...s.people, ...fresh.people.filter((p) => !ids.has(p.id))];
  s.houses = s.houses.map((h) => {
    const f = fresh.houses.find((x) => x.id === h.id);
    return f ? { ...h, lease: h.lease ?? f.lease, defaultPlan: h.defaultPlan ?? f.defaultPlan } : h;
  });
  const tids = new Set(s.tasks.map((t) => t.id));
  s.tasks = [...s.tasks, ...fresh.tasks.filter((t) => (t.id === "t10" || t.id === "t11") && !tids.has(t.id))];
  return s;
}
