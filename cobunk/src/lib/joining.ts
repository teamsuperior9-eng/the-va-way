// The book's steps that sat outside the guided placement: the pre-screen and the tour (LP 22 Day 3-5,
// Ch 4.2 and 5.3), the hold payment (Ch 5.3), the Room Inventory Form gone over item by item (LP 40, Ch 5.4)
// and checked again at move-out, the caseworker release, and who gets the next open bed (Ch 6.5).
// Pure functions, tested in joining.test.ts. Each one ticks the book check it answers, so the step's
// needs and the record agree.

import type { AppState, ID, ISO, PayMethod, Person, Placement } from "./types";
import { activity, addDays, dayString, uid } from "./ops";
import { STAGE } from "./stages";
import { memberRows, type MemberRow } from "./lifecycle";
import { dueDayFor, firstPayment, planAmount, type RentPlan } from "./placement-steps";

// joining.ts can't import ops-fill (ops-fill uses it at move-in), so it has its own small patch helper.
const updatePlacement = (s: AppState, id: ID, fn: (p: Placement) => Placement, now: ISO): AppState =>
  ({ ...s, placements: s.placements.map((p) => (p.id === id ? { ...fn(p), savedAt: now } : p)) });

// ---------- pre-screen (Interested) ----------

/** "Do you have stable income?": the book's second quick question. It never turns anyone away by itself. */
export type IncomeAnswer = "yes" | "no" | "unsure";
export type Intent = "serious" | "asking";
export type Prescreen = { income?: IncomeAnswer; intent?: Intent; tourSentOn?: string };

/** The day the video tour went out: marked by hand, or the "Send the video tour" message. */
export function tourSentOn(s: Pick<AppState, "messages">, p: Pick<Placement, "personId" | "prescreen">): string | undefined {
  if (p.prescreen?.tourSentOn) return p.prescreen.tourSentOn;
  return s.messages.filter((m) => m.personId === p.personId && m.dir === "out" && m.template === "video-tour").map((m) => m.at.slice(0, 10)).sort().at(-1);
}

export function setPrescreen(s: AppState, id: ID, patch: Prescreen, now: ISO): AppState {
  return updatePlacement(s, id, (p) => {
    const prescreen = { ...p.prescreen, ...patch };
    const qualified = !!p.fields.wantsBy && !!prescreen.income;
    const tour = !!(prescreen.tourSentOn || tourSentOn(s, { ...p, prescreen }));
    return { ...p, prescreen, checks: { ...p.checks, bk_qualified: qualified || !!p.checks.bk_qualified, bk_serious: prescreen.intent === "serious", bk_tourSent: tour } };
  }, now);
}

// ---------- hold payment (Ready to move in) ----------

/** What holds the bed: the first payment, as the book says ("To lock it in, first month's rent is due by…"). */
export function holdSuggested(s: AppState, p: Placement): number {
  if (s.settings.holdAmount) return s.settings.holdAmount;
  const house = s.houses.find((h) => h.id === p.houseId);
  const price = house?.rooms.flatMap((r) => r.beds).find((b) => b.id === p.bedId)?.price ?? 0;
  const plan = (p.fields.plan as RentPlan) || "monthly";
  return firstPayment(price, plan, p.fields.moveIn ?? "", dueDayFor(house, plan))?.amount ?? planAmount(price, plan);
}

export function holdProblem(s: AppState, p: Placement, amount: number): string | null {
  if (!p.bedId || !p.houseId) return "Hold a bed first (Screening decision).";
  if (p.decision !== "approved") return "Only after they're approved.";
  if (!(amount > 0)) return "Write the amount.";
  if (p.hold) return "The hold payment is already logged.";
  return null;
}

/** Logs the hold payment in Money. At move-in it counts toward their first payment. */
export function logHold(s: AppState, id: ID, input: { amount: number; on: string; method: PayMethod }, now: ISO): AppState {
  const p = s.placements.find((x) => x.id === id);
  if (!p || holdProblem(s, p, input.amount)) return s;
  const paymentId = uid("pay");
  let state: AppState = { ...s, payments: [...s.payments, { id: paymentId, orgId: s.org.id, personId: p.personId, houseId: p.houseId!, amount: input.amount, on: input.on, forDue: p.fields.moveIn || input.on, method: input.method, label: "Hold payment", createdAt: now }] };
  state = updatePlacement(state, id, (x) => ({ ...x, hold: { amount: input.amount, paidOn: input.on, method: input.method, paymentId }, checks: { ...x.checks, hold: true } }), now);
  const who = s.people.find((x) => x.id === p.personId);
  return activity(state, { at: now, kind: "system", text: `Hold payment of $${input.amount.toLocaleString("en-US")} from ${who?.name ?? "the applicant"} logged. It counts toward the first payment.`, personId: p.personId, placementId: id, houseId: p.houseId });
}

/** At move-in: the hold payment pays toward the first payment on their new rent account. */
export function applyHold(s: AppState, p: Placement): AppState {
  if (!p.hold?.paymentId) return s;
  const account = s.accounts.filter((a) => a.personId === p.personId).sort((a, b) => b.startOn.localeCompare(a.startOn))[0];
  if (!account) return s;
  const forDue = account.first?.due ?? account.startOn;
  return { ...s, payments: s.payments.map((x) => (x.id === p.hold!.paymentId ? { ...x, accountId: account.id, forDue } : x)) };
}

// ---------- Room Inventory Form (LP 40), item by item ----------

export type InventoryItem = { key: string; item: string; group: "Furniture and Fixtures" | "Room Condition"; options: string[] };

/** The book's form, in its own words. The first choice is the good one. */
export const INVENTORY: InventoryItem[] = [
  { key: "bed", item: "Bedframe & Mattress", group: "Furniture and Fixtures", options: ["New", "Good", "Worn"] },
  { key: "linens", item: "Mattress Protector & Linens", group: "Furniture and Fixtures", options: ["New", "Good", "Worn"] },
  { key: "pillows", item: "Pillow(s)", group: "Furniture and Fixtures", options: ["New", "Good", "Worn"] },
  { key: "dresser", item: "Dresser / Storage", group: "Furniture and Fixtures", options: ["New", "Good", "Worn"] },
  { key: "desk", item: "Desk & Chair (if provided)", group: "Furniture and Fixtures", options: ["New", "Good", "Worn"] },
  { key: "curtains", item: "Curtains/Blinds", group: "Furniture and Fixtures", options: ["New", "Good", "Worn"] },
  { key: "closet", item: "Closet & Hangers", group: "Furniture and Fixtures", options: ["New", "Good", "Worn"] },
  { key: "lighting", item: "Lighting (lamp/ceiling)", group: "Furniture and Fixtures", options: ["Working", "Needs repair"] },
  { key: "smoke", item: "Smoke Detector in Room", group: "Furniture and Fixtures", options: ["Working", "Needs repair"] },
  { key: "walls", item: "Walls & Paint", group: "Room Condition", options: ["Clean", "Minor marks", "Damaged"] },
  { key: "floor", item: "Flooring", group: "Room Condition", options: ["Clean", "Minor wear", "Damaged"] },
  { key: "doors", item: "Doors/Locks", group: "Room Condition", options: ["Working", "Needs repair"] },
  { key: "windows", item: "Windows/Screens", group: "Room Condition", options: ["Working", "Needs repair"] },
  { key: "clean", item: "General Cleanliness", group: "Room Condition", options: ["Clean", "Needs attention"] },
  { key: "keys", item: "Keys", group: "Room Condition", options: ["Present", "Missing"] },
];

export type InventoryEntry = { condition?: string; note?: string };
/** At move-out: the same items, how they compare, and any charge against the deposit. */
export type InventoryOut = { on: string; items: Record<string, { condition?: string; note?: string; charge?: number }> };
export type Inventory = { items: Record<string, InventoryEntry>; signedOn?: string; out?: InventoryOut };

export const inventoryLeft = (inv: Inventory | undefined) => INVENTORY.filter((i) => !inv?.items[i.key]?.condition);

export function setInventoryItem(s: AppState, id: ID, key: string, patch: InventoryEntry, now: ISO): AppState {
  return updatePlacement(s, id, (p) => {
    if (p.inventory?.signedOn) return p; // signed: it's the record now
    const items = { ...(p.inventory?.items ?? {}), [key]: { ...(p.inventory?.items[key] ?? {}), ...patch } };
    return { ...p, inventory: { ...p.inventory, items } };
  }, now);
}

/** Both of you went over it and signed. Every item needs its condition first. */
export function signInventory(s: AppState, id: ID, now: ISO): AppState {
  const p = s.placements.find((x) => x.id === id);
  if (!p || inventoryLeft(p.inventory).length || p.inventory?.signedOn) return s;
  const state = updatePlacement(s, id, (x) => ({ ...x, inventory: { ...x.inventory!, signedOn: dayString(new Date(now)) }, checks: { ...x.checks, bk_inventory: true } }), now);
  return activity(state, { at: now, kind: "step", text: "Room Inventory Form gone over item by item and signed by both.", personId: p.personId, placementId: id, houseId: p.houseId });
}

/** The placement a member moved in through: where their inventory is. */
export const movedInPlacement = (s: AppState, personId: ID) =>
  s.placements.filter((p) => p.personId === personId && p.status === "moved_in").sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];

/** Worse than at move-in: a later choice in the book's list than the one written down then. */
export function worse(item: InventoryItem, before: string | undefined, now: string | undefined) {
  if (!now) return false;
  return item.options.indexOf(now) > (before ? item.options.indexOf(before) : 0);
}

/**
 * The move-out inspection, against the move-in inventory. Charges go onto their held deposit, each with
 * the item and what changed, so the itemized return has its reasons.
 */
export function moveOutInspection(s: AppState, personId: ID, out: InventoryOut["items"], now: ISO): AppState {
  const p = movedInPlacement(s, personId);
  if (!p) return s;
  let state = updatePlacement(s, p.id, (x) => ({ ...x, inventory: { items: x.inventory?.items ?? {}, signedOn: x.inventory?.signedOn, out: { on: dayString(new Date(now)), items: out } } }), now);
  const charges = INVENTORY.filter((i) => (out[i.key]?.charge ?? 0) > 0).map((i) => ({ what: `${i.item}: ${out[i.key].condition ?? "changed"}${out[i.key].note ? ` (${out[i.key].note})` : ""}`, amount: out[i.key].charge! }));
  const dep = state.deposits.filter((d) => d.personId === personId && d.status === "held").at(-1);
  if (dep && charges.length) {
    const keep = dep.charges.filter((c) => !INVENTORY.some((i) => c.what.startsWith(`${i.item}:`)));
    state = { ...state, deposits: state.deposits.map((d) => (d.id === dep.id ? { ...d, charges: [...keep, ...charges] } : d)) };
  }
  state = { ...state, turnovers: state.turnovers.map((t) => (t.fromPersonId === personId && t.status === "active" ? { ...t, checks: { ...t.checks, inspection: true } } : t)) };
  const who = s.people.find((x) => x.id === personId);
  return activity(state, { at: now, kind: "step", text: `Move-out inspection done for ${who?.name ?? "the member"} against the move-in inventory${charges.length ? `: ${charges.length} ${charges.length === 1 ? "charge" : "charges"} on the deposit` : ", nothing to charge"}.`, personId, placementId: p.id, houseId: p.houseId });
}

// ---------- caseworker release ----------

export type ReleaseHow = "application" | "signed form" | "in writing";
export const RELEASE_HOW: Record<ReleaseHow, string> = { application: "Ticked on their Member Application", "signed form": "Signed a release form", "in writing": "Said yes in writing (text or email)" };

/** A caseworker hears about their client only after the client says yes in writing. No caseworker: nothing to release. */
export const released = (p: Pick<Placement, "caseworkerId" | "release">) => !p.caseworkerId || !!p.release;

export function recordRelease(s: AppState, id: ID, how: ReleaseHow, now: ISO): AppState {
  const p = s.placements.find((x) => x.id === id);
  if (!p?.caseworkerId || p.release) return s;
  const state = updatePlacement(s, id, (x) => ({ ...x, release: { at: now, how } }), now);
  const who = s.people.find((x) => x.id === p.personId);
  const cw = s.people.find((x) => x.id === p.caseworkerId);
  return activity(state, { at: now, kind: "note", text: `${who?.name ?? "The applicant"} said yes to updates for ${cw?.name ?? "their caseworker"} (${RELEASE_HOW[how].toLowerCase()}).`, personId: p.personId, placementId: id });
}

// ---------- who gets the next bed (Ch 6.5) ----------

export type NextUp = MemberRow & { score: number; why: string[]; person: Person; placement: Placement };

/**
 * People on the way in without a bed, best fit first for a bed opening on `opensOn`: they need it by then,
 * they're serious, their documents are in, and they've waited longest. The order is rules, so it's
 * predictable; nothing here turns anyone away.
 */
export function nextForBed(s: AppState, now: ISO, opensOn = dayString(new Date(now))): NextUp[] {
  const out: NextUp[] = [];
  for (const r of memberRows(s, now)) {
    if (STAGE[r.stage].part !== "joining" || r.bedId) continue;
    const placement = s.placements.find((x) => x.id === r.placementId);
    const person = s.people.find((x) => x.id === r.personId);
    if (!placement || !person) continue;
    const why: string[] = [];
    let score = 0;
    const wants = placement.fields.wantsBy || placement.fields.moveIn;
    if (wants) {
      const gap = Math.abs((Date.parse(`${wants}T12:00:00Z`) - Date.parse(`${opensOn}T12:00:00Z`)) / 86_400_000);
      if (gap <= 14) { score += 30 - gap; why.push(wants <= opensOn ? "Needs a room now" : `Wants to move by ${new Date(`${wants}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`); }
    }
    if (placement.prescreen?.intent === "serious") { score += 15; why.push("Serious"); }
    if (placement.prescreen?.intent === "asking") score -= 10;
    const docs = ["id", "income", "consent"].filter((k) => placement.checks[k]).length;
    score += docs * 5 + ["interested", "applied", "documents", "decision"].indexOf(r.stage) * 4;
    if (docs === 3) why.push("Documents in");
    if (tourSentOn(s, placement)) score += 3;
    score += Math.min(10, Math.floor((Date.parse(now) - Date.parse(placement.createdAt)) / 86_400_000) / 3);
    out.push({ ...r, score, why, person, placement });
  }
  return out.sort((a, b) => b.score - a.score || a.since.localeCompare(b.since));
}

/** Beds that open in the next `days`: open now, turning over, or freed by a notice. Soonest first. */
export function bedsOpening(s: AppState, now: ISO, days = 30): { houseId: ID; bedId: ID; on: string; why: string }[] {
  const today = dayString(new Date(now));
  const until = addDays(now, days);
  const out: { houseId: ID; bedId: ID; on: string; why: string }[] = [];
  for (const h of s.houses.filter((x) => x.status === "open" || x.status === "full")) {
    for (const b of h.rooms.flatMap((r) => r.beds)) {
      if (b.matchedId) continue;
      if (b.status === "open") out.push({ houseId: h.id, bedId: b.id, on: today, why: "Open now" });
      else if (b.status === "turnover") out.push({ houseId: h.id, bedId: b.id, on: b.readyOn ?? today, why: "Being turned over" });
      else if (b.memberId) {
        const n = s.people.find((p) => p.id === b.memberId)?.notices?.filter((x) => !x.movedOutAt && !x.cancelledAt).at(-1);
        if (n && n.moveOutOn <= until) out.push({ houseId: h.id, bedId: b.id, on: n.moveOutOn, why: "Member moving out" });
      }
    }
  }
  return out.filter((x) => x.on <= until).sort((a, b) => a.on.localeCompare(b.on));
}
