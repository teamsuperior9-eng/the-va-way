// One message to every member of a house. Each member gets their own copy, filled in from their
// own record, so nobody sees anyone else's address or number.

import type { AppState, Person } from "./types";
import { blockedFor } from "./grow";
import { fillFor, missingIn, templateChoices, templateConflicts, type Channel2 } from "./message-center";
import { lpFileOf } from "./launch-pack";
import type { Snippet } from "./starter-library";

/** The roommate and member emails in the library (lessons 01 and 02) are written to members too. */
const MEMBER_FILES = ["01", "02"];

/** Templates written to members, the ones that fit a message to the whole house. */
export function houseTemplates(s: AppState | undefined, channel: Channel2): Snippet[] {
  return templateChoices(s, channel).filter((x) => x.group === "members" || MEMBER_FILES.includes(lpFileOf(x.key)?.id ?? ""));
}

export type HouseRecipient = {
  p: Person;
  /** Why they can't get it this way (no email, no yes to texts, unsubscribed, an automation is sending it now). */
  why: string | null;
  /** They already got this template: left out unless you tick them. */
  already: string | null;
};

/** Everyone living in the house now, room by room. */
export function houseMembers(s: AppState, houseId: string): Person[] {
  const h = s.houses.find((x) => x.id === houseId);
  if (!h) return [];
  const ids = [...new Set(h.rooms.flatMap((r) => r.beds.map((b) => b.memberId)).filter((x): x is string => !!x))];
  return ids.map((id) => s.people.find((p) => p.id === id)).filter((p): p is Person => !!p);
}

export function houseRecipients(s: AppState, houseId: string, channel: Channel2, now: string, template?: string): HouseRecipient[] {
  return houseMembers(s, houseId).map((p) => {
    const c = template ? templateConflicts(s, p.id, template, channel, now) : [];
    const queued = c.find((x) => x.kind === "queued");
    const got = c.find((x) => x.kind === "sent" || x.kind === "hand");
    return { p, why: blockedFor(p, channel) ?? (queued ? queued.text : null), already: got ? got.text : null };
  });
}

/** This member's own copy. `missing`: what still needs filling in by hand. */
export function houseMessageFor(s: AppState, p: Person, m: { subject: string; body: string }, channel: Channel2, now: string): { subject?: string; body: string; missing: string[] } {
  const body = fillFor(s, p, m.body, now).trim();
  const subject = channel === "email" ? fillFor(s, p, m.subject, now).trim() : undefined;
  return { ...(subject !== undefined ? { subject } : {}), body, missing: missingIn(`${subject ?? ""}\n${body}`) };
}
