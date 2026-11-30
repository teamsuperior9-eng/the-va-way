// The member app's home screen, worked out from the member's portal (portal.ts). Pure, with tests.
//
//   rentRing        the ring around "days until rent": how far through this rent period you are
//   payMonths       paid and expected rent by month, for the payments chart
//   gettingStarted  a new member's steps: application, documents, deposit, first rent, move-in, rules
//   noticeCountdown the days left before a move-out, once notice is given
//   attention       what needs the member now, most urgent first

import type { Portal, PortalMoveIn, PortalPayLink } from "./portal";
import { memberRent } from "./portal";
import { addDays, addMonths, daysBetween, dueDates, monthEnd, monthOf } from "../../functions/src/rent";

/** "Ms. Gloria Diaz" → "Gloria". */
export const firstName = (name: string) => name.replace(/^(Ms\.|Mrs\.|Mr\.|Dr\.)\s*/, "").trim().split(/\s+/)[0] || name;

export function greeting(hour: number) {
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

/** "2026-12-05" → "Dec 5". */
export const shortDay = (d: string) => new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });

// ---------- pay links ----------

/** A hold payment or deposit link in the member app: paid, past its due day, or waiting. */
export function linkState(l: Pick<PortalPayLink, "paidAt" | "dueOn">, today: string): "paid" | "late" | "open" {
  if (l.paidAt) return "paid";
  return l.dueOn && l.dueOn < today ? "late" : "open";
}

// ---------- the rent ring ----------

export type RentRing = {
  tone: "late" | "due" | "ok" | "agency" | "none";
  /** 0 to 1: how much of the ring is drawn. */
  progress: number;
  /** In the middle of the ring: a number, and the word under it. */
  big: string;
  small: string;
};

const PERIOD = { weekly: 7, biweekly: 14 } as const;

export function rentRing(p: Portal, today: string): RentRing {
  const a = p.account;
  const rent = memberRent(p, today);
  if (!a || !rent) return { tone: "none", progress: 0, big: "–", small: "no plan yet" };
  if (a.payer === "agency") return { tone: "agency", progress: 1, big: "✓", small: "agency pays" };
  if (rent.late.length) return { tone: "late", progress: 1, big: String(rent.late[0].daysLate || 1), small: rent.late[0].daysLate === 1 ? "day late" : "days late" };
  if (rent.owedTotal > 0) return { tone: "due", progress: 1, big: "Now", small: "due today" };
  if (!rent.next) return { tone: "ok", progress: 1, big: "✓", small: "paid up" };
  const left = Math.max(0, daysBetween(today, rent.next.due));
  const prev = dueDates(a, addDays(today, -62), today).at(-1);
  const period = a.plan === "monthly" ? (prev ? daysBetween(prev, rent.next.due) : 30) : PERIOD[a.plan];
  const progress = Math.min(1, Math.max(0.04, 1 - left / Math.max(1, period)));
  return { tone: "ok", progress, big: String(left), small: left === 1 ? "day to rent" : "days to rent" };
}

// ---------- the payments chart ----------

export type PayMonth = { ym: string; label: string; paid: number; expected: number };

const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The last `count` months, oldest first: what they paid in each, and the rent that came due in it. */
export function payMonths(p: Portal, today: string, count = 6): PayMonth[] {
  const now = monthOf(today);
  const a = p.account;
  return Array.from({ length: count }, (_, i) => {
    const ym = addMonths(now, i - (count - 1));
    const paid = Math.round(p.payments.filter((x) => monthOf(x.on) === ym).reduce((n, x) => n + x.amount, 0) * 100) / 100;
    let expected = 0;
    if (a && a.payer !== "agency") {
      const from = `${ym}-01` < a.startOn ? a.startOn : `${ym}-01`;
      const end = monthEnd(ym);
      const to = a.endOn && a.endOn < end ? a.endOn : end;
      if (from <= to) {
        for (const due of dueDates(a, from, to)) expected += a.first?.due === due ? a.first.amount : a.amount;
      }
    }
    return { ym, label: MONTH[Number(ym.slice(5, 7)) - 1], paid, expected };
  });
}

/** Totals for the payments card: this calendar year, and every payment on record. */
export function payTotals(p: Portal, today: string) {
  const year = today.slice(0, 4);
  const thisYear = p.payments.filter((x) => x.on.startsWith(year));
  return {
    year: Math.round(thisYear.reduce((n, x) => n + x.amount, 0) * 100) / 100,
    count: p.payments.length,
    last: p.payments[0],
  };
}

// ---------- getting started ----------

/** The placement steps, in placement-steps.ts order, as a member would say them. */
export const MOVE_IN_STEPS = [
  { key: "inquiry", title: "You reached out" },
  { key: "application", title: "Member Application" },
  { key: "documents", title: "Your documents" },
  { key: "screening", title: "Approval" },
  { key: "agreement", title: "Agreement and deposit" },
  { key: "movein", title: "Move-in" },
] as const;

export const stepDone = (m: PortalMoveIn | undefined, key: (typeof MOVE_IN_STEPS)[number]["key"]) => {
  if (!m) return false;
  if (m.status === "moved_in") return true;
  const i = MOVE_IN_STEPS.findIndex((x) => x.key === key);
  return m.completed.includes(i) || (key === "application" && !!m.appliedOn) || (key === "screening" && m.decision === "approved");
};

/** Each of the team's stages (stages.ts), in a member's words. */
const MEMBER_STAGE: Partial<Record<NonNullable<PortalMoveIn["stage"]>, { label: string; tone: "g" | "y" | "r" | "b" | "" }>> = {
  interested: { label: "In progress", tone: "y" },
  applied: { label: "Application received", tone: "b" },
  documents: { label: "Documents needed", tone: "y" },
  decision: { label: "Being reviewed", tone: "b" },
  ready: { label: "Approved", tone: "g" },
  moving_in: { label: "Moving in", tone: "g" },
  declined: { label: "Not approved", tone: "r" },
  withdrew: { label: "Withdrawn", tone: "" },
};

/** Where their Member Application stands: the team's stage for them, so both apps say the same thing. */
export function applicationStatus(m: PortalMoveIn | undefined): { label: string; tone: "g" | "y" | "r" | "b" | ""; done: number; total: number } | null {
  if (!m) return null;
  const total = MOVE_IN_STEPS.length;
  const done = MOVE_IN_STEPS.filter((s) => stepDone(m, s.key)).length;
  if (m.status === "moved_in") return { label: "Moved in", tone: "g", done: total, total };
  const said = m.stage ? MEMBER_STAGE[m.stage] : undefined;
  if (said) return { ...said, done, total };
  if (m.status === "declined" || m.decision === "declined") return { label: "Not approved", tone: "r", done, total };
  if (m.decision === "approved") return { label: "Approved", tone: "g", done, total };
  if (m.appliedOn) return { label: "Application received", tone: "b", done, total };
  return { label: "In progress", tone: "y", done, total };
}

export type StartStep = { key: string; title: string; text: string; done: boolean; href: string; action: string };

/** A new member's first steps. Only the ones that apply to them. */
export function gettingStarted(p: Portal, today: string, rulesRead: boolean): StartStep[] {
  const out: StartStep[] = [];
  const m = p.moveIn;
  if (m) {
    out.push({
      key: "application", title: "Fill in your Member Application", href: "/my/moving", action: "See where it stands",
      done: stepDone(m, "application"),
      text: m.appliedOn ? "We have your application." : "Your house manager sends you the link.",
    });
  }
  const waiting = p.toSign?.length ?? 0;
  if (waiting || p.signed?.length || m) {
    out.push({
      key: "sign", title: "Sign your documents", href: "/my/documents", action: "Read and sign",
      done: waiting === 0,
      text: waiting ? `${waiting} waiting for your signature.` : "Everything is signed.",
    });
  }
  const depositLink = p.payLinks?.find((l) => l.kind === "deposit");
  if (p.deposit || depositLink || (m && !stepDone(m, "agreement"))) {
    const linkOpen = !!depositLink && !depositLink.paidAt;
    out.push({
      key: "deposit", title: "Pay your deposit", href: linkOpen ? `/pay/${depositLink!.token}` : "/my/rent",
      action: linkOpen ? "Pay it now" : "See your deposit",
      done: !!p.deposit || !!depositLink?.paidAt,
      text: p.deposit || depositLink?.paidAt ? "Your deposit is in. It's kept apart from rent."
        : linkOpen ? `$${depositLink!.amount.toLocaleString()} to pay${depositLink!.dueOn ? ` by ${shortDay(depositLink!.dueOn)}` : ""}. Pay it here by card.`
        : "Your house manager tells you the amount and how to pay.",
    });
  }
  const a = p.account;
  if (a) {
    const byAgency = a.payer === "agency";
    out.push({
      key: "rent", title: "Make your first rent payment", href: "/my/rent", action: "Go to rent",
      done: byAgency || p.payments.length > 0,
      text: byAgency ? "Your agency pays your rent." : p.payments.length ? "Your first payment is in." : "See what's due and pay online or another way.",
    });
  }
  const moveDay = m?.movedInOn ?? a?.startOn;
  if (moveDay || p.house) {
    const done = m?.status === "moved_in" || (!!moveDay && moveDay <= today);
    out.push({
      key: "movein", title: "Move in", href: "/my/house", action: "See your house",
      done,
      text: moveDay ? (done ? "Welcome home." : `Move-in day is ${shortDay(moveDay)}.`) : "Your house manager sets the day with you.",
    });
  }
  if (p.rules.length) {
    out.push({
      key: "rules", title: "Read the house rules", href: "/my/house#rules", action: "Read them",
      done: rulesRead,
      text: rulesRead ? "Thanks for reading them." : `${p.rules.length} short rules everyone in the house follows.`,
    });
  }
  return out;
}

/**
 * Show the getting-started card until every step is done, and for two weeks after move-in.
 * Members who moved in over two months ago only see it for something real (not the rules tick).
 */
export function showGettingStarted(p: Portal, steps: StartStep[], today: string) {
  if (!steps.length) return false;
  const moveDay = p.moveIn?.movedInOn ?? p.account?.startOn;
  const settled = !!moveDay && daysBetween(moveDay, today) > 60;
  if (steps.some((s) => !s.done && !(settled && s.key === "rules"))) return true;
  return !!moveDay && daysBetween(moveDay, today) <= 14;
}

// ---------- moving out ----------

export function noticeCountdown(p: Portal, today: string): { left: number; progress: number; total: number } | null {
  const n = p.notice;
  if (!n) return null;
  const total = Math.max(1, daysBetween(n.givenOn, n.moveOutOn));
  const left = daysBetween(today, n.moveOutOn);
  return { left, total, progress: Math.min(1, Math.max(0, 1 - left / total)) };
}

/** The first move-out date written notice sent today can give: the Member Agreement's days, or tomorrow if the team hasn't set them. */
export const earliestMoveOutFor = (p: Portal, today: string) => addDays(today, p.noticeDays ?? 1);

/** Why this move-out date can't go in their notice yet, or null. */
export function moveOutProblem(p: Portal, today: string, moveOutOn: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(moveOutOn)) return "Pick the day you'll move out.";
  const first = earliestMoveOutFor(p, today);
  if (moveOutOn < first) return p.noticeDays ? `Your Member Agreement asks for ${p.noticeDays} days of notice, so the earliest is ${shortDay(first)}.` : "Pick a day after today.";
  return null;
}

/** Their written notice, in the words the team reads in the Message center. */
export function noticeWords(moveOutOn: string, reason: string): string {
  const day = new Date(`${moveOutOn}T12:00:00`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
  const why = reason.trim();
  return `This is my written notice that I'm moving out. My move-out date is ${day}.${why ? ` Reason: ${why}` : ""}`;
}

// ---------- what needs you now ----------

export type Attention = { key: string; text: string; href: string; tone: "r" | "y" | "b" };

/** `pay`: the member's saved card and autopay (member-pay.ts), when known. */
export type AttentionPay = { autopay: boolean; card?: unknown; lastCharge?: { status: string } };

export function attention(p: Portal, today: string, pay?: AttentionPay): Attention[] {
  const out: Attention[] = [];
  const rent = memberRent(p, today);
  const autopay = !!pay?.autopay && !!pay.card;
  if (pay?.lastCharge?.status === "failed" && rent && rent.owedTotal > 0) out.push({ key: "autopay", text: "Autopay didn't go through. Pay your rent another way.", href: "/my/rent#card", tone: "r" });
  if (rent && p.account?.payer !== "agency") {
    if (rent.late.length) out.push({ key: "late", text: `Rent is late: $${rent.owedTotal.toLocaleString()} to pay.`, href: "/my/rent", tone: "r" });
    else if (rent.owedTotal > 0) out.push(autopay
      ? { key: "due", text: `Rent is due: $${rent.owedTotal.toLocaleString()}. Autopay pays it with your card.`, href: "/my/rent", tone: "b" }
      : { key: "due", text: `Rent is due: $${rent.owedTotal.toLocaleString()}.`, href: "/my/rent", tone: "y" });
  }
  for (const l of (p.payLinks ?? []).filter((x) => !x.paidAt)) {
    const late = linkState(l, today) === "late";
    const what = l.kind === "deposit" ? "Your deposit" : "Your hold payment";
    out.push({ key: `link-${l.token}`, text: `${what} of $${l.amount.toLocaleString()} ${late ? "is past due" : l.dueOn ? `is due ${shortDay(l.dueOn)}` : "is ready to pay"}.`, href: `/pay/${l.token}`, tone: late ? "r" : "y" });
  }
  const waiting = p.toSign?.length ?? 0;
  if (waiting) out.push({ key: "sign", text: waiting === 1 ? `"${p.toSign![0].title}" is waiting for your signature.` : `${waiting} documents are waiting for your signature.`, href: "/my/documents", tone: "y" });
  const c = noticeCountdown(p, today);
  if (c && c.left >= 0 && c.left <= 14) out.push({ key: "moveout", text: c.left === 0 ? "Today is your move-out day." : `Your move-out is in ${c.left} day${c.left === 1 ? "" : "s"}.`, href: "/my/moving", tone: "b" });
  const soon = p.repairs.find((r) => r.status === "scheduled" && r.when && r.when >= today && daysBetween(today, r.when) <= 3);
  if (soon) out.push({ key: "repair", text: `Someone is coming to fix "${soon.title}" on ${shortDay(soon.when!)}.`, href: "/my/repairs", tone: "b" });
  return out;
}
