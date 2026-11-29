// Pay links: a hold payment or a deposit, paid before move-in by someone with no CoBunk account
// (the applicant, or their caseworker or program). Each link lives at payLinks/{token}: anyone
// with the link can see what it's for and pay it by card through the company's own Stripe
// account. The server marks it paid when Stripe says the money arrived; the team can also mark
// it paid by hand (cash, Cash App…). Any open team app then copies a paid link onto the
// placement once: the hold or deposit is ticked, a deposit is held apart, and it's logged.

import type { AppState, PayMethod } from "./types";
import { holdDeposit } from "./ops-run";
import { updatePlacement } from "./ops-fill";

export type PayKind = "hold" | "deposit";
export const PAY_KIND_LABEL: Record<PayKind, string> = { hold: "Hold payment", deposit: "Deposit" };

export type PayLink = {
  token: string;
  orgId: string;
  kind: PayKind;
  personId: string;
  placementId: string;
  houseId: string;
  bedId?: string;
  /** Dollars. */
  amount: number;
  /** yyyy-mm-dd. */
  dueOn?: string;
  /** Shown on the pay page, copied when the link is made. */
  orgName: string;
  houseAddress: string;
  payerName: string;
  createdAt: string;
  cancelledAt?: string;
  paidAt?: string;
  /** "online": Stripe said it arrived. "hand": the team marked it paid. */
  paidBy?: "online" | "hand";
  method?: PayMethod;
  /** Stripe Checkout session, when paid online. */
  session?: string;
  /** Paid in test mode: no money moved. */
  test?: boolean;
};

export type PayLinkStatus = "paid" | "cancelled" | "late" | "open";
export const STATUS_LABEL: Record<PayLinkStatus, string> = { paid: "Paid", cancelled: "Cancelled", late: "Past due", open: "Waiting" };

export function payLinkStatus(l: PayLink, today: string): PayLinkStatus {
  if (l.paidAt) return "paid";
  if (l.cancelledAt) return "cancelled";
  if (l.dueOn && l.dueOn < today) return "late";
  return "open";
}

/** Online payments CoBunk takes for one link. */
export const MAX_ONLINE = 10000;

export function payLinkProblem(i: { amount: number; dueOn?: string }): string | null {
  if (!(i.amount > 0)) return "Enter the amount.";
  if (i.amount > MAX_ONLINE) return `Pay links go up to $${MAX_ONLINE.toLocaleString()}.`;
  if (Math.round(i.amount * 100) !== i.amount * 100) return "Use dollars and cents.";
  if (i.dueOn && !/^\d{4}-\d{2}-\d{2}$/.test(i.dueOn)) return "Pick the date it's due.";
  return null;
}

/** A new link for a placement, or null when the placement has no house yet. */
export function newPayLink(s: AppState, i: { kind: PayKind; placementId: string; amount: number; dueOn?: string }, token: string, now: string): PayLink | null {
  const p = s.placements.find((x) => x.id === i.placementId);
  const h = s.houses.find((x) => x.id === p?.houseId);
  const who = s.people.find((x) => x.id === p?.personId);
  if (!p || !h || !who) return null;
  return {
    token, orgId: s.org.id, kind: i.kind, personId: p.personId, placementId: p.id, houseId: h.id, ...(p.bedId ? { bedId: p.bedId } : {}),
    amount: Math.round(i.amount * 100) / 100, ...(i.dueOn ? { dueOn: i.dueOn } : {}),
    orgName: s.org.name, houseAddress: h.address, payerName: who.name, createdAt: now,
  };
}

export const payLinkUrl = (origin: string, token: string) => `${origin}/pay/${token}`;

const logId = (l: PayLink) => `a-pay-${l.token.slice(0, 24)}`;

/** Paid links this company's records don't show yet. */
export const unapplied = (s: AppState, links: PayLink[]) => links.filter((l) => l.orgId === s.org.id && l.paidAt && !s.activities.some((a) => a.id === logId(l)));

/**
 * Copies paid links onto the records, once each: ticks the hold or the deposit on the placement,
 * holds a deposit apart, and logs the payment. Two team apps doing this at once write the same.
 */
export function applyPayLinks(s: AppState, links: PayLink[], now: string): AppState {
  const todo = unapplied(s, links);
  if (!todo.length) return s;
  let state = s;
  for (const l of todo) {
    const who = state.people.find((x) => x.id === l.personId);
    const h = state.houses.find((x) => x.id === l.houseId);
    const check = l.kind === "deposit" ? "deposit" : "hold";
    if (state.placements.some((x) => x.id === l.placementId)) {
      state = updatePlacement(state, l.placementId, (x) => ({
        ...x,
        checks: { ...x.checks, [check]: true },
        fields: { ...x.fields, [`${check}Paid`]: String(l.amount) },
      }), now);
    }
    if (l.kind === "deposit" && !state.deposits.some((d) => d.personId === l.personId && d.status === "held")) {
      state = holdDeposit(state, { personId: l.personId, houseId: l.houseId, amount: l.amount, heldOn: (l.paidAt ?? now).slice(0, 10) }, now);
    }
    const how = l.paidBy === "online" ? (l.test ? " online (test: no money moved)" : " online") : l.method ? ` by ${l.method === "cashapp" ? "Cash App" : l.method}` : "";
    state = {
      ...state,
      activities: [{
        id: logId(l), orgId: state.org.id, at: l.paidAt ?? now, kind: "note", personId: l.personId, houseId: l.houseId, placementId: l.placementId,
        text: `${PAY_KIND_LABEL[l.kind]} of $${l.amount.toLocaleString("en-US")} paid${how} for ${who?.name ?? "an applicant"} at ${h?.address ?? l.houseAddress}.`,
      }, ...state.activities],
    };
  }
  return state;
}

/** The message that goes with the link. Yours to change before it's sent. */
export function payLinkMessage(l: PayLink, link: string, to: { name: string; isPayer: boolean }): { subject: string; body: string } {
  const what = PAY_KIND_LABEL[l.kind].toLowerCase();
  const first = to.name.split(" ")[0];
  const due = l.dueOn ? ` It's due ${new Date(`${l.dueOn}T12:00:00`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}.` : "";
  const forWho = to.isPayer ? "your" : `${l.payerName}'s`;
  return {
    subject: `${PAY_KIND_LABEL[l.kind]} for ${l.houseAddress}`,
    body: `Hi ${first},\n\nHere is the link to pay ${forWho} ${what} of $${l.amount.toLocaleString("en-US")} for ${l.houseAddress}.${due}\n\n${link}\n\nThank you,\n${l.orgName}`,
  };
}
