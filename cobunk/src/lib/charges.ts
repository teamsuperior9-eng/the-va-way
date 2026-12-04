// Late fees and one-time fees on a rent account (RentAccount.charges). They're owed like rent:
// Money lists them, the member app shows them, and paying online (or autopay) covers them.
// Pure functions with tests.

import type { AppState, RentCharge } from "./types";
import { activity, addDays, dayString } from "./ops";
import { rentRows, chargeLabel } from "./money";
import { syncLate } from "./ops-run";

const today = (now: string) => dayString(new Date(now));
const fmt = (n: number) => `$${n.toLocaleString("en-US")}`;
const cents = (n: number) => Math.round(n * 100) / 100;

/** The late fee's id for one rent due date: the same in every team app, so it's only added once. */
export const lateId = (due: string) => `late-${due}`;

/** The most a single charge can be. */
export const CHARGE_MAX = 10000;

export function chargeProblem(i: { label: string; amount: number; due: string }): string | null {
  if (!i.label.trim()) return "Say what it's for.";
  if (!(i.amount > 0)) return "Enter an amount.";
  if (i.amount > CHARGE_MAX) return `That's more than ${fmt(CHARGE_MAX)}. Split it, or record it another way.`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(i.due)) return "Pick the day it's due.";
  return null;
}

function withCharge(s: AppState, accountId: string, c: RentCharge): AppState {
  return { ...s, accounts: s.accounts.map((a) => (a.id === accountId ? { ...a, charges: [...(a.charges ?? []), c] } : a)) };
}

/** A one-time fee on a member's rent: an admin fee, a returned payment, a repair they caused. */
export function addCharge(s: AppState, accountId: string, i: { label: string; amount: number; due: string }, now: string): AppState {
  const a = s.accounts.find((x) => x.id === accountId);
  if (!a || chargeProblem(i)) return s;
  const c: RentCharge = { id: `fee-${now.replace(/\D/g, "").slice(0, 17)}-${(a.charges?.length ?? 0) + 1}`, kind: "fee", label: i.label.trim().slice(0, 60), amount: cents(i.amount), due: i.due, addedAt: now };
  const state = withCharge(s, accountId, c);
  const who = s.people.find((p) => p.id === a.personId);
  return syncLate(activity(state, { at: now, kind: "note", text: `${c.label} of ${fmt(c.amount)} added to ${who ? `${who.name}'s` : "the"} rent, due ${c.due}.`, personId: a.personId, houseId: a.houseId }), accountId, now);
}

/** The late fee for one rent due date, at today's fee. Nothing if it's already there (or was waived). */
export function addLateFee(s: AppState, accountId: string, due: string, now: string, auto = false): AppState {
  const a = s.accounts.find((x) => x.id === accountId);
  const fee = s.settings.money.lateFee;
  if (!a || !(fee > 0) || a.charges?.some((c) => c.id === lateId(due))) return s;
  const c: RentCharge = { id: lateId(due), kind: "late", label: "Late fee", amount: cents(fee), due: today(now), forDue: due, addedAt: now };
  const who = s.people.find((p) => p.id === a.personId);
  const state = withCharge(s, accountId, c);
  return syncLate(activity(state, { at: now, kind: "note", text: `${fmt(c.amount)} late fee added for ${who?.name ?? "a member"}'s rent due ${due}${auto ? " (added by itself, as Money › Plans says)" : ""}.`, personId: a.personId, houseId: a.houseId }), accountId, now);
}

/** Let a charge go. It stays on the account as waived, so it isn't added again. */
export function waiveCharge(s: AppState, accountId: string, chargeId: string, now: string): AppState {
  const a = s.accounts.find((x) => x.id === accountId);
  const c = a?.charges?.find((x) => x.id === chargeId);
  if (!a || !c || c.waived) return s;
  const paid = s.payments.filter((p) => p.accountId === a.id && p.charge === c.id).reduce((n, p) => n + p.amount, 0);
  if (paid >= c.amount) return s;
  const state: AppState = { ...s, accounts: s.accounts.map((x) => (x.id === accountId ? { ...x, charges: x.charges!.map((y) => (y.id === chargeId ? { ...y, waived: now } : y)) } : x)) };
  const who = s.people.find((p) => p.id === a.personId);
  return syncLate(activity(state, { at: now, kind: "note", text: `${chargeLabel(c)} of ${fmt(c.amount)} waived for ${who?.name ?? "a member"}.`, personId: a.personId, houseId: a.houseId }), accountId, now);
}

/**
 * Rent that's late and should get the late fee by itself: Money › Plans says so, the rent was due
 * on or after the day that was turned on, the member pays it themselves, and the fee isn't there yet.
 */
export function lateFeesToAdd(s: AppState, now: string): { accountId: string; due: string }[] {
  const from = s.settings.money.autoLateFrom;
  if (!from || !(s.settings.money.lateFee > 0)) return [];
  const t = today(now);
  const start = from > addDays(t, -60) ? from : addDays(t, -60);
  return rentRows(s, start, t, t)
    .filter((r) => r.status === "late" && !r.charge && r.account && r.account.payer === "member" && !r.account.endOn && !r.account.charges?.some((c) => c.id === lateId(r.due)))
    .map((r) => ({ accountId: r.account!.id, due: r.due }));
}

export function addLateFees(s: AppState, now: string): AppState {
  return lateFeesToAdd(s, now).reduce((x, l) => addLateFee(x, l.accountId, l.due, now, true), s);
}

/** Turn adding the late fee by itself on (from today) or off. */
export function setAutoLate(s: AppState, on: boolean, now: string): AppState {
  const money = { ...s.settings.money };
  if (on) money.autoLateFrom = money.autoLateFrom ?? today(now);
  else delete money.autoLateFrom;
  return { ...s, settings: { ...s.settings, money } };
}

