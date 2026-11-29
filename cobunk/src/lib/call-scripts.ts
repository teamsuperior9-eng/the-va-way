// Scripts on screen while you call. Brandi Jones's words, exactly as she wrote or said them: her
// Launch Pack scripts (launch-pack-data.ts) and the scripts she gives out loud in her lessons, as the
// operating manual prints them (book-scripts-data.ts). Nothing here is reworded, shortened or new.
//
// situationFor picks the right one for who you're calling and where they are (an owner on a first
// call, a caseworker, someone asking about a room, a member...). Where no script fits, none shows.

import type { AppState, Person } from "./types";
import { LP_FILES } from "./launch-pack-data";
import { BOOK_SCRIPTS } from "./book-scripts-data";
import { DEAL_STEPS } from "./deal-steps";

export type ScriptGroup = "owners" | "partners" | "applicants" | "members";
export const SCRIPT_GROUP_LABEL: Record<ScriptGroup, string> = {
  owners: "Owners and landlords",
  partners: "Caseworkers and agencies",
  applicants: "Inquiries and applicants",
  members: "Members",
};

export type CallScript = { id: string; title: string; group: ScriptGroup; body: string };

const lpPiece = (fileId: string, n: number) => {
  const f = LP_FILES.find((x) => x.id === fileId);
  const p = f?.pieces?.[n - 1];
  if (!f || !p) return null;
  return { title: p.title?.trim() || f.title, body: p.body };
};

// Which scripts are for calls, and who they're for. Order is the order the switcher lists them.
const PICKS: { id: string; group: ScriptGroup }[] = [
  // owners and landlords
  { id: "bk-3-02-1", group: "owners" },
  { id: "lp-05-1", group: "owners" },
  { id: "lp-32-1", group: "owners" },
  { id: "bk-3-04-1", group: "owners" },
  { id: "bk-3-04-2", group: "owners" },
  { id: "bk-3-05-1", group: "owners" },
  { id: "bk-3-05-2", group: "owners" },
  { id: "bk-3-06-1", group: "owners" },
  { id: "bk-3-06-2", group: "owners" },
  { id: "bk-3-06-3", group: "owners" },
  { id: "bk-3-06-4", group: "owners" },
  { id: "bk-5-01-5", group: "owners" },
  { id: "bk-7-07-2", group: "owners" },
  // caseworkers and agencies
  { id: "bk-4-03-4", group: "partners" },
  { id: "bk-4-03-5", group: "partners" },
  { id: "bk-4-03-1", group: "partners" },
  { id: "bk-4-03-2", group: "partners" },
  { id: "bk-4-03-3", group: "partners" },
  { id: "bk-4-04-1", group: "partners" },
  { id: "bk-4-05-1", group: "partners" },
  { id: "bk-4-05-2", group: "partners" },
  { id: "bk-4-05-3", group: "partners" },
  { id: "bk-4-05-4", group: "partners" },
  { id: "lp-42-4-1", group: "partners" },
  { id: "lp-42-1-1", group: "partners" },
  { id: "lp-36-2", group: "partners" },
  { id: "bk-4-03-6", group: "partners" },
  { id: "bk-4-08-1", group: "partners" },
  { id: "bk-4-08-2", group: "partners" },
  { id: "bk-4-08-3", group: "partners" },
  // inquiries and applicants
  { id: "lp-04-1", group: "applicants" },
  { id: "lp-08-1", group: "applicants" },
  { id: "lp-43", group: "applicants" },
  { id: "lp-49-1", group: "applicants" },
  { id: "lp-18-1", group: "applicants" },
  // members
  { id: "lp-19-1", group: "members" },
  { id: "lp-12-1", group: "members" },
];

function load(id: string): { title: string; body: string } | null {
  if (id.startsWith("bk-")) {
    const b = BOOK_SCRIPTS.find((x) => x.id === id);
    return b ? { title: b.title, body: b.body } : null;
  }
  const whole = /^lp-([\d-]+?)$/.exec(id);
  const m = /^lp-([\d]+(?:-\d+)?)-(\d+)$/.exec(id);
  if (m) {
    const piece = lpPiece(m[1], Number(m[2]));
    if (piece) return piece;
  }
  // A whole Launch Pack file that has no pieces (a guide), e.g. lp-43.
  const f = whole ? LP_FILES.find((x) => x.id === whole[1]) : undefined;
  return f?.text ? { title: f.title, body: f.text } : null;
}

/** Every call script, once each (the same words said in two chapters show once). */
export const CALL_SCRIPTS: CallScript[] = (() => {
  const seen = new Set<string>();
  const out: CallScript[] = [];
  for (const p of PICKS) {
    const s = load(p.id);
    if (!s || seen.has(s.body.trim())) continue;
    seen.add(s.body.trim());
    out.push({ id: p.id, group: p.group, title: s.title, body: s.body });
  }
  return out;
})();

export const scriptById = (id: string) => CALL_SCRIPTS.find((x) => x.id === id);

export type CallSituation =
  | "owner_first" | "owner_meeting" | "owner_lease" | "owner_buy" | "landlord"
  | "caseworker" | "agency" | "caseworker_opening"
  | "inquiry" | "applicant" | "member" | "member_cancel";

/** Each situation's scripts, the first one shown by default. */
export const SITUATIONS: Record<CallSituation, { label: string; scripts: string[] }> = {
  owner_first: { label: "Owner, first call", scripts: ["bk-3-02-1", "lp-05-1", "lp-32-1"] },
  owner_meeting: { label: "Owner, the meeting at the property", scripts: ["bk-3-04-1", "bk-3-04-2", "lp-05-1"] },
  owner_lease: { label: "Owner, the application and lease", scripts: ["bk-3-05-1", "bk-3-05-2", "lp-05-1"] },
  owner_buy: { label: "Owner, buying with seller financing", scripts: ["bk-7-07-2", "lp-05-1"] },
  landlord: { label: "Your landlord", scripts: ["bk-3-06-1", "bk-3-06-2", "bk-3-06-3", "bk-3-06-4", "bk-3-05-2", "bk-5-01-5"] },
  caseworker: { label: "Caseworker", scripts: ["bk-4-03-4", "bk-4-03-5", "lp-42-4-1", "lp-42-1-1", "lp-36-2", "bk-4-03-1"] },
  agency: { label: "Calling an agency or hospital", scripts: ["bk-4-05-1", "bk-4-03-3", "bk-4-03-2", "bk-4-04-1", "bk-4-05-2", "bk-4-05-3", "bk-4-05-4", "lp-42-4-1"] },
  caseworker_opening: { label: "Caseworker, a house is opening", scripts: ["bk-4-03-6", "bk-4-08-1", "bk-4-08-2", "bk-4-08-3"] },
  inquiry: { label: "Someone asking about a room", scripts: ["lp-04-1", "lp-08-1", "lp-49-1", "lp-18-1"] },
  applicant: { label: "Applicant", scripts: ["lp-43", "lp-49-1", "lp-18-1"] },
  member: { label: "Member", scripts: ["lp-19-1", "lp-12-1"] },
  member_cancel: { label: "Ending a member agreement", scripts: ["lp-12-1"] },
};

/** The situation's scripts that exist, in order. */
export function scriptsFor(sit: CallSituation | null): CallScript[] {
  if (!sit) return [];
  return SITUATIONS[sit].scripts.map(scriptById).filter((x): x is CallScript => !!x);
}

/** Where the call happens: the record it's about, when there is one. */
export type CallCtx = { personId: string; houseId?: string; dealId?: string; launchId?: string; placementId?: string; leadId?: string };

function dealSituation(s: AppState, dealId: string): CallSituation | null {
  const d = s.deals.find((x) => x.id === dealId);
  if (!d || d.status === "lost") return null;
  if (d.status === "signed") return "landlord";
  const key = DEAL_STEPS[Math.min(d.step, DEAL_STEPS.length - 1)]?.key;
  if (key === "found" || key === "call") return "owner_first";
  if (key === "numbers" || key === "tour") return "owner_meeting";
  return d.mode === "buy" ? "owner_buy" : "owner_lease";
}

/** The right script set for who you're calling and where they are. null: no script fits. */
export function situationFor(s: AppState, c: CallCtx): CallSituation | null {
  const person: Person | undefined = s.people.find((x) => x.id === c.personId);
  if (!person) return null;
  const roles = person.roles;

  if (c.dealId) return dealSituation(s, c.dealId);
  if (c.launchId) {
    const l = s.launches.find((x) => x.id === c.launchId);
    const h = l && s.houses.find((x) => x.id === l.houseId);
    if (roles.includes("caseworker")) return "caseworker_opening";
    if (h?.ownerId === person.id || roles.includes("landlord")) return "landlord";
    return null;
  }
  if (c.placementId) {
    const p = s.placements.find((x) => x.id === c.placementId);
    if (p && p.personId === person.id) return p.status === "moved_in" ? "member" : p.step === 0 ? "inquiry" : "applicant";
    if (roles.includes("caseworker")) return "caseworker";
  }
  if (roles.includes("member")) return "member";
  if (roles.includes("applicant")) {
    const p = s.placements.find((x) => x.personId === person.id && x.status === "active");
    return p && p.step > 0 ? "applicant" : "inquiry";
  }
  if (roles.includes("caseworker")) {
    const a = s.agencies.find((x) => x.id === person.agencyId);
    return a?.call === "not_called" ? "agency" : "caseworker";
  }
  if (roles.includes("owner_lead")) {
    const d = s.deals.find((x) => x.ownerId === person.id && x.status === "active");
    if (d) return dealSituation(s, d.id);
    const lead = s.leads.find((x) => x.personId === person.id);
    return lead?.status === "interested" ? "owner_meeting" : "owner_first";
  }
  if (roles.includes("landlord")) return "landlord";
  return null;
}
