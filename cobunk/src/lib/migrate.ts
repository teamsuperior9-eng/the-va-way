// Reads data saved in the browser by any stage and brings it up to the current shape.

import type { AppState, Settings } from "./types";
import { seed } from "./seed";

type Saved = { version: number } & Omit<Partial<AppState>, "version">;

const STAGE4 = ["campaigns", "enrollments", "posts"] as const;
/** Automations & AI, added later without a new version. */
const AUTOMATIONS = ["workflows", "workflowRuns", "toSend", "alerts"] as const;
const STAGE3 = ["accounts", "payments", "bills", "deposits", "repairs", "vendors", "turnovers", "safety", "policies", "incidents", "docs", "files", "messages"] as const;

/** Saved data as the app uses it now, or null if it isn't CoBunk data we know. */
export function fromSaved(raw: unknown): AppState | null {
  const s = raw as Saved | null;
  if (!s || typeof s !== "object") return null;
  if (s.version === 4) return withoutGrow(withDocSources(withAutomations(withMemberApp(s as AppState))));
  if (s.version === 1 || s.version === 2 || s.version === 3) return upgrade(s);
  return null;
}

/**
 * Data saved by an earlier stage keeps everything it had and gets the sample records for
 * what's new: stage 2 (launches, placements, partners, calendar, settings), stage 3
 * (money, upkeep, documents, inbox) and stage 4 (campaigns and the Facebook finder).
 */
function upgrade(old: Saved): AppState {
  const fresh = seed();
  const s = { ...fresh, ...old, version: 4 } as AppState;
  if (old.version === 1) Object.assign(s, { launches: fresh.launches, placements: fresh.placements, agencies: fresh.agencies, events: fresh.events, settings: fresh.settings });
  const { grow: _oldGrow, ...oldSettings } = s.settings as Settings & { grow?: unknown };
  void _oldGrow;
  s.settings = { ...fresh.settings, ...oldSettings, memberApp: s.settings.memberApp ?? fresh.settings.memberApp, money: s.settings.money ?? fresh.settings.money, supportServices: s.settings.supportServices ?? false, outreach: s.settings.outreach ?? fresh.settings.outreach, finder: s.settings.finder ?? fresh.settings.finder };
  for (const k of [...STAGE3, ...STAGE4, ...AUTOMATIONS]) (s as Record<string, unknown>)[k] = old[k] ?? fresh[k];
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

/** The Grow plan module was removed, so saved data no longer keeps settings.grow. */
function withoutGrow(s: AppState): AppState {
  if (!("grow" in (s.settings ?? {}))) return s;
  const { grow: _grow, ...settings } = s.settings as Settings & { grow?: unknown };
  void _grow;
  return { ...s, settings: settings as Settings };
}

/** Stage 6 added the member app's settings without a new version. */
function withMemberApp(s: AppState): AppState {
  if (s.settings?.memberApp) return s;
  return { ...s, settings: { ...s.settings, memberApp: seed().settings.memberApp } };
}

/** Automations & AI added workflows, their runs and the To send list without a new version. */
function withAutomations(s: AppState): AppState {
  if (AUTOMATIONS.every((k) => Array.isArray(s[k]))) return s;
  const fresh = seed();
  const out = { ...s } as AppState;
  for (const k of AUTOMATIONS) if (!Array.isArray(out[k])) (out as Record<string, unknown>)[k] = fresh[k];
  return out;
}

/** Documents added source documents (built once, sent many times) without a new version. */
function withDocSources(s: AppState): AppState {
  if (Array.isArray(s.docSources)) return s;
  return { ...s, docSources: seed().docSources };
}
