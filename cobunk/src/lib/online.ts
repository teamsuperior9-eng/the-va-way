// Rent paid online (Stripe). Pure functions with tests.
//
// In accounts mode the payRent function and Stripe's webhook save the payment records
// (functions/src/index.ts); any open team app then "settles" them here: marks the bed paid,
// closes rent reminder tasks and logs the payment, once. Sample mode pays right here instead,
// with no money moved.

import type { Activity, AppState, Payment } from "./types";
import { syncLate } from "./ops-run";
import { buildPortal, memberRent } from "./portal";
import { dayString, uid } from "./ops";
import { onlinePayments } from "../../functions/src/rent";

/** Online payments the team's app hasn't settled yet. */
export const unsettled = (s: AppState) => s.payments.filter((p) => p.online && !p.online.settled);

/**
 * Settles online payments: marks them settled, logs each payment once (the log entry's id comes
 * from the payment, so two team apps doing this at once write the same entry), and updates the
 * bed's late flag and rent reminder tasks.
 */
export function settleOnline(s: AppState, now: string): AppState {
  const todo = unsettled(s);
  if (!todo.length) return s;
  let state: AppState = { ...s, payments: s.payments.map((p) => (p.online && !p.online.settled ? { ...p, online: { ...p.online, settled: true as const } } : p)) };
  const bySession = new Map<string, Payment[]>();
  for (const p of todo) bySession.set(p.online!.session, [...(bySession.get(p.online!.session) ?? []), p]);
  const logs: Activity[] = [];
  for (const ps of bySession.values()) {
    const first = ps[0];
    const id = `a-${first.id}`;
    if (state.activities.some((a) => a.id === id)) continue;
    const who = state.people.find((x) => x.id === first.personId);
    const h = state.houses.find((x) => x.id === first.houseId);
    const amount = ps.reduce((n, p) => n + p.amount, 0);
    logs.push({
      id, orgId: state.org.id, at: first.createdAt, kind: "note", personId: first.personId, houseId: first.houseId,
      text: `Rent paid online: $${amount.toLocaleString()} from ${who?.name ?? "a member"} for ${h?.address ?? "rent"}${ps.length > 1 ? ` (${ps.length} due dates)` : ""}${first.online?.test ? ". Test: no money moved" : first.method === "bank" ? ", by bank" : ""}.`,
    });
  }
  state = { ...state, activities: [...logs, ...state.activities] };
  for (const accountId of new Set(todo.map((p) => p.accountId).filter((x): x is string => !!x))) state = syncLate(state, accountId, now);
  return state;
}

/** Sample mode: a member pays what they owe now (or their next rent) online. Nothing is charged. */
export function payOnlineSample(s: AppState, personId: string, now: string): { state: AppState; amount: number } {
  const portal = buildPortal(s, personId);
  const rent = portal ? memberRent(portal, dayString(new Date(now))) : null;
  const acct = s.accounts.find((a) => a.id === portal?.account?.id);
  if (!rent || !acct || !rent.pay.length) return { state: s, amount: 0 };
  const records = onlinePayments({ orgId: s.org.id, account: acct, parts: rent.pay, session: uid("sample"), method: "card", now, test: true });
  return { state: settleOnline({ ...s, payments: [...s.payments, ...records] }, now), amount: rent.payTotal };
}
