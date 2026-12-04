// The CoBunk helper on LinkedIn, CoBunk's side (pure functions, tested in linkedin-helper.test.ts).
//
// The Open Door, Chapter 4.4: before calling a hospital or agency, search LinkedIn for its discharge planners,
// homeless housing navigators, housing navigators and caseworkers, and write each name and title next to the place.
// From the Referral network, the helper opens those searches; the person you click goes into the Referral network
// as a caseworker at that place, with their title and LinkedIn profile. LinkedIn is only for finding them: Email 1
// (Chapter 4.6) goes by email or text from Message center, or you call.

import type { Agency, AppState, ID, Person } from "./types";
import { LP_FILES } from "./launch-pack-data";
import { addCaseworker } from "./ops-fill";
import { updatePerson } from "./ops";

/** A person as the helper reads them on LinkedIn (extension/lrules.js parseResult and parseProfile). */
export type LiPerson = { url: string; name: string; firstName?: string; title?: string; workplace?: string; headline?: string; location?: string };
/** "message" came from helpers before 2.0.7, which could fill Email 1 into LinkedIn: now it only saves the person. */
export type LiEvent =
  | { id: string; site: "linkedin"; kind: "save"; person: LiPerson; agencyId?: string }
  | { id: string; site: "linkedin"; kind: "message"; person: LiPerson; agencyId?: string; text: string };

/** Email 1, "Initial Outreach to a Caseworker or Social Service Contact" (Chapter 4.6), word for word. */
const LP03 = LP_FILES.find((f) => f.id === "03")?.pieces?.[0];
export const EMAIL_1 = { subject: LP03?.subject ?? "", body: LP03?.body ?? "" };
/** Email 1 in Message center's templates (launch-pack.ts pieceKey). */
export const EMAIL_1_KEY = "lp-03-1";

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

/** What the helper needs: the places to save people to. */
export function linkedinConfig(s: AppState) {
  return { places: s.agencies.map((a) => ({ id: a.id, name: a.name })) };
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

/** One event from the helper on LinkedIn, applied. */
export function applyLinkedInEvent(s: AppState, e: LiEvent, now: string): { state: AppState; result: { outcome: string; detail: string; personId?: string } } {
  if (e.kind !== "save" && e.kind !== "message") return { state: s, result: { outcome: "failed", detail: "Unknown event" } };
  const saved = saveLinkedInContact(s, { person: e.person, agencyId: e.agencyId }, now);
  const outcome = saved.outcome === "added" ? "saved" : saved.outcome;
  if (e.kind === "save" || !saved.personId) return { state: saved.state, result: { outcome, detail: `${saved.detail}.`, personId: saved.personId } };
  return { state: saved.state, result: { outcome, detail: `${saved.detail}. CoBunk doesn't message on LinkedIn: send Email 1 by email or text from Message center, or call.`, personId: saved.personId } };
}

/** The people saved from LinkedIn at one place. */
export const linkedInContacts = (s: AppState, agencyId: ID) => s.people.filter((p) => p.agencyId === agencyId && !!p.linkedin);
