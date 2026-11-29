// The CoBunk helper on LinkedIn, CoBunk's side (pure functions, tested in linkedin-helper.test.ts).
//
// The Open Door, Chapter 4.4: before calling a hospital or agency, search LinkedIn for its discharge planners,
// homeless housing navigators, housing navigators and caseworkers, and write each name and title next to the place.
// From the Referral network, the helper opens those searches; the person you click goes into the Referral network
// as a caseworker at that place, with their title and LinkedIn profile. Chapter 4.6: Email 1 introduces you, and a
// follow-up (Email 2) is due 3 to 5 days later if they don't answer.

import type { Agency, AppState, ID, Person } from "./types";
import { LP_FILES } from "./launch-pack-data";
import { addCaseworker } from "./ops-fill";
import { activity, addDays, task, updatePerson } from "./ops";
import { profileOf } from "./company-profile";

/** A person as the helper reads them on LinkedIn (extension/lrules.js parseResult and parseProfile). */
export type LiPerson = { url: string; name: string; firstName?: string; title?: string; workplace?: string; headline?: string; location?: string };
export type LiEvent =
  | { id: string; site: "linkedin"; kind: "save"; person: LiPerson; agencyId?: string }
  | { id: string; site: "linkedin"; kind: "message"; person: LiPerson; agencyId?: string; text: string };

/** Email 1, "Initial Outreach to a Caseworker or Social Service Contact" (Chapter 4.6), word for word. */
const LP03 = LP_FILES.find((f) => f.id === "03")?.pieces?.[0];
export const EMAIL_1 = { subject: LP03?.subject ?? "", body: LP03?.body ?? "" };

/** "Titles to search" in Chapter 4.4, in the book's order. */
export const LI_TITLES = ["discharge planner", "homeless housing navigator", "housing navigator", "caseworker"] as const;
export const liSearchUrl = (query: string) => `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(query.trim())}&origin=GLOBAL_SEARCH_HEADER`;
/** "[Hospital name] discharge planner" and the other three, for one place. */
export function liQueries(a: Pick<Agency, "name">): { title: string; query: string; url: string }[] {
  const name = a.name.replace(/\s+/g, " ").trim();
  return name ? LI_TITLES.map((t) => ({ title: t, query: `${name} ${t}`, url: liSearchUrl(`${name} ${t}`) })) : [];
}

/** The same LinkedIn profile, whatever the case or tracking bits. */
export function liKey(url?: string): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (!/^(?:www\.)?linkedin\.com$/.test(u.hostname)) return null;
    const m = u.pathname.match(/^\/in\/([^/?#]{2,100})\/?/);
    return m ? `https://www.linkedin.com/in/${m[1]}/`.toLowerCase() : null;
  } catch {
    return null;
  }
}

/** What the helper needs: Email 1, the company's details for its brackets, and the places to save people to. */
export function linkedinConfig(s: AppState) {
  const p = profileOf(s);
  return {
    template: EMAIL_1.body,
    subject: EMAIL_1.subject,
    vars: { city: p.city, contact: p.phone, website: p.website },
    places: s.agencies.map((a) => ({ id: a.id, name: a.name })),
  };
}

const lower = (v?: string) => (v ?? "").replace(/\s+/g, " ").trim().toLowerCase();

/** Someone already in the Referral network: the same profile, or the same name at the same place. */
export function findLinkedIn(s: AppState, p: Pick<LiPerson, "url" | "name">, agencyId?: string): Person | undefined {
  const key = liKey(p.url);
  return s.people.find((x) => (key && liKey(x.linkedin) === key) || (!!agencyId && x.agencyId === agencyId && x.roles.includes("caseworker") && lower(x.name) === lower(p.name)));
}

export type LiSave = { state: AppState; outcome: "added" | "already" | "skipped"; personId?: string; detail: string };

/** Saves one person you clicked on LinkedIn to a place in your Referral network, once. */
export function saveLinkedInContact(s: AppState, i: { person: LiPerson; agencyId?: string }, now: string): LiSave {
  const p = i.person;
  if (!p?.name?.trim() || !liKey(p.url)) return { state: s, outcome: "skipped", detail: "CoBunk could not read this person" };
  const had = findLinkedIn(s, p, i.agencyId);
  if (had) return { state: s, outcome: "already", personId: had.id, detail: `${had.name} is already in your Referral partners` };
  const a = s.agencies.find((x) => x.id === i.agencyId);
  if (!a) return { state: s, outcome: "skipped", detail: `Pick the place ${p.name} works at on the CoBunk panel, then save again` };
  const r = addCaseworker(s, a.id, { name: p.name.trim(), title: p.title?.trim() }, now);
  const extra = [p.headline && `LinkedIn: ${p.headline}`, p.location].filter(Boolean).join(" · ");
  const state = updatePerson(r.state, r.personId, { linkedin: p.url, ...(extra ? { notes: extra } : {}) });
  return { state, outcome: "added", personId: r.personId, detail: `${p.name}${p.title ? `, ${p.title}` : ""}, added to ${a.name}` };
}

/** Email 1 went on LinkedIn: logged on them, and an Email 2 follow-up set for 4 days on (Chapter 4.6: 3 to 5 days). */
export function logEmail1(s: AppState, personId: string, text: string, now: string): { state: AppState; outcome: "marked" | "already" } {
  const p = s.people.find((x) => x.id === personId);
  if (!p) return { state: s, outcome: "already" };
  const recent = s.activities.some((x) => x.personId === personId && x.text.startsWith("Sent Email 1 on LinkedIn") && new Date(now).getTime() - new Date(x.at).getTime() < 60 * 60_000);
  if (recent) return { state: s, outcome: "already" };
  const short = text.length > 80 ? `${text.slice(0, 80)}…` : text;
  let state = activity(s, { at: now, kind: "note", text: `Sent Email 1 on LinkedIn to ${p.name}: ${short}`, personId, agencyId: p.agencyId });
  state = task(state, { title: `Follow up with ${p.name.split(" ")[0]}: Email 2 if no answer to Email 1`, owner: "VA", due: addDays(now, 4), personId }, now);
  return { state, outcome: "marked" };
}

/** One event from the helper on LinkedIn, applied. */
export function applyLinkedInEvent(s: AppState, e: LiEvent, now: string): { state: AppState; result: { outcome: string; detail: string; personId?: string } } {
  if (e.kind !== "save" && e.kind !== "message") return { state: s, result: { outcome: "failed", detail: "Unknown event" } };
  const saved = saveLinkedInContact(s, { person: e.person, agencyId: e.agencyId }, now);
  if (e.kind === "save" || !saved.personId) return { state: saved.state, result: { outcome: saved.outcome === "added" ? "saved" : saved.outcome, detail: `${saved.detail}.`, personId: saved.personId } };
  const r = logEmail1(saved.state, saved.personId, e.text || EMAIL_1.body, now);
  const name = e.person.name;
  return { state: r.state, result: { outcome: r.outcome, detail: r.outcome === "marked" ? `Logged Email 1 to ${name}. A follow-up is set for 4 days from now.` : `Email 1 to ${name} was already logged.`, personId: saved.personId } };
}

/** The people saved from LinkedIn at one place. */
export const linkedInContacts = (s: AppState, agencyId: ID) => s.people.filter((p) => p.agencyId === agencyId && !!p.linkedin);
