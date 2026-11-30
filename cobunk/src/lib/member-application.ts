// Member Applications from the company's link (cobunk.com/apply/{orgId}). The memberApplication
// function (functions/src/member-application-fn.ts) saves each one to orgs/{orgId}/applications/{id};
// the first open team app adds it to the records here and then removes it, like a website message.
//
// Each one becomes, once:
//   a contact (the same one if the phone or email is already saved) on the waitlist, with a
//   placement at the Application step, the answers saved and "Application filled in" ticked;
//   their caseworker, when a caseworker filled it in for them, linked as the referral;
//   an incoming message, so it shows in Message center › Conversations;
//   a task to review it, and one to get it signed if a caseworker sent it unsigned.

import type { AppState, Person, PlacementApplication } from "./types";
import { addApplicant, updatePlacement } from "./ops-fill";
import { dayString, updatePerson } from "./ops";
import { PLACEMENT_STEPS } from "./placement-steps";
import { profileOf } from "./company-profile";
import { ANSWER_LABEL, QUESTIONS, type AnswerKey, type ApplicationDoc, type OfferedHouse } from "../../functions/src/member-application";

export const applicationMark = (id: string) => `a-app-${id}`;

/** Whether an application is already in the records (its log entry has an id made from it). */
export const applicationTaken = (s: AppState, id: string) => s.activities.some((a) => a.id === applicationMark(id));

const digits = (x?: string) => (x ?? "").replace(/\D/g, "");
const lower = (x?: string) => (x ?? "").trim().toLowerCase();
const samePerson = (s: AppState, phone: string, email: string) =>
  s.people.find((p) => (digits(phone).length >= 10 && digits(p.phone) === digits(phone)) || (!!lower(email) && lower(p.email) === lower(email)));

export const APPLICATION_STEP = PLACEMENT_STEPS.findIndex((x) => x.key === "application");

/** Signed: the acknowledgment ticked, a typed signature and its date. */
export const isSigned = (a: Pick<PlacementApplication, "answers">) => a.answers.ack && !!a.answers.signature.trim() && !!a.answers.signedOn;

/** The caseworker who filled it in: the saved one with the same phone or email, or a new contact. */
function caseworkerFrom(s: AppState, q: ApplicationDoc, now: string): { state: AppState; id?: string } {
  const c = q.caseworker;
  if (!c?.name) return { state: s };
  const found = samePerson(s, c.phone, c.email);
  if (found) {
    const patch: Partial<Person> = {};
    if (!found.roles.includes("caseworker")) patch.roles = [...found.roles, "caseworker"];
    if (!found.company && c.organization) patch.company = c.organization;
    if (!found.phone && c.phone) patch.phone = c.phone;
    if (!found.email && c.email) patch.email = c.email;
    return { state: Object.keys(patch).length ? updatePerson(s, found.id, patch) : s, id: found.id };
  }
  const agency = c.organization ? s.agencies.find((a) => lower(a.name) === lower(c.organization)) : undefined;
  const person: Person = {
    id: `p-appcw-${q.id}`, orgId: s.org.id, name: c.name, phone: c.phone || undefined, email: c.email || undefined, textOk: false,
    roles: ["caseworker"], company: c.organization || undefined, agencyId: agency?.id, notes: "Filled in a Member Application for a client.", createdAt: now,
  };
  return { state: { ...s, people: [...s.people, person] }, id: person.id };
}

/** Adds applications to the records, once each: the ids come from the application, so two team apps agree. */
export function takeApplications(s: AppState, qs: ApplicationDoc[], now: string): AppState {
  let state = s;
  for (const q of qs) {
    const a = q.answers;
    if (q.orgId !== state.org.id || applicationTaken(state, q.id) || !a?.fullName) continue;
    const cw = caseworkerFrom(state, q, now);
    state = cw.state;
    const house = state.houses.find((h) => h.id === q.houseId);
    const added = addApplicant(state, {
      name: a.fullName, phone: a.phone, email: a.email, textOk: q.textOk, source: cw.id ? "referral" : "website", caseworkerId: cw.id,
      note: "", ids: { person: `p-app-${q.id}`, placement: `pl-app-${q.id}` },
    }, now);
    state = added.state;
    const placementId = added.placementId;
    const application: PlacementApplication = { id: q.id, at: q.createdAt, answers: a, propertyName: q.propertyName, propertyAddress: q.propertyAddress, caseworker: q.caseworker };
    state = updatePlacement(state, placementId, (p) => ({
      ...p,
      application,
      houseId: p.houseId ?? (house ? house.id : undefined),
      caseworkerId: p.caseworkerId ?? cw.id,
      agencyId: p.agencyId ?? state.people.find((x) => x.id === cw.id)?.agencyId,
      step: Math.max(p.step, APPLICATION_STEP),
      checks: { ...p.checks, applied: true },
    }), now);
    const pl = state.placements.find((p) => p.id === placementId)!;
    const personId = pl.personId;
    if (q.textOk) {
      const p = state.people.find((x) => x.id === personId);
      if (p && !p.textOk) state = updatePerson(state, personId, { textOk: true });
    }
    const name = state.people.find((p) => p.id === personId)?.name ?? a.fullName;
    const cwName = cw.id ? state.people.find((p) => p.id === cw.id)?.name : undefined;
    const where = q.propertyAddress || q.propertyName;
    const signed = isSigned(application);
    const text = `${cwName ? `${cwName} filled in the Member Application for ${name}` : `${name} filled in the Member Application`}${where ? ` for ${where}` : ""}.${signed ? "" : " Not signed yet."}`;
    // The log entry marks it as taken; the message puts it in Conversations, from whoever filled it in.
    const day = dayString(new Date(now));
    state = {
      ...state,
      activities: [{ id: applicationMark(q.id), orgId: state.org.id, at: now, kind: "system", text, personId, placementId, houseId: house?.id }, ...state.activities],
      messages: [...state.messages, {
        id: `m-app-${q.id}`, orgId: state.org.id, personId: cw.id ?? personId, channel: (cw.id ? state.people.find((p) => p.id === cw.id)?.email : a.email) ? "email" : "text",
        dir: "in", at: q.createdAt || now, subject: "Member Application", body: `${text} Open the placement to read every answer.`, placementId, houseId: house?.id, read: false, via: "received",
      }],
      tasks: [
        ...state.tasks,
        { id: `t-app-${q.id}`, orgId: state.org.id, title: `Review ${name}'s Member Application`, owner: "VA", due: day, done: false, personId, placementId, houseId: house?.id, fromWorkflow: "Member Application", createdAt: now },
        ...(signed ? [] : [{ id: `t-appsign-${q.id}`, orgId: state.org.id, title: `Have ${name} sign and date the Member Application`, owner: "VA" as const, due: day, done: false, personId, placementId, createdAt: now }]),
      ],
    };
  }
  return state;
}

/** The answers as label and value, in the application's order, for the placement page. */
export function answerRows(a: PlacementApplication): { key: AnswerKey; section: string; label: string; value: string }[] {
  const yn = (v: string) => (v === "yes" ? "Yes" : v === "no" ? "No" : "");
  const rows = QUESTIONS.flatMap((q) => q.items.map((i) => ({ key: i.key, section: q.section, label: i.label, value: i.kind === "yesno" ? yn(a.answers[i.key] as string) : String(a.answers[i.key] ?? "") })));
  return [
    ...rows,
    { key: "ack", section: "Membership Acknowledgment", label: ANSWER_LABEL.ack, value: a.answers.ack ? "Ticked" : "" },
    { key: "signature", section: "Membership Acknowledgment", label: ANSWER_LABEL.signature, value: a.answers.signature },
    { key: "signedOn", section: "Membership Acknowledgment", label: ANSWER_LABEL.signedOn, value: a.answers.signedOn },
  ];
}

// ---------- the link ----------

/** The houses the link can be offered for: those being launched or open, with their address. */
export function offerableHouses(s: AppState): OfferedHouse[] {
  return s.houses
    .filter((h) => h.status === "launching" || h.status === "open" || h.status === "full")
    .map((h) => ({ id: h.id, name: h.address, address: [h.address, h.city, [h.state, h.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ") }));
}

/**
 * The "link to apply" in documents and messages: the company's own if it set one (Settings › Business), or its
 * Member Application. Never the website contact form (/form), which takes questions, not applications.
 */
export function applyLink(s: Pick<AppState, "org" | "settings">, origin: string): string {
  return profileOf(s).applicationLink || applicationUrl(origin, s.org.id);
}

/** The application's address: for every house, or with one house's name and address filled in. */
export function applicationUrl(origin: string, orgId: string, houseId?: string) {
  return `${origin}/apply/${encodeURIComponent(orgId)}${houseId ? `?h=${encodeURIComponent(houseId)}` : ""}`;
}
