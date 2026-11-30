// Leads: every house you might lease, from every source, in one list. Pure functions with tests.
//
// A lead is a house and its owner (or whoever you reach about it) on the call list. Facebook
// posts you haven't made into a lead yet show in the same list as "New finds", so nothing lives
// in a separate place.

import type { AppState, Deal, FbPost, House, Lead, LeadSource, Person } from "./types";
import { activity, addDays, dayString, task, uid } from "./ops";
import { money as fmtMoney } from "./deal-math";
import { postCheck, type PostCheck } from "./grow";

export type Stage = "found" | "contact" | "waiting" | "interested" | "deal" | "standby" | "closed";

export const STAGES: { key: Stage; label: string; tone: string }[] = [
  { key: "found", label: "New finds", tone: "b" },
  { key: "contact", label: "To contact", tone: "y" },
  { key: "waiting", label: "Waiting on a reply", tone: "y" },
  { key: "interested", label: "Interested", tone: "g" },
  { key: "deal", label: "In a deal", tone: "dark" },
  { key: "standby", label: "Standby", tone: "b" },
  { key: "closed", label: "Not a fit", tone: "" },
];
const ORDER: Record<Stage, number> = { interested: 0, found: 1, contact: 2, waiting: 3, deal: 4, standby: 5, closed: 6 };

export type LeadRow = {
  key: string;
  stage: Stage;
  source: LeadSource;
  title: string;
  sub: string;
  rent?: number;
  bedrooms?: number;
  check: PostCheck;
  /** When it was found or added, for sorting. */
  at: string;
  lead?: Lead;
  house?: House;
  person?: Person;
  deal?: Deal;
  /** The Facebook post it came from (or is, for a new find). */
  post?: FbPost;
};

/** A person made for a lead before you know who owns the house. */
export const isPlaceholder = (p?: Person) => !!p && p.name.startsWith("Owner of ") && !p.phone && !p.email;

function leadStage(l: Lead, post?: FbPost): Stage {
  if (l.status === "deal") return "deal";
  if (l.status === "interested") return "interested";
  if (l.status === "not_interested") return "closed";
  // A house an owner said is coming free waits on standby until they say yes to it or no.
  if (l.standby) return "standby";
  if (post?.status === "messaged" && l.attempts === 0) return "waiting";
  return "contact";
}

export function leadRows(s: AppState): LeadRow[] {
  const rows: LeadRow[] = [];
  for (const l of s.leads) {
    const house = s.houses.find((h) => h.id === l.houseId);
    const person = s.people.find((p) => p.id === l.personId);
    const post = s.posts.find((p) => p.leadId === l.id);
    const deal = s.deals.find((d) => d.houseId === l.houseId && d.status !== "lost");
    rows.push({
      key: l.id,
      stage: leadStage(l, post),
      source: house?.source ?? "other",
      title: house?.address ?? "House",
      sub: [house?.city, house?.bedrooms ? `${house.bedrooms} bd` : "", house?.askingRent ? `${fmtMoney(house.askingRent)}/mo` : house?.askingPrice ? `${fmtMoney(house.askingPrice)} to buy` : "", l.standby?.freeOn ? `free about ${l.standby.freeOn}` : ""].filter(Boolean).join(" · "),
      rent: house?.askingRent,
      bedrooms: house?.bedrooms,
      check: postCheck(s, { who: "owner", bedrooms: house?.bedrooms, rent: house?.askingRent }),
      at: l.createdAt,
      lead: l, house, person, deal, post,
    });
  }
  for (const p of s.posts) {
    if (p.leadId && s.leads.some((l) => l.id === p.leadId)) continue;
    rows.push({
      key: p.id,
      stage: p.status === "skipped" ? "closed" : p.status === "messaged" ? "waiting" : "found",
      source: p.site && p.site !== "facebook" ? "listing" : "facebook",
      title: p.title,
      sub: [p.area, p.where, p.bedrooms ? `${p.bedrooms} bd` : "", p.rent ? `${fmtMoney(p.rent)}/mo` : ""].filter(Boolean).join(" · "),
      rent: p.rent,
      bedrooms: p.bedrooms,
      check: postCheck(s, p),
      at: p.foundOn,
      post: p,
    });
  }
  return rows.sort((a, b) => ORDER[a.stage] - ORDER[b.stage] || b.at.localeCompare(a.at));
}

/** The same row a lead or post shows as, to keep a selection while its stage changes. */
export function rowFor(rows: LeadRow[], key: string | null) {
  if (!key) return undefined;
  return rows.find((r) => r.key === key || r.post?.id === key || r.lead?.id === key);
}

// ---------- owners reached today ----------
// The course suggests 20 owners in 20 minutes a day, and to expect about 9 in 10 to say no. CoBunk has no
// cap: you set your own daily goal (Settings.leadGoal), or leave it at no limit and reach as many as you can.
//
// Who counts today: each lead (an owner, or whoever you reach about the house) counts once a day
// when, today (your own time zone), any of these is logged on its person or house:
//   - an activity of kind "call", "text" or "email" (calls you log, and calls, texts and emails sent from CoBunk);
//   - a note that records a message you sent: "Text to…", "Email to…", "Call to…" (logMessage)
//     or "Messaged … on Facebook" (markPostMessaged);
//   - an outbound message (Inbox) to the lead's person.
// A Facebook post you messaged before it was a lead counts once by itself.

/** Your daily goal for owners reached: a whole number, or 0 for no limit (the default). */
export function dailyGoalOf(s: AppState): number {
  const g = Number(s.settings.leadGoal);
  return Number.isFinite(g) && g > 0 ? Math.min(MAX_GOAL, Math.floor(g)) : 0;
}
export const MAX_GOAL = 500;

/** Set the daily goal; 0 (or anything not a positive number) means no limit. */
export function setDailyGoal(s: AppState, goal: number): AppState {
  const g = Number.isFinite(goal) && goal > 0 ? Math.min(MAX_GOAL, Math.floor(goal)) : 0;
  return { ...s, settings: { ...s.settings, leadGoal: g } };
}

export const OUTREACH_KINDS = new Set(["call", "text", "email", "listing-message"]);
export const SENT_NOTE = /^(Text|Email|Call) to |^Messaged .+ on Facebook/;

/** How many owners you've reached out to today, your daily goal (0: no limit), and which leads. */
export function outreachToday(s: AppState, now: string): { count: number; goal: number; leadIds: string[] } {
  const today = dayString(new Date(now));
  const onDay = (at?: string) => !!at && dayString(new Date(at)) === today;
  const byPerson = new Map<string, string>();
  const byHouse = new Map<string, string>();
  for (const l of s.leads) {
    if (!byPerson.has(l.personId)) byPerson.set(l.personId, l.id);
    byHouse.set(l.houseId, l.id);
  }
  const seen = new Set<string>();
  const loose = new Set<string>();
  for (const a of s.activities) {
    if (!onDay(a.at)) continue;
    if (!OUTREACH_KINDS.has(a.kind as string) && !(a.kind === "note" && SENT_NOTE.test(a.text))) continue;
    const id = (a.personId && byPerson.get(a.personId)) || (a.houseId && byHouse.get(a.houseId));
    if (id) seen.add(id);
    else if (!a.personId && !a.houseId && /^Messaged .+ on Facebook/.test(a.text)) loose.add(a.id);
  }
  for (const m of s.messages) {
    if (m.dir !== "out" || !onDay(m.at)) continue;
    const id = byPerson.get(m.personId) || (m.houseId && byHouse.get(m.houseId));
    if (id) seen.add(id);
  }
  return { count: seen.size + loose.size, goal: dailyGoalOf(s), leadIds: [...seen] };
}

// ---------- standby ----------

/** Lead stages where the owner has answered (yes, or no to this house), so asking about their next house makes sense. */
export const canAskStandby = (stage: Stage) => stage === "interested" || stage === "deal" || stage === "closed";

/** The standby leads that came from this lead. */
export const standbyFrom = (s: AppState, leadId: string) => s.leads.filter((l) => l.standby?.fromLeadId === leadId);

/**
 * The owner of a lead has another house coming free: adds it as its own lead, on standby, with
 * the same owner, and a task to call them two weeks before it's free (or today, if sooner).
 */
export function addStandby(s: AppState, fromLeadId: string, input: { address?: string; city?: string; bedrooms?: number; freeOn: string; notes?: string }, now: string): { state: AppState; leadId: string } | null {
  const from = s.leads.find((l) => l.id === fromLeadId);
  const fromHouse = s.houses.find((h) => h.id === from?.houseId);
  const owner = s.people.find((p) => p.id === from?.personId);
  if (!from || !fromHouse || !owner || !/^\d{4}-\d{2}-\d{2}$/.test(input.freeOn)) return null;
  const address = input.address?.trim() || `${owner.name}'s next house`;
  const house: House = {
    id: uid("h"), orgId: s.org.id, address, city: input.city?.trim() || fromHouse.city, ownerId: owner.id, bedrooms: input.bedrooms ?? 0, state: fromHouse.state,
    status: "lead", source: "referral", rooms: [], createdAt: now,
  };
  const lead: Lead = { id: uid("l"), orgId: s.org.id, houseId: house.id, personId: owner.id, status: "new", attempts: 0, standby: { fromLeadId, freeOn: input.freeOn, notes: input.notes?.trim() || undefined }, createdAt: now };
  let state: AppState = { ...s, houses: [...s.houses, house], leads: [lead, ...s.leads] };
  const today = dayString(new Date(now));
  const callOn = addDays(input.freeOn, -14) < today ? today : addDays(input.freeOn, -14);
  state = task(state, { title: `Call ${owner.name} about ${address} (free about ${input.freeOn})`, owner: "Owner", due: callOn, houseId: house.id, personId: owner.id, fromWorkflow: "Standby" }, now);
  state = activity(state, { at: now, kind: "note", text: `Standby: ${owner.name} has another house coming free about ${input.freeOn}${input.address?.trim() ? ` (${address})` : ""}, after ${fromHouse.address}.${input.notes?.trim() ? " " + input.notes.trim() : ""}`, personId: owner.id, houseId: house.id });
  return { state, leadId: lead.id };
}
