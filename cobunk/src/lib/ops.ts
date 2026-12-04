// State changes. Each takes the current state and returns a new one, so they're easy to test
// and the same code can later write to Firestore.

import type { Activity, AppState, Deal, House, Lead, LeadSource, LeadStatus, Person, Task } from "./types";
import { DEAL_STEPS, dealBeds, dealResult, stepTitle } from "./deal-steps";
import { money } from "./deal-math";
import { startLaunch } from "./ops-launch";
import { recordSellerNote, recordSignedLease } from "./ops-run";
import { noteSkip } from "./step-skips";

let counter = 0;
export function uid(prefix: string) {
  counter += 1;
  const rnd = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${rnd}${counter}`;
}

// Dates in the user's own time zone, shared with the server (functions/src/rent.ts).
export { addDays, dayString } from "../../functions/src/rent";
import { addDays, dayString } from "../../functions/src/rent";

const norm = (s?: string) => (s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
const digits = (s?: string) => (s ?? "").replace(/\D/g, "");

export function blankDeal(id: string, orgId: string, h: House, now: string): Deal {
  const beds = h.bedrooms || 4;
  return {
    id,
    orgId,
    houseId: h.id,
    ownerId: h.ownerId ?? "",
    mode: h.askingPrice && !h.askingRent ? "buy" : "lease",
    step: 0,
    completed: [],
    fields: {},
    lease: { rooms: beds, peoplePerRoom: 1, pricePerPerson: 950, vacancyPct: 5, rent: h.askingRent ?? 0, utilities: 250, deposit: h.askingRent ?? 0, furnishing: beds * 550, otherStartup: 250 },
    buy: { rooms: beds, peoplePerRoom: 1, pricePerPerson: 950, vacancyPct: 5, comps: [], repairs: 0, askingPrice: h.askingPrice ?? 0, down: 10000, years: 10, ratePct: 0, balloonYears: 5, utilities: 250, taxesInsurance: 300, furnishing: beds * 550 },
    tour: {},
    offer: { monthlyRent: h.askingRent ?? 0, termMonths: 24, startDate: "", permissionToRentRooms: true },
    status: "active",
    createdAt: now,
    savedAt: now,
  };
}

export function activity(s: AppState, a: Omit<Activity, "id" | "orgId">): AppState {
  return { ...s, activities: [{ ...a, id: uid("a"), orgId: s.org.id }, ...s.activities] };
}
export function task(s: AppState, t: Omit<Task, "id" | "orgId" | "done" | "createdAt">, now: string): AppState {
  return { ...s, tasks: [...s.tasks, { ...t, id: uid("t"), orgId: s.org.id, done: false, createdAt: now }] };
}

// ---------- people & houses ----------

export type NewLead = {
  address: string;
  city: string;
  bedrooms: number;
  askingRent?: number;
  source: LeadSource;
  listingUrl?: string;
  ownerName: string;
  phone?: string;
  email?: string;
  textOk: boolean;
};

/** Adds a lead. Reuses the person (same phone or email) and the house (same address) if they already exist. */
export function addLead(s: AppState, input: NewLead, now: string): { state: AppState; leadId: string; reused: { person: boolean; house: boolean } } {
  let state = s;
  let person = state.people.find((p) => (digits(input.phone) && digits(p.phone) === digits(input.phone)) || (input.email && norm(p.email) === norm(input.email)));
  const reusedPerson = !!person;
  if (!person) {
    person = { id: uid("p"), orgId: s.org.id, name: input.ownerName.trim(), phone: input.phone?.trim() || undefined, email: input.email?.trim() || undefined, textOk: input.textOk, roles: ["owner_lead"], createdAt: now };
    state = { ...state, people: [...state.people, person] };
  } else if (!person.roles.includes("owner_lead") && !person.roles.includes("landlord")) {
    const id = person.id;
    state = { ...state, people: state.people.map((p) => (p.id === id ? { ...p, roles: [...p.roles, "owner_lead"] } : p)) };
  }
  let house = state.houses.find((h) => norm(h.address) === norm(input.address));
  const reusedHouse = !!house;
  if (!house) {
    house = { id: uid("h"), orgId: s.org.id, address: input.address.trim(), city: input.city.trim(), ownerId: person.id, bedrooms: input.bedrooms, askingRent: input.askingRent, status: "lead", source: input.source, listingUrl: input.listingUrl, rooms: [], createdAt: now };
    state = { ...state, houses: [...state.houses, house] };
  }
  const existing = state.leads.find((l) => l.houseId === house!.id);
  if (existing) return { state, leadId: existing.id, reused: { person: reusedPerson, house: reusedHouse } };
  const lead: Lead = { id: uid("l"), orgId: s.org.id, houseId: house.id, personId: person.id, status: "new", attempts: 0, createdAt: now };
  state = { ...state, leads: [lead, ...state.leads] };
  state = activity(state, { at: now, kind: "system", text: `Lead added: ${house.address} (${person.name}).`, personId: person.id, houseId: house.id });
  return { state, leadId: lead.id, reused: { person: reusedPerson, house: reusedHouse } };
}

export const OUTCOME_LABEL: Record<LeadStatus, string> = {
  new: "Not called yet",
  no_answer: "No answer",
  voicemail: "Left voicemail",
  call_back: "Call back",
  interested: "Interested",
  not_interested: "Not interested",
  deal: "In a deal",
};

export function logCall(s: AppState, leadId: string, outcome: Exclude<LeadStatus, "new" | "deal">, note: string, now: string): AppState {
  const lead = s.leads.find((l) => l.id === leadId);
  if (!lead) return s;
  const p = s.people.find((x) => x.id === lead.personId);
  let state: AppState = { ...s, leads: s.leads.map((l) => (l.id === leadId ? { ...l, status: l.status === "deal" ? "deal" : outcome, attempts: l.attempts + 1, lastCallAt: now } : l)) };
  state = activity(state, { at: now, kind: "call", text: `Called ${p?.name ?? "owner"}: ${OUTCOME_LABEL[outcome]}.${note.trim() ? " " + note.trim() : ""}`, personId: lead.personId, houseId: lead.houseId });
  return state;
}

export function updatePerson(s: AppState, id: string, patch: Partial<Person>): AppState {
  return { ...s, people: s.people.map((p) => (p.id === id ? { ...p, ...patch, id: p.id, orgId: p.orgId } : p)) };
}
export function updateHouse(s: AppState, id: string, patch: Partial<House>): AppState {
  return { ...s, houses: s.houses.map((h) => (h.id === id ? { ...h, ...patch, id: h.id, orgId: h.orgId } : h)) };
}

// ---------- deals ----------

export function startDeal(s: AppState, leadId: string, now: string): { state: AppState; dealId: string } {
  const lead = s.leads.find((l) => l.id === leadId);
  if (!lead) throw new Error("Lead not found");
  const house = s.houses.find((h) => h.id === lead.houseId)!;
  const live = s.deals.find((d) => d.houseId === house.id && d.status !== "lost");
  if (live) return { state: s, dealId: live.id };
  const blank = blankDeal(uid("d"), s.org.id, { ...house, ownerId: house.ownerId ?? lead.personId }, now);
  // A call already logged in Leads carries into the First call step.
  const called = lead.status !== "new" && lead.status !== "deal";
  const deal: Deal = called ? { ...blank, fields: { ...blank.fields, callOutcome: OUTCOME_LABEL[lead.status] } } : blank;
  let state: AppState = {
    ...s,
    deals: [...s.deals, deal],
    leads: s.leads.map((l) => (l.id === leadId ? { ...l, status: "deal" } : l)),
    houses: s.houses.map((h) => (h.id === house.id ? { ...h, status: "deal", dealId: deal.id, ownerId: h.ownerId ?? lead.personId } : h)),
  };
  state = activity(state, { at: now, kind: "step", text: `Deal started for ${house.address}.`, houseId: house.id, personId: lead.personId, dealId: deal.id });
  return { state, dealId: deal.id };
}

export function updateDeal(s: AppState, id: string, fn: (d: Deal) => Deal, now: string): AppState {
  return { ...s, deals: s.deals.map((d) => (d.id === id ? { ...fn(d), savedAt: now } : d)) };
}

export function goToStep(s: AppState, id: string, step: number, now: string): AppState {
  return updateDeal(s, id, (d) => ({ ...d, step: Math.max(0, Math.min(step, DEAL_STEPS.length - 1)) }), now);
}

export function missingForStep(s: AppState, dealId: string, step?: number): string[] {
  const d = s.deals.find((x) => x.id === dealId);
  if (!d) return ["Deal not found"];
  const h = s.houses.find((x) => x.id === d.houseId);
  const p = s.people.find((x) => x.id === d.ownerId);
  if (!h || !p) return ["House or owner record is missing"];
  const def = DEAL_STEPS[step ?? d.step];
  if (!def) return [];
  return def.needs(d, h, p).filter((n) => !n.ok).map((n) => n.label);
}

/** Finish the current step and run what that step does automatically. */
export function completeStep(s: AppState, dealId: string, now: string, skipReason?: string): { state: AppState; missing: string[] } {
  const missing = missingForStep(s, dealId);
  // Unfinished items hold the step unless the person said why they're skipping them (step-skips.ts).
  if (missing.length && !skipReason?.trim()) return { state: s, missing };
  const d = s.deals.find((x) => x.id === dealId)!;
  const h = s.houses.find((x) => x.id === d.houseId)!;
  const p = s.people.find((x) => x.id === d.ownerId)!;
  const def = DEAL_STEPS[d.step];
  const today = dayString(new Date(now));
  const title = stepTitle(d.step, d);
  const wf = `Deal · ${title}`;
  const buy = d.mode === "buy";
  const last = d.step === DEAL_STEPS.length - 1;

  let state = updateDeal(s, dealId, (x) => ({
    ...x,
    completed: x.completed.includes(x.step) ? x.completed : [...x.completed, x.step].sort((a, b) => a - b),
    step: last ? DEAL_STEPS.length : x.step + 1,
    status: last ? "signed" : x.status,
    signedAt: last ? now : x.signedAt,
  }), now);
  state = activity(state, { at: now, kind: "step", text: `${title} done for ${h.address}.`, houseId: h.id, personId: p.id, dealId });
  if (missing.length) state = noteSkip(state, { flow: "deal", id: dealId, step: d.step, title, where: h.address, reason: skipReason!, missing, links: { houseId: h.id, personId: p.id, dealId } }, now);

  switch (def.key) {
    case "found":
      state = task(state, { title: `Call ${p.name} about ${h.address}`, owner: "VA", due: today, houseId: h.id, dealId, personId: p.id, fromWorkflow: wf }, now);
      break;
    case "call":
      state = activity(state, { at: now, kind: "call", text: `Called ${p.name}: ${d.fields.callOutcome}. ${d.fields.callNotes ?? ""}`.trim(), houseId: h.id, personId: p.id, dealId });
      state = task(state, { title: `Run the numbers for ${h.address}`, owner: "Owner", due: today, houseId: h.id, dealId, fromWorkflow: wf }, now);
      break;
    case "numbers": {
      state = updateHouse(state, h.id, { monthlyProfit: Math.round(dealResult(d).profit) });
      state = task(state, { title: `Book a tour of ${h.address} (${d.fields.tourTime || "owner's best time"})`, owner: "VA", due: addDays(now, 1), houseId: h.id, dealId, personId: p.id, fromWorkflow: wf }, now);
      break;
    }
    case "tour":
      state = task(state, { title: `Send the offer for ${h.address}`, owner: "Owner", due: today, houseId: h.id, dealId, fromWorkflow: wf }, now);
      break;
    case "offer":
      state = activity(state, {
        at: now,
        kind: "note",
        text: buy
          ? `Offer sent to ${p.name}: ${money(Number(d.fields.offerPrice))} with ${money(d.buy.down)} down, seller financing over ${d.buy.years} years.`
          : `Offer sent to ${p.name}: ${money(d.offer.monthlyRent)} a month for ${d.offer.termMonths} months, with permission to rent rooms.`,
        houseId: h.id,
        personId: p.id,
        dealId,
      });
      state = updateDeal(state, dealId, (x) => ({ ...x, offer: { ...x.offer, response: x.offer.response ?? "waiting" } }), now);
      state = task(state, { title: `Follow up with ${p.name} on the offer`, owner: "VA", due: addDays(now, 2), houseId: h.id, dealId, personId: p.id, fromWorkflow: wf }, now);
      break;
    case "sign": {
      const plan = dealBeds(d);
      const beds = plan.rooms * plan.perRoom;
      const rooms = Array.from({ length: plan.rooms }, (_, i) => ({
        id: `${h.id}-r${i + 1}`,
        name: `Room ${i + 1}`,
        beds: Array.from({ length: plan.perRoom }, (_, j) => ({ id: `${h.id}-${i + 1}${String.fromCharCode(97 + j)}`, label: `${i + 1}${String.fromCharCode(65 + j)}`, price: plan.price, status: "setup" as const })),
      }));
      state = updateHouse(state, h.id, { status: "launching", rooms: h.rooms.length ? h.rooms : rooms, monthlyProfit: Math.round(dealResult(d).profit) });
      if (!buy) state = updatePerson(state, p.id, { roles: Array.from(new Set([...p.roles.filter((r) => r !== "owner_lead"), "landlord" as const])) });
      const start = (buy ? d.fields.closingDate : d.fields.leaseStart) || addDays(now, 7);
      state = startLaunch(state, h.id, dealId, start, now).state;
      state = buy
        ? recordSellerNote(state, { houseId: h.id, dealId, ownerId: p.id, closing: start, price: Number(d.fields.offerPrice) || d.buy.askingPrice, down: d.buy.down, ratePct: d.buy.ratePct, years: d.buy.years, balloonYears: d.buy.balloonYears, taxesInsurance: d.buy.taxesInsurance }, now)
        : recordSignedLease(state, { houseId: h.id, dealId, ownerId: p.id, start, termMonths: d.offer.termMonths || 12, rent: d.offer.monthlyRent || d.lease.rent }, now);
      state = activity(state, {
        at: now,
        kind: "system",
        text: buy ? `Purchase agreement signed for ${h.address}. ${beds} beds created. Launch steps started.` : `Lease and room-rental permission signed for ${h.address}. ${beds} beds created. Launch steps started.`,
        houseId: h.id,
        personId: p.id,
        dealId,
      });
      break;
    }
  }
  return { state, missing: [] };
}

export function loseDeal(s: AppState, dealId: string, reason: string, now: string): AppState {
  const d = s.deals.find((x) => x.id === dealId);
  if (!d) return s;
  let state = updateDeal(s, dealId, (x) => ({ ...x, status: "lost" }), now);
  state = updateHouse(state, d.houseId, { status: "lead", dealId: undefined });
  state = { ...state, leads: state.leads.map((l) => (l.houseId === d.houseId ? { ...l, status: "not_interested" } : l)) };
  return activity(state, { at: now, kind: "note", text: `Deal closed without a lease${reason ? ": " + reason : "."}`, houseId: d.houseId, personId: d.ownerId, dealId });
}

export function toggleTask(s: AppState, id: string): AppState {
  return { ...s, tasks: s.tasks.map((t) => (t.id === id ? { ...t, done: !t.done } : t)) };
}

export function addNote(s: AppState, text: string, links: { personId?: string; houseId?: string; dealId?: string }, now: string): AppState {
  if (!text.trim()) return s;
  return activity(s, { at: now, kind: "note", text: text.trim(), ...links });
}

// ---------- read helpers ----------

export function bedsOf(h: House) {
  const beds = h.rooms.flatMap((r) => r.beds);
  const filled = beds.filter((b) => b.status === "filled");
  return { total: beds.length, filled: filled.length, open: beds.filter((b) => b.status === "open").length, late: beds.filter((b) => b.late).length, rent: filled.reduce((a, b) => a + b.price, 0) };
}

export function totals(s: AppState) {
  const running = s.houses.filter((h) => h.status === "open" || h.status === "full");
  const t = running.map(bedsOf).reduce((a, b) => ({ total: a.total + b.total, filled: a.filled + b.filled, rent: a.rent + b.rent, late: a.late + b.late }), { total: 0, filled: 0, rent: 0, late: 0 });
  return { ...t, houses: running.length };
}
