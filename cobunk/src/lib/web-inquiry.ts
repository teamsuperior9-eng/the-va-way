// Messages from a company's website contact form (cobunk.com/form/{orgId}). The webForm function
// (functions/src/index.ts) saves each one to orgs/{orgId}/webInquiries/{id}; like a partner portal
// referral, the first open team app adds it to the records here and then removes it.
//   room        on the waitlist, through the same addApplicant path as referrals
//   caseworker  a person with the caseworker role
//   landlord    a person with the owner lead role (a landlord or homeowner, no house yet)
//   other       a person, with the message
// Every message gets a log entry (its id is made from the message, so two team apps agree) and a
// task to reply, since the form promises an answer within one business day.

import type { AppState, Person, PersonRole, TaskOwner } from "./types";
import { addApplicant } from "./ops-fill";
import { addDays, dayString, updatePerson } from "./ops";
import { KIND_LABEL, type InquiryKind, type WebInquiryDoc } from "../../functions/src/webform";

export const inquiryMark = (id: string) => `a-web-${id}`;

/** Whether a message is already in the records (its log entry has an id made from the message). */
export const inquiryTaken = (s: AppState, id: string) => s.activities.some((a) => a.id === inquiryMark(id));

const digits = (x?: string) => (x ?? "").replace(/\D/g, "");
const lower = (x?: string) => (x ?? "").trim().toLowerCase();

function samePerson(s: AppState, phone: string, email: string) {
  return s.people.find((p) => (digits(phone) && digits(p.phone) === digits(phone)) || (lower(email) && lower(p.email) === lower(email)));
}

/** "Within 30 days" as a date to have a bed by, from the day it was sent. "Just looking" has none. */
export function moveInBy(moveIn: string, sentAt: string): string {
  const day = dayString(new Date(sentAt));
  if (moveIn === "Now") return day;
  if (moveIn === "Within 30 days") return addDays(day, 30);
  if (moveIn === "1–3 months") return addDays(day, 90);
  return "";
}

const ROLE: Partial<Record<InquiryKind, PersonRole>> = { caseworker: "caseworker", landlord: "owner_lead" };
const WHO: Record<InquiryKind, string> = { room: "is looking for a room", caseworker: "is a caseworker", landlord: "is a landlord or homeowner", other: "got in touch" };
const OWNER: Record<InquiryKind, TaskOwner> = { room: "VA", caseworker: "VA", landlord: "Owner", other: "VA" };

/** What they picked and their message, for the log. */
function inquiryDetails(q: WebInquiryDoc) {
  const bits = [
    q.kind === "room" && q.moveIn ? `Move-in: ${q.moveIn}.` : "",
    q.kind === "landlord" && q.city ? `City: ${q.city}.` : "",
    q.textOk ? "OK to text." : "",
    q.message ? `“${q.message}”` : "",
  ].filter(Boolean);
  return `Sent through the website form.${bits.length ? " " + bits.join(" ") : ""}`;
}

/** The log entry's words: who, what they picked, and their message. */
export function inquiryText(q: WebInquiryDoc, name: string) {
  return `${name} ${WHO[q.kind]}. ${inquiryDetails(q)}`;
}

/** A caseworker, landlord or anyone else: reuses the person (same phone or email) or adds one. */
function addContact(s: AppState, q: WebInquiryDoc, now: string): { state: AppState; person: Person } {
  const role = ROLE[q.kind];
  const found = samePerson(s, q.phone, q.email);
  if (found) {
    const patch: Partial<Person> = {};
    if (role && !found.roles.includes(role)) patch.roles = [...found.roles, role];
    if (q.textOk && !found.textOk) patch.textOk = true; // they just ticked the box; an empty box never takes consent away
    if (!found.phone && q.phone) patch.phone = q.phone;
    if (!found.email && q.email) patch.email = q.email;
    const state = Object.keys(patch).length ? updatePerson(s, found.id, patch) : s;
    return { state, person: state.people.find((p) => p.id === found.id)! };
  }
  const note = [`From the website form (${KIND_LABEL[q.kind].toLowerCase()}).`, q.city ? `City: ${q.city}.` : "", q.message].filter(Boolean).join(" ");
  const person: Person = {
    id: `p-web-${q.id}`, orgId: s.org.id, name: q.name, phone: q.phone || undefined, email: q.email || undefined,
    textOk: q.textOk, roles: role ? [role] : [], notes: note, createdAt: now,
  };
  return { state: { ...s, people: [...s.people, person] }, person };
}

/** Adds website messages to the records, once each: the ids come from the message, so two team apps agree. */
export function takeInquiries(s: AppState, qs: WebInquiryDoc[], now: string): AppState {
  let state = s;
  for (const q of qs) {
    if (q.orgId !== state.org.id || inquiryTaken(state, q.id) || !q.name) continue;
    const mark = inquiryMark(q.id);
    let personId: string;
    let placementId: string | undefined;
    let logged = false;
    if (q.kind === "room") {
      const before = state.activities.length;
      const added = addApplicant(state, {
        name: q.name, phone: q.phone, email: q.email, textOk: q.textOk, source: "website",
        wantsBy: moveInBy(q.moveIn, q.createdAt), note: q.moveIn ? `Move-in: ${q.moveIn}` : "",
        ids: { person: `p-web-${q.id}`, placement: `pl-web-${q.id}` },
      }, now);
      state = added.state;
      placementId = added.placementId;
      personId = state.placements.find((p) => p.id === placementId)!.personId;
      if (state.activities.length > before) {
        // addApplicant logged "applied": that entry, with the message, marks this one as taken.
        const [first, ...rest] = state.activities;
        state = { ...state, activities: [{ ...first, id: mark, text: `${first.text} ${inquiryDetails(q)}` }, ...rest] };
        logged = true;
      }
      if (q.textOk) {
        const p = state.people.find((x) => x.id === personId);
        if (p && !p.textOk) state = updatePerson(state, personId, { textOk: true });
      }
    } else {
      const added = addContact(state, q, now);
      state = added.state;
      personId = added.person.id;
    }
    const name = state.people.find((p) => p.id === personId)?.name ?? q.name;
    if (!logged) state = { ...state, activities: [{ id: mark, orgId: state.org.id, at: now, kind: "system", text: inquiryText(q, name), personId, placementId }, ...state.activities] };
    state = { ...state, tasks: [...state.tasks, { id: `t-web-${q.id}`, orgId: state.org.id, title: `Reply to ${name} (website form)`, owner: OWNER[q.kind], due: dayString(new Date(now)), done: false, personId, placementId, createdAt: now }] };
  }
  return state;
}
