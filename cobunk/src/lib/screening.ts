// Screening: your written rules, checked against what's on the record. Pure functions, tested in
// screening.test.ts.
//
// Each rule is a kind of check: income against the bed price, agreeing to the house rules, a move-in date
// that works, a document that's in, or a call a person makes (background, rental history). CoBunk works out
// what it can from the application, the documents and the bed, and shows what it decided from; a person can
// always set a rule by hand, and that wins. Nobody is approved until every rule passes, and a "no" has to
// name a rule they don't meet. The rules in force are saved on each decision, so a later change never
// rewrites one.
//
// Older companies' rules are plain sentences: their kind is read from the words (kindOf), nothing is
// rewritten.

import type { AppState, ID, ISO, Placement, ScreenResult } from "./types";

export type RuleKind = "income" | "agrees" | "date" | "document" | "review";
export type DocKey = "id" | "income" | "consent";

export type ScreeningRule = {
  id: ID;
  text: string;
  kind?: RuleKind;
  /** income: monthly income at least this many times the bed price. */
  ratio?: number;
  /** document: which one. */
  doc?: DocKey;
  /** date: how many days after the bed is ready they can still move in. */
  days?: number;
};

export const RULE_KINDS: { kind: RuleKind; label: string; hint: string }[] = [
  { kind: "income", label: "Income", hint: "Monthly income from any lawful source, against the bed price." },
  { kind: "agrees", label: "Agrees to the house rules", hint: "From the signed application, or ticked when they read the rules." },
  { kind: "date", label: "Move-in date", hint: "They can move in within a set number of days of the bed being ready." },
  { kind: "document", label: "A document is in", hint: "Photo ID, proof of income or the signed background check consent." },
  { kind: "review", label: "Your call, with a reason", hint: "You decide, the same way for everyone: background, rental history." },
];
export const DOC_LABEL: Record<DocKey, string> = { id: "Photo ID", income: "Proof of income", consent: "Background check consent" };
export const DEFAULT_RATIO = 2;
export const DEFAULT_DAYS = 30;

/**
 * A rule about who someone is, or where their income comes from, rather than what they can do. Fair
 * housing: none of these may be saved, as a new rule or by editing one.
 */
const BLOCKED = /\b(section\s*8|vouchers?|ssi|ssdi|disabilit|welfare|benefits? only|on assistance|in a program|religio|christian|muslim|jewish|race|racial|ethnic|national origin|immigra|citizen|pregnan|children|kids|famil|married|gender|\bsex\b|sexual|years old|\bage\b|diagnos|mental|medical|wheelchair|hiv|homeless|shelter|esa\b|emotional support|service animal|assistance animal)/i;

export function ruleProblem(text: string): string | null {
  if (!text.trim()) return "Write the rule.";
  if (BLOCKED.test(text)) return "This rule looks like it's about who someone is, where their income comes from, or an assistance animal. Rules can only be about things like income amount, rental history and following the house rules.";
  return null;
}

/** The kind a rule is: as saved, or read from the words of an older one. */
export function kindOf(r: ScreeningRule): RuleKind {
  if (r.kind) return r.kind;
  const t = r.text.toLowerCase();
  if (/\bincome\b.*\b(\d+(\.\d+)?)\s*(×|x|times)|\b(\d+(\.\d+)?)\s*(×|x|times)\b.*\b(rent|price|bed)/.test(t)) return "income";
  if (/house rules|agrees? to the rules|follow(s)? the rules/.test(t)) return "agrees";
  if (/move in by|move-in date|can move in/.test(t)) return "date";
  if (/photo id|\bid\b|consent/.test(t)) return "document";
  return "review";
}
export const ratioOf = (r: ScreeningRule) => r.ratio ?? (Number(/(\d+(?:\.\d+)?)\s*(?:×|x|times)/i.exec(r.text)?.[1]) || DEFAULT_RATIO);
export const docOf = (r: ScreeningRule): DocKey => r.doc ?? (/consent|background/i.test(r.text) ? "consent" : /income/i.test(r.text) ? "income" : "id");

/** The company's rules, each with its kind filled in. */
export const rulesOf = (s: Pick<AppState, "settings">): (ScreeningRule & { kind: RuleKind })[] => s.settings.screeningRules.map((r) => ({ ...r, kind: kindOf(r) }));

// ---------- reading the record ----------

/** Monthly income: what was entered, or the amount a caseworker gave with the referral ("$1,200/mo"). */
export function incomeOf(p: Pick<Placement, "fields">): number | null {
  const typed = Number(String(p.fields.income ?? "").replace(/[$,\s]/g, ""));
  if (typed > 0) return typed;
  const m = /\$\s?([\d,]+(?:\.\d+)?)\s*\/\s*mo/i.exec(p.fields.note ?? "");
  return m ? Number(m[1].replace(/,/g, "")) : null;
}

type BedInfo = { price: number; ready: string };
const today = (now: string) => now.slice(0, 10);

/** The bed they're held for, or the cheapest one open, with the day it's ready. */
function bedFor(s: AppState, p: Placement, now: string): (BedInfo & { held: boolean }) | null {
  const ready = (h: AppState["houses"][number], b: AppState["houses"][number]["rooms"][number]["beds"][number]) =>
    b.status === "open" ? today(now) : b.status === "turnover" ? b.readyOn ?? today(now) : s.launches.find((l) => l.houseId === h.id)?.fields.openDate || today(now);
  const h = s.houses.find((x) => x.id === p.houseId);
  const b = h?.rooms.flatMap((r) => r.beds).find((x) => x.id === p.bedId);
  if (h && b) return { price: b.price, ready: ready(h, b), held: true };
  let best: (BedInfo & { held: boolean }) | null = null;
  for (const x of s.houses) {
    if (!["open", "full", "launching"].includes(x.status)) continue;
    for (const r of x.rooms) for (const y of r.beds) {
      if (y.status === "filled" || (y.matchedId && y.matchedId !== p.personId) || !y.price) continue;
      if (!best || y.price < best.price) best = { price: y.price, ready: ready(x, y), held: false };
    }
  }
  return best;
}

const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const shortDay = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00`) - Date.parse(`${a}T12:00:00`)) / 86_400_000);

export type Verdict = {
  result: ScreenResult;
  /** What it was decided from, or what it waits for. */
  why: string;
  /** "auto": CoBunk worked it out. "you": set by hand. */
  by: "auto" | "you";
  /** CoBunk's own reading, when a person set it differently. */
  auto?: { result: ScreenResult; why: string };
};

/** What the record says about one rule, or null when only a person can say. */
export function autoVerdict(s: AppState, p: Placement, r: ScreeningRule, now: string): { result: ScreenResult; why: string } | null {
  switch (kindOf(r)) {
    case "income": {
      const ratio = ratioOf(r);
      const bed = bedFor(s, p, now);
      const income = incomeOf(p);
      if (!income) return { result: "waiting", why: "Their monthly income (Documents)" };
      if (!bed) return { result: "waiting", why: "A bed to compare with" };
      const need = bed.price * ratio;
      const line = `${money(income)} a month against ${money(need)} (${ratio}× the ${money(bed.price)} ${bed.held ? "bed" : "lowest open bed"})`;
      if (income < need) return { result: "fail", why: line };
      if (!p.checks.income) return { result: "waiting", why: `Proof of income. ${line}` };
      return { result: "pass", why: line };
    }
    case "agrees": {
      if (p.application?.answers.ack) return { result: "pass", why: `Signed the application's acknowledgment${p.application.answers.signedOn ? ` on ${shortDay(p.application.answers.signedOn)}` : ""}` };
      if (p.checks.rulesRead) return { result: "pass", why: "Read the house rules" };
      return { result: "waiting", why: "Read the house rules (Application)" };
    }
    case "date": {
      const moveIn = p.fields.moveIn;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(moveIn ?? "")) return { result: "waiting", why: "A move-in date" };
      const bed = bedFor(s, p, now);
      if (!bed?.held) return { result: "pass", why: `Can move in ${shortDay(moveIn)}` };
      const late = daysBetween(bed.ready, moveIn) - (r.days ?? DEFAULT_DAYS);
      return late > 0
        ? { result: "fail", why: `Wants ${shortDay(moveIn)}; the bed is ready ${shortDay(bed.ready)}, ${late} days past the ${r.days ?? DEFAULT_DAYS} allowed` }
        : { result: "pass", why: `Moves in ${shortDay(moveIn)}; the bed is ready ${shortDay(bed.ready)}` };
    }
    case "document": {
      const d = docOf(r);
      return p.checks[d] ? { result: "pass", why: `${DOC_LABEL[d]} is in` } : { result: "waiting", why: DOC_LABEL[d] };
    }
    case "review":
      return null;
  }
}

/** One rule's result: set by hand if a person did, otherwise what CoBunk read, otherwise waiting on a person. */
export function verdict(s: AppState, p: Placement, r: ScreeningRule, now: string): Verdict {
  const auto = autoVerdict(s, p, r, now);
  const mine = p.screen[r.id];
  if (mine) {
    const why = p.screenWhy?.[r.id] || (mine === "pass" ? "You marked it met" : mine === "fail" ? "You marked it not met" : "You're waiting on it");
    return { result: mine, why, by: "you", ...(auto && auto.result !== mine ? { auto } : {}) };
  }
  if (auto) return { ...auto, by: "auto" };
  return { result: "waiting", why: "Your call: mark it met or not, with a reason", by: "auto" };
}

export type Screening = {
  rows: { rule: ScreeningRule & { kind: RuleKind }; v: Verdict }[];
  passed: number;
  waiting: number;
  failed: number;
  /** Every rule passes: they can be approved. */
  ready: boolean;
};

export function screeningOf(s: AppState, p: Placement, now: string): Screening {
  const rows = rulesOf(s).map((rule) => ({ rule, v: verdict(s, p, rule, now) }));
  const n = (r: ScreenResult) => rows.filter((x) => x.v.result === r).length;
  return { rows, passed: n("pass"), waiting: n("waiting"), failed: n("fail"), ready: rows.length > 0 && n("pass") === rows.length };
}

/** The rules and results a decision was made on, saved with it. */
export type ScreenedWith = { at: ISO; rules: { id: ID; text: string; result: ScreenResult; why: string }[] };
export const snapshot = (sc: Screening, now: string): ScreenedWith => ({ at: now, rules: sc.rows.map(({ rule, v }) => ({ id: rule.id, text: rule.text, result: v.result, why: v.why })) });

/** Why a decision can't be made yet, or null. */
export function approveProblem(sc: Screening): string | null {
  if (!sc.rows.length) return "Write your screening rules first.";
  if (sc.failed) return `${sc.failed === 1 ? "A rule isn't" : `${sc.failed} rules aren't`} met. Decline based on it, or check it again.`;
  if (sc.waiting) return `Waiting on ${sc.rows.filter((x) => x.v.result === "waiting").map((x) => x.v.why.replace(/\.$/, "")).join("; ")}.`;
  return null;
}
