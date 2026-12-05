// Stage 2 state changes for filling rooms: applicants and placements, referral partners,
// calendar events and settings. Pure functions, like ops.ts.

import type { Agency, AgencyCall, AppState, ApplicantSource, Bed, House, Person, Placement, RentPlanKind, Settings } from "./types";
import { activity, addDays, dayString, task, uid, updateHouse, updatePerson } from "./ops";
import { PLACEMENT_STEPS, bedName, placementCtx } from "./placement-steps";
import { addDoc, startMembership } from "./ops-run";
import { noteSkip } from "./step-skips";
import { approveProblem, screeningOf, snapshot } from "./screening";
import { applyHold, released } from "./joining";

/** A built-in automation (workflows.ts › BUILT_INS, id bi-{key}) that is switched on. When it is,
 *  the step leaves that job to it instead of adding the same task twice. */
const autoOn = (s: AppState, key: string) => !s.settings.automations?.paused && s.workflows.some((w) => w.id === `bi-${key}` && w.status === "live" && !!w.published);

const norm = (s?: string) => (s ?? "").toLowerCase().trim();
const digits = (s?: string) => (s ?? "").replace(/\D/g, "");

function findPerson(s: AppState, phone?: string, email?: string) {
  return s.people.find((p) => (digits(phone) && digits(p.phone) === digits(phone)) || (norm(email) && norm(p.email) === norm(email)));
}

const bedsMap = (h: House, fn: (b: Bed) => Bed): House => ({ ...h, rooms: h.rooms.map((r) => ({ ...r, beds: r.beds.map(fn) })) });

// ---------- applicants & placements ----------

export type NewApplicant = {
  name: string;
  phone?: string;
  email?: string;
  textOk: boolean;
  source: ApplicantSource;
  caseworkerId?: string;
  wantsBy?: string;
  note?: string; // accommodations only: never diagnoses or medical details
  /** Monthly income, from any lawful source, when it's known (a caseworker's referral). Screening reads it. */
  income?: number;
  /** Fixed ids for a new person and placement (a referral from the partner portal), so it's added once. */
  ids?: { person: string; placement: string };
};

/** Adds someone to the waitlist. Reuses the person if the phone or email is already saved. */
export function addApplicant(s: AppState, input: NewApplicant, now: string): { state: AppState; placementId: string; reused: boolean } {
  let state = s;
  let person = findPerson(s, input.phone, input.email);
  const reused = !!person;
  if (!person) {
    person = { id: input.ids?.person ?? uid("p"), orgId: s.org.id, name: input.name.trim(), phone: input.phone?.trim() || undefined, email: input.email?.trim() || undefined, textOk: input.textOk, roles: ["applicant"], createdAt: now };
    state = { ...state, people: [...state.people, person] };
  } else if (!person.roles.includes("applicant")) {
    state = updatePerson(state, person.id, { roles: [...person.roles, "applicant"] });
  }
  const live = state.placements.find((p) => p.personId === person!.id && p.status === "active");
  if (live) return { state, placementId: live.id, reused };
  const cw = state.people.find((p) => p.id === input.caseworkerId);
  const pl: Placement = {
    id: input.ids?.placement ?? uid("pl"),
    orgId: s.org.id,
    personId: person.id,
    source: input.source,
    caseworkerId: cw?.id,
    agencyId: cw?.agencyId,
    step: 0,
    completed: [],
    checks: {},
    fields: { wantsBy: input.wantsBy ?? "", moveIn: input.wantsBy ?? "", note: input.note?.trim() ?? "", ...(input.income ? { income: String(input.income) } : {}) },
    screen: {},
    status: "active",
    createdAt: now,
    savedAt: now,
  };
  state = { ...state, placements: [pl, ...state.placements] };
  state = activity(state, { at: now, kind: "system", text: `${person.name} applied${cw ? `, referred by ${cw.name}${cw.company ? " (" + cw.company + ")" : ""}` : ""}.`, personId: person.id, placementId: pl.id, agencyId: cw?.agencyId });
  return { state, placementId: pl.id, reused };
}

export function updatePlacement(s: AppState, id: string, fn: (p: Placement) => Placement, now: string): AppState {
  return { ...s, placements: s.placements.map((p) => (p.id === id ? { ...fn(p), savedAt: now } : p)) };
}

export function goToPlacementStep(s: AppState, id: string, step: number, now: string): AppState {
  return updatePlacement(s, id, (p) => ({ ...p, step: Math.max(0, Math.min(step, PLACEMENT_STEPS.length - 1)) }), now);
}

/** Choosing a bed holds it for this person (the bed board shows it as matched). */
export function holdBed(s: AppState, id: string, houseId: string, bedId: string, now: string): AppState {
  const p = s.placements.find((x) => x.id === id);
  const h = s.houses.find((x) => x.id === houseId);
  const bed = h?.rooms.flatMap((r) => r.beds).find((b) => b.id === bedId);
  if (!p || !h || !bed || bed.status === "filled" || (bed.matchedId && bed.matchedId !== p.personId)) return s;
  let state = releaseBed(s, p);
  state = { ...state, houses: state.houses.map((x) => (x.id === houseId ? bedsMap(x, (b) => (b.id === bedId ? { ...b, matchedId: p.personId } : b)) : x)) };
  state = updatePlacement(state, id, (x) => ({ ...x, houseId, bedId }), now);
  const who = s.people.find((x) => x.id === p.personId);
  return activity(state, { at: now, kind: "note", text: `${who?.name ?? "Applicant"} matched to ${bedName(h, bed)}.`, personId: p.personId, houseId, placementId: id });
}

function releaseBed(s: AppState, p: Placement): AppState {
  if (!p.houseId || !p.bedId) return s;
  return { ...s, houses: s.houses.map((h) => (h.id === p.houseId ? bedsMap(h, (b) => (b.id === p.bedId && b.matchedId === p.personId ? { ...b, matchedId: undefined } : b)) : h)) };
}

export function missingForPlacement(s: AppState, id: string): string[] {
  const p = s.placements.find((x) => x.id === id);
  if (!p) return ["Placement not found"];
  const c = placementCtx(s, p);
  if (!c) return ["Person record is missing"];
  const def = PLACEMENT_STEPS[p.step];
  return def ? def.needs(c).filter((n) => !n.ok).map((n) => n.label) : [];
}

export function completePlacementStep(s: AppState, id: string, now: string, skipReason?: string): { state: AppState; missing: string[] } {
  // Nobody gets past the decision without one: every written rule met. It can't be skipped.
  const cur = s.placements.find((x) => x.id === id);
  const at = cur ? PLACEMENT_STEPS[cur.step]?.key : undefined;
  if (cur && at === "screening") {
    const why = approveProblem(screeningOf(s, cur, now));
    if (why) return { state: s, missing: [why] };
  } else if (cur && (at === "agreement" || at === "movein") && cur.decision !== "approved") {
    return { state: s, missing: ["An approval: go back to the Screening decision"] };
  }
  const missing = missingForPlacement(s, id);
  // Unfinished items hold the step unless the person said why they're skipping them (step-skips.ts).
  if (missing.length && !skipReason?.trim()) return { state: s, missing };
  const p = s.placements.find((x) => x.id === id)!;
  const c = placementCtx(s, p)!;
  const def = PLACEMENT_STEPS[p.step];
  const last = p.step === PLACEMENT_STEPS.length - 1;
  const today = dayString(new Date(now));
  const wf = `Placement · ${def.title}`;
  const who = c.person;
  const links = { personId: who.id, placementId: id, houseId: p.houseId };

  let state = updatePlacement(s, id, (x) => ({
    ...x,
    completed: x.completed.includes(x.step) ? x.completed : [...x.completed, x.step].sort((a, b) => a - b),
    step: last ? PLACEMENT_STEPS.length : x.step + 1,
    status: last ? "moved_in" : x.status,
    movedInAt: last ? now : x.movedInAt,
    decision: def.key === "screening" ? "approved" : x.decision,
    screenedWith: def.key === "screening" ? snapshot(screeningOf(s, x, now), now) : x.screenedWith,
  }), now);
  state = activity(state, { at: now, kind: "step", text: `Placement: ${def.title} done for ${who.name}.`, ...links });
  if (missing.length) state = noteSkip(state, { flow: "placement", id, step: p.step, title: def.title, where: who.name, reason: skipReason!, missing, links }, now);

  switch (def.key) {
    case "inquiry":
      if (c.caseworker) state = activity(state, { at: now, kind: "system", text: `${c.caseworker.name} can see ${who.name} is on the waitlist.`, personId: c.caseworker.id, placementId: id });
      break;
    case "application":
      state = task(state, { title: `Collect ID and proof of income from ${who.name}`, owner: "VA", due: addDays(now, 2), ...links, fromWorkflow: wf }, now);
      break;
    case "documents":
      state = task(state, { title: `Screen ${who.name} with your written rules`, owner: "Owner", due: addDays(now, 1), ...links, fromWorkflow: wf }, now);
      break;
    case "screening":
      if (!autoOn(s, "applicant-approved")) state = task(state, { title: `Send ${who.name} the Member Agreement`, owner: "VA", due: today, ...links, fromWorkflow: wf }, now);
      if (c.caseworker) state = activity(state, { at: now, kind: "system", text: released(p) ? `${c.caseworker.name} was told ${who.name} is approved.` : `${c.caseworker.name} wasn't told: ${who.name} hasn't said yes to updates yet.`, personId: c.caseworker.id, placementId: id });
      break;
    case "agreement":
      // Ticking this step says the agreement is signed. If it was signed online, that record already
      // tells the truth; if not, it was signed on paper, so the record says so.
      if (!state.docs.some((d) => d.template === "lp-11" && (d.status === "signed" || d.status === "signed_both") && (d.placementId === id || d.personId === who.id)))
        state = addDoc(state, { template: "lp-11", title: "Member Agreement · signed on paper", personId: who.id, houseId: p.houseId, placementId: id, status: "signed", sentOn: today, signedOn: today }, now).state;
      state = task(state, { title: `Move in ${who.name} · ${bedName(c.house, c.bed)}${p.fields.moveInTime ? " at " + p.fields.moveInTime : ""}`, owner: "House manager", due: p.fields.moveIn || today, ...links, fromWorkflow: wf, cal: "move" }, now);
      break;
    case "movein": {
      if (c.house && c.bed) {
        state = { ...state, houses: state.houses.map((h) => (h.id === c.house!.id ? bedsMap(h, (b) => (b.id === c.bed!.id ? { ...b, status: "filled", memberId: who.id, matchedId: undefined, late: false } : b)) : h)) };
        const beds = state.houses.find((h) => h.id === c.house!.id)!.rooms.flatMap((r) => r.beds);
        if (c.house.status === "open" || c.house.status === "full") state = updateHouse(state, c.house.id, { status: beds.every((b) => b.status === "filled") ? "full" : "open" });
        state = startMembership(state, { personId: who.id, houseId: c.house.id, bedId: c.bed.id, plan: (p.fields.plan as RentPlanKind) || "monthly", moveIn: p.fields.moveIn || today, deposit: p.checks.deposit ? s.settings.deposit : 0, agencyId: p.agencyId }, now);
        state = applyHold(state, p);
      }
      state = updatePerson(state, who.id, { roles: Array.from(new Set([...who.roles.filter((r) => r !== "applicant"), "member" as const])) });
      if (c.caseworker) state = activity(state, { at: now, kind: "system", text: released(p) ? `${c.caseworker.name} was told ${who.name} moved in.` : `${c.caseworker.name} wasn't told: ${who.name} hasn't said yes to updates yet.`, personId: c.caseworker.id, placementId: id });
      state = activity(state, { at: now, kind: "system", text: `${who.name} moved in at ${bedName(c.house, c.bed)}. Their window is lit.`, ...links });
      break;
    }
  }
  return { state, missing: [] };
}

/** Why someone can't be declined on this rule, or null. A "no" names a written rule they don't meet. */
export function declineProblem(s: AppState, id: string, ruleId: string, now: string): string | null {
  const p = s.placements.find((x) => x.id === id);
  const row = p ? screeningOf(s, p, now).rows.find((x) => x.rule.id === ruleId) : undefined;
  if (!p || !row) return "Choose one of your written rules.";
  if (row.v.result !== "fail") return `Only a rule they don't meet: "${row.rule.text}" is ${row.v.result === "pass" ? "met" : "still waiting"}.`;
  return null;
}

/** A "no" must name the written rule it was based on, one they don't meet. */
export function declinePlacement(s: AppState, id: string, ruleId: string, now: string): AppState {
  const p = s.placements.find((x) => x.id === id);
  const rule = s.settings.screeningRules.find((r) => r.id === ruleId);
  if (!p || !rule || declineProblem(s, id, ruleId, now)) return s;
  const who = s.people.find((x) => x.id === p.personId);
  const sc = snapshot(screeningOf(s, p, now), now);
  let state = releaseBed(s, p);
  state = updatePlacement(state, id, (x) => ({ ...x, status: "declined", decision: "declined", declineRule: rule.text, screenedWith: sc, houseId: undefined, bedId: undefined }), now);
  state = activity(state, { at: now, kind: "note", text: `${who?.name ?? "Applicant"} not approved, based on the written rule: "${rule.text}".`, personId: p.personId, placementId: id });
  if (!autoOn(s, "applicant-declined")) state = task(state, { title: `Send ${who?.name ?? "the applicant"} the written notice with the reason`, owner: "VA", due: dayString(new Date(now)), personId: p.personId, placementId: id, fromWorkflow: "Placement · Screening decision" }, now);
  return state;
}

export function withdrawPlacement(s: AppState, id: string, now: string): AppState {
  const p = s.placements.find((x) => x.id === id);
  if (!p) return s;
  const who = s.people.find((x) => x.id === p.personId);
  let state = releaseBed(s, p);
  state = updatePlacement(state, id, (x) => ({ ...x, status: "withdrawn", houseId: undefined, bedId: undefined }), now);
  return activity(state, { at: now, kind: "note", text: `${who?.name ?? "Applicant"} withdrew from the waitlist.`, personId: p.personId, placementId: id });
}

/** Open (or soon-open) beds a placement could take, best first: open now, then the soonest. */
export function bedChoices(s: AppState, personId?: string) {
  const out: { house: House; bed: Bed; room: string; when: string; on: string }[] = [];
  for (const h of s.houses) {
    if (!["open", "full", "launching"].includes(h.status)) continue;
    const l = s.launches.find((x) => x.houseId === h.id);
    for (const r of h.rooms)
      for (const b of r.beds) {
        if (b.status === "filled" || (b.matchedId && b.matchedId !== personId)) continue;
        const on = b.status === "open" ? "" : b.status === "turnover" ? b.readyOn ?? "" : l?.fields.openDate ?? "";
        const when = b.status === "open" ? "Open now" : b.status === "turnover" ? `Ready ${shortDay(on) || "soon"}` : `Opens ${shortDay(on) || "after launch"}`;
        out.push({ house: h, bed: b, room: r.name, when, on });
      }
  }
  // Open now first, then soonest date; beds with no date yet go last.
  const key = (x: { when: string; on: string }) => (x.when === "Open now" ? "0" : x.on ? `1${x.on}` : "2");
  return out.sort((a, b) => key(a).localeCompare(key(b)));
}

/** "2026-12-02" → "Dec 2", read as a local calendar day. */
function shortDay(iso: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return "";
  return new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

// ---------- referral partners ----------

export function addAgency(s: AppState, a: Omit<Agency, "id" | "orgId" | "createdAt" | "call" | "providerList">, now: string): { state: AppState; agencyId: string } {
  const exists = s.agencies.find((x) => norm(x.name) === norm(a.name));
  if (exists) return { state: s, agencyId: exists.id };
  const ag: Agency = { ...a, id: uid("ag"), orgId: s.org.id, call: "not_called", providerList: "not_asked", createdAt: now };
  return { state: { ...s, agencies: [...s.agencies, ag] }, agencyId: ag.id };
}

export function updateAgency(s: AppState, id: string, patch: Partial<Agency>): AppState {
  return { ...s, agencies: s.agencies.map((a) => (a.id === id ? { ...a, ...patch, id: a.id, orgId: a.orgId } : a)) };
}

export const AGENCY_CALL_LABEL: Record<AgencyCall, string> = {
  not_called: "Not called yet",
  call_back: "Call back",
  voicemail: "Left voicemail",
  talked: "Talked to someone",
  meeting: "Meeting booked",
  partner: "Partner",
  not_now: "Not now",
};

export function logAgencyCall(s: AppState, id: string, outcome: Exclude<AgencyCall, "not_called">, note: string, now: string): AppState {
  const a = s.agencies.find((x) => x.id === id);
  if (!a) return s;
  let state = updateAgency(s, id, { call: outcome, lastCallAt: now, notes: note.trim() ? [a.notes, note.trim()].filter(Boolean).join("\n") : a.notes });
  state = activity(state, { at: now, kind: "call", text: `Called ${a.name}: ${AGENCY_CALL_LABEL[outcome]}.${note.trim() ? " " + note.trim() : ""}`, agencyId: id, outcome });
  if (outcome === "meeting") state = task(state, { title: `Meet with ${a.name} about open beds`, owner: "Owner", due: addDays(now, 3), fromWorkflow: "Agency calls", cal: "tour" }, now);
  if (outcome === "call_back" || outcome === "voicemail") state = task(state, { title: `Call ${a.name} again`, owner: "VA", due: addDays(now, outcome === "voicemail" ? 2 : 1), fromWorkflow: "Agency calls" }, now);
  if (outcome === "talked" || outcome === "partner") state = task(state, { title: `Send ${a.name} the one-page sheet and portal invite`, owner: "VA", due: dayString(new Date(now)), fromWorkflow: "Agency calls" }, now);
  return state;
}

export function addCaseworker(s: AppState, agencyId: string, input: { name: string; title?: string; email?: string; phone?: string }, now: string): { state: AppState; personId: string } {
  const a = s.agencies.find((x) => x.id === agencyId);
  const found = findPerson(s, input.phone, input.email);
  if (found) {
    const state = updatePerson(s, found.id, { roles: Array.from(new Set([...found.roles, "caseworker" as const])), agencyId, company: a?.name ?? found.company });
    return { state, personId: found.id };
  }
  const p: Person = { id: uid("p"), orgId: s.org.id, name: input.name.trim(), title: input.title?.trim() || undefined, email: input.email?.trim() || undefined, phone: input.phone?.trim() || undefined, textOk: false, roles: ["caseworker"], company: a?.name, agencyId, createdAt: now };
  return { state: activity({ ...s, people: [...s.people, p] }, { at: now, kind: "system", text: `${p.name} added as a caseworker at ${a?.name ?? "an agency"}.`, personId: p.id, agencyId }), personId: p.id };
}

// ---------- settings ----------

export function updateSettings(s: AppState, fn: (x: Settings) => Settings): AppState {
  return { ...s, settings: fn(s.settings) };
}
