// Messages from a company's website contact form (cobunk.com/form/{orgId}). The webForm function
// (functions/src/index.ts) saves each one to orgs/{orgId}/webInquiries/{id}; like a partner portal
// referral, the first open team app adds it to the records here and then removes it.
//   room        on the waitlist, through the same addApplicant path as referrals
//   caseworker  a person with the caseworker role. With a referral (the company's Submit a referral
//               form), also their organization in Referral partners, the client on the waitlist from
//               them, the beds that fit, and tasks to call them and to start any program's paperwork.
//               If they ticked the weekly bed availability list, they're on it (alerts.ts, Mondays)
//   landlord    a person with the owner lead role (a landlord or homeowner, no house yet)
//   other       a person, with the message
// Every message gets a log entry (its id is made from the message, so two team apps agree) and a
// task to reply, since the form promises an answer within one business day.

import type { Agency, AgencyKind, AppState, Person, PersonRole, Task, TaskOwner } from "./types";
import { addApplicant } from "./ops-fill";
import { addDays, dayString, updatePerson } from "./ops";
import { partnerFor } from "./partner-finder";
import { anyRoom, bedsThatFit, dayLabel, programsIn, wantsByFrom } from "./referral-fit";
import { KIND_LABEL, type InquiryKind, type ReferralInfo, type WebInquiryDoc } from "../../functions/src/webform";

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

// ---------- a caseworker's referral ----------

const AGENCY_KIND: [RegExp, AgencyKind][] = [[/hospital|health|behavioral/i, "health"], [/veteran|\bva\b|government/i, "government"], [/employer|staffing|job/i, "jobs"], [/church|faith/i, "faith"]];
const kindOf = (orgType: string): AgencyKind => AGENCY_KIND.find(([re]) => re.test(orgType))?.[1] ?? "nonprofit";

/** The client as the form names them: first name and last initial. */
export const clientName = (r: Pick<ReferralInfo, "first" | "last">) => `${r.first}${r.last ? ` ${r.last}.` : ""}`;

/** The room they asked for, in words: "No preference" → "Any room", "Private" → "Private room". */
const roomWords = (room: string) => (anyRoom(room) ? "Any room" : /^(private|shared)$/i.test(room.trim()) ? `${room.trim()} room` : room);

/** What a referral asks for, in a few words: "Shared room, as soon as possible, in Charlotte", "Any room". */
export function referralWants(r: Pick<ReferralInfo, "room" | "when" | "area">) {
  return [roomWords(r.room), r.when.toLowerCase(), r.area && r.area !== "Either" ? `in ${r.area}` : ""].filter(Boolean).join(", ");
}

const filled = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v));

/**
 * A referral from the company's website: the caseworker (and their organization, as a referral partner),
 * the client on the waitlist from them, what they want on the placement, the beds that fit in the log,
 * a task to call the caseworker today and, when a program pays, a task to start its paperwork. A move-in
 * date, when the form sent one, is the date to have a bed by; otherwise the "when" choice is. A ticked
 * weekly list puts the caseworker on the Monday email of open beds.
 */
function takeReferral(s: AppState, q: WebInquiryDoc, r: ReferralInfo, now: string): AppState {
  const cw = addContact(s, { ...q, message: "" }, now);
  let state = cw.state;
  let agencyId = cw.person.agencyId;
  if (!agencyId && r.org) {
    agencyId = partnerFor(state, { name: r.org })?.id;
    if (!agencyId) {
      const a: Agency = {
        id: `ag-web-${q.id}`, orgId: state.org.id, name: r.org, kind: kindOf(r.orgType), contactRole: r.title || "Caseworker",
        providerList: "not_asked", call: "partner", notes: `First referral came through your website form${r.orgType ? ` (${r.orgType.toLowerCase()})` : ""}.`, createdAt: now,
      };
      state = { ...state, agencies: [...state.agencies, a] };
      agencyId = a.id;
    }
    state = updatePerson(state, cw.person.id, { agencyId, ...(cw.person.company ? {} : { company: r.org }) });
  }

  const client = clientName(r);
  const wantsBy = r.moveInDate || wantsByFrom(r.when, q.createdAt);
  const before = state.activities.length;
  const added = addApplicant(state, {
    name: client, phone: r.clientPhone, textOk: false, source: "referral", caseworkerId: cw.person.id, wantsBy,
    income: r.income || undefined, ids: { person: `p-wref-${q.id}`, placement: `pl-wref-${q.id}` },
  }, now);
  const pid = added.placementId;
  const fields = filled({
    room: r.room, area: r.area, when: r.when, staying: r.staying.join(", "), funding: r.funding.join(", "),
    // A date from the form is what they need: it's the placement's move-in too, even on a placement already there.
    ...(r.moveInDate ? { moveInDate: r.moveInDate, moveIn: r.moveInDate, wantsBy: r.moveInDate } : {}),
  });
  state = { ...added.state, placements: added.state.placements.map((p) => (p.id !== pid ? p : { ...p, agencyId: p.agencyId ?? agencyId, fields: { ...p.fields, ...fields } })) };
  const personId = state.placements.find((p) => p.id === pid)?.personId;

  // On the weekly bed availability list: their own choice, saved like any other bed alert choice.
  if (r.weeklyList) {
    const p = state.people.find((x) => x.id === cw.person.id);
    if (p && p.partnerAlerts?.weekly !== true) state = updatePerson(state, p.id, { partnerAlerts: { ...(p.partnerAlerts ?? {}), weekly: true } });
  }
  const weeklyNote = !r.weeklyList ? "" : cw.person.email ? "Wants the weekly bed availability email." : "Wants the weekly bed availability email, but left no email address: ask for one.";

  const fits = bedsThatFit(state, { room: anyRoom(r.room) ? undefined : r.room, area: r.area, wantsBy });
  const programs = programsIn(r.funding);
  const pay = [r.funding.join(", "), r.income ? `about $${r.income.toLocaleString("en-US")} a month` : ""].filter(Boolean).join("; ");
  const fresh = state.activities.length > before; // addApplicant logged "X applied, referred by Y"
  const text = [
    fresh ? "Through your website's referral form." : `${cw.person.name}${r.org ? ` (${r.org})` : ""} referred ${client} through your website.`,
    referralWants(r) ? `Wants: ${referralWants(r)}.` : "",
    r.moveInDate ? `Move-in date: ${dayLabel(r.moveInDate)}.` : "",
    r.staying.length ? `Staying now: ${r.staying.join(", ")}.` : "",
    pay ? `Rent from: ${pay}.` : "",
    fits.length ? `Beds that fit: ${fits.map((f) => `${f.label}, ${f.when.toLowerCase()}`).join("; ")}.` : "No open bed fits yet.",
    weeklyNote,
    r.notes ? `Notes: “${r.notes}”` : "",
  ].filter(Boolean).join(" ");
  const mark = inquiryMark(q.id);
  if (fresh) {
    // addApplicant logged "applied": that entry, with the referral, marks this one as taken.
    const [first, ...rest] = state.activities;
    state = { ...state, activities: [{ ...first, id: mark, text: `${first.text} ${text}`, agencyId }, ...rest] };
  } else {
    state = { ...state, activities: [{ id: mark, orgId: state.org.id, at: now, kind: "system", text, personId, placementId: pid, agencyId }, ...state.activities] };
  }

  const today = dayString(new Date(now));
  const base = { orgId: state.org.id, owner: "VA" as TaskOwner, done: false, personId, placementId: pid, agencyId, createdAt: now };
  const tasks: Task[] = [{
    ...base, id: `t-wref-${q.id}`, due: today,
    title: fits.length
      ? `Call ${cw.person.name} about ${client}: ${fits.length} ${fits.length === 1 ? "bed fits" : "beds fit"}`
      : `Call ${cw.person.name} today about ${client}: no bed fits yet, so tell them the honest wait`,
  }];
  if (programs.length) {
    tasks.push({ ...base, id: `t-wref-${q.id}-pay`, due: addDays(today, 1), title: `Program paperwork for ${client} (${programs.join(", ")}): ask ${cw.person.name.split(" ")[0]} what the program needs from you, and send it on time` });
  }
  return { ...state, tasks: [...state.tasks, ...tasks] };
}

/** Adds website messages to the records, once each: the ids come from the message, so two team apps agree. */
export function takeInquiries(s: AppState, qs: WebInquiryDoc[], now: string): AppState {
  let state = s;
  for (const q of qs) {
    if (q.orgId !== state.org.id || inquiryTaken(state, q.id) || !q.name) continue;
    if (q.kind === "caseworker" && q.referral) {
      state = takeReferral(state, q, q.referral, now);
      continue;
    }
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
        const sent = q.application ? ` Application: ${q.application.sections.length} sections, ${q.application.sections.reduce((n, s) => n + s.answers.length, 0)} answers, on the person's record.` : "";
        state = { ...state, activities: [{ ...first, id: mark, text: `${first.text} ${inquiryDetails(q)}${sent}` }, ...rest] };
        logged = true;
      }
      if (q.textOk) {
        const p = state.people.find((x) => x.id === personId);
        if (p && !p.textOk) state = updatePerson(state, personId, { textOk: true });
      }
      // Their application onto the person as answers, not a wall of text: each section, its questions and
      // what they answered, in order, so it can be read and filtered after the website message is gone.
      if (q.application) {
        state = updatePerson(state, personId, {
          application: { at: q.createdAt, sections: q.application.sections },
        });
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
