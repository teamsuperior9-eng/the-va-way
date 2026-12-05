// The website contact form: a company's own website embeds cobunk.com/form/{orgId} in an iframe,
// and each message lands in that company's CoBunk account.
//   publicForms/{orgId}             the form's public settings (on or off, the company's name, its
//                                   privacy and terms links, a colour). Anyone can read it; an
//                                   owner writes it from Settings → Integrations.
//   orgs/{orgId}/webInquiries/{id}  one message, written only by the webForm function. The first
//                                   team app to see it adds it to the records (src/lib/web-inquiry.ts)
//                                   and removes it, like a partner portal referral.
// The form asks only what it needs to get back to someone. Fair housing: never anything about
// disability, health, criminal history, vouchers, age or family.
//
// Pure functions with no server imports, so the app shares these checks (the form page shows the
// same messages the function sends back).

import { validAddress } from "./compose";

export const KINDS = ["room", "caseworker", "landlord", "other"] as const;
export type InquiryKind = (typeof KINDS)[number];
export const KIND_LABEL: Record<InquiryKind, string> = {
  room: "Looking for a room",
  caseworker: "A caseworker or case manager",
  landlord: "A landlord or homeowner",
  other: "Something else",
};

export const MOVE_IN = ["Now", "Within 30 days", "1–3 months", "Just looking"] as const;

export const LIMITS = { name: 80, email: 120, phone: 30, city: 60, message: 1000 } as const;
/** A person takes at least this long to fill the form in. Faster is a script. */
export const MIN_FILL_MS = 2500;
/** Messages a company's form takes in a day. */
export const ORG_DAY_LIMIT = 200;
/** Messages from one address (hashed) in an hour, across every company's form. */
export const IP_HOUR_LIMIT = 6;

/** What the form page sends. `website` is the honeypot: hidden from people, so it stays empty. */
export type WebFormInput = {
  orgId: string;
  kind: string;
  name: string;
  email: string;
  phone: string;
  moveIn: string;
  city: string;
  message: string;
  textOk: boolean;
  website: string;
  /** Milliseconds between the form appearing and being sent. */
  elapsed: number;
  /** A caseworker's referral, field by field, from the company's own Submit a referral form. */
  referral?: ReferralInfo;
  /** A resident's own application, section by section, from the company's own Apply form. */
  application?: ResidentApplication;
};

/**
 * A resident's application from the company's own website, in its sections and order, questions and
 * answers as they were asked. Kept as written so the team reads what the person actually answered;
 * nothing is scored or screened in the function.
 */
export type ResidentApplication = {
  version: 1;
  sections: { title: string; answers: { q: string; a: string }[] }[];
};

/** Big enough for a long application, small enough that the function's 16,000-byte body limit holds. */
export const APPLICATION_LIMITS = { sections: 8, answers: 40, question: 160, answer: 400, text: 6000 } as const;

/**
 * A caseworker's referral from the company's own website, as the team needs it to place someone.
 * The referral asks nothing about health, disability, diagnoses, age beyond 18+, sex or family, and
 * only what's here is kept from it. (The company's resident application, sent separately as a room
 * message, may ask other questions; that's the company's own form, kept as written.)
 * Older referral forms sent `when`, `area` and the like; newer ones send a move-in date and the
 * weekly bed list choice instead. Both still work: anything not sent is "" (or false).
 */
export type ReferralInfo = {
  org: string;
  orgType: string;
  title: string;
  /** The client: first name and last initial only. */
  first: string;
  last: string;
  clientPhone: string;
  staying: string[];
  room: string;
  when: string;
  area: string;
  funding: string[];
  /** Monthly income in dollars, 0 when not given. */
  income: number;
  notes: string;
  /** The day the client needs a bed by, YYYY-MM-DD. Left out (or "") when not given or not a real date. */
  moveInDate?: string;
  /** The caseworker ticked "send me the weekly bed availability list". */
  weeklyList?: boolean;
};

export const REFERRAL_WHEN = ["As soon as possible", "Within 7 days", "Within 30 days", "Flexible"] as const;
/** notes: the same 1,000 characters as the message, so a referral's notes are never cut shorter than the form lets them type. */
export const REFERRAL_LIMITS = { short: 80, word: 60, list: 12, notes: 1000, income: 100_000 } as const;

/** A real calendar day written YYYY-MM-DD (no 2026-02-30), or "". */
export function okDay(x: unknown): string {
  if (typeof x !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(x)) return "";
  const [y, m, d] = x.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? x : "";
}

/** orgs/{orgId}/webInquiries/{id}: one message, cleaned. Only the webForm function writes it. */
export type WebInquiryDoc = {
  id: string;
  orgId: string;
  kind: InquiryKind;
  name: string;
  email: string;
  phone: string;
  moveIn: string; // room seekers only, one of MOVE_IN or ""
  city: string; // landlords only
  message: string;
  textOk: boolean; // the SMS consent box, ticked by them
  createdAt: string;
  /** Caseworkers only: their referral, field by field, when it came from a Submit a referral form. */
  referral?: ReferralInfo;
  /** Room seekers only: their application, section by section, when it came from an Apply form. */
  application?: ResidentApplication;
};

/** publicForms/{orgId}. firestore.rules checks its shape. */
export type PublicFormDoc = {
  orgId: string;
  orgName: string;
  enabled: boolean;
  privacyUrl: string; // "" or https://…
  termsUrl: string; // "" or https://…
  accent: string; // "" or #rrggbb
  updatedAt: string;
};

export const FORM_MESSAGES = {
  closed: "This form isn't taking messages right now.",
  busy: "Lots of messages right now. Please try again in an hour.",
  quick: "That was quick. Check your details, then press Send again.",
  broken: "Something went wrong. Please try again in a minute.",
} as const;

const str = (x: unknown, max: number) => (typeof x === "string" ? x : "").replace(/\s+/g, " ").trim().slice(0, max);
const text = (x: unknown, max: number) => (typeof x === "string" ? x : "").replace(/\r\n?/g, "\n").replace(/[^\S\n]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, max);

export const okOrgId = (x: unknown): x is string => typeof x === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(x);
export const isKind = (x: unknown): x is InquiryKind => typeof x === "string" && (KINDS as readonly string[]).includes(x);
export const phoneDigits = (p: string) => p.replace(/\D/g, "");
export const okHex = (x: unknown): x is string => typeof x === "string" && /^#[0-9a-fA-F]{6}$/.test(x);
export const okHttps = (x: unknown): x is string => {
  if (typeof x !== "string" || x.length > 500 || !/^https:\/\/[^\s"'<>]+$/.test(x)) return false;
  try {
    return new URL(x).protocol === "https:";
  } catch {
    return false;
  }
};

/** The request body as a WebFormInput, whatever was sent. Lengths are checked by formProblem. */
export function readInput(body: unknown): WebFormInput {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const raw = (k: string) => (typeof b[k] === "string" ? (b[k] as string) : "");
  return {
    orgId: raw("orgId"), kind: raw("kind"), name: raw("name"), email: raw("email"), phone: raw("phone"),
    moveIn: raw("moveIn"), city: raw("city"), message: raw("message"), website: raw("website"),
    textOk: b.textOk === true,
    elapsed: typeof b.elapsed === "number" && Number.isFinite(b.elapsed) ? b.elapsed : 0,
    referral: readReferral(b.referral),
    application: readApplication(b.application),
  };
}

/**
 * An application as sent: sections in order, each answer labelled, cleaned and cut to size. Empty
 * answers and empty sections are dropped, as is anything that isn't a section with answers in it.
 * Undefined when nothing usable came through, so a message without an application stays as it was.
 */
export function readApplication(x: unknown): ResidentApplication | undefined {
  if (!x || typeof x !== "object" || Array.isArray(x)) return undefined;
  const L = APPLICATION_LIMITS;
  const raw = (x as { sections?: unknown }).sections;
  if (!Array.isArray(raw)) return undefined;
  let budget = L.text;
  const sections: ResidentApplication["sections"] = [];
  for (const s of raw.slice(0, L.sections)) {
    if (!s || typeof s !== "object") continue;
    const title = text((s as { title?: unknown }).title, L.question);
    const list = (s as { answers?: unknown }).answers;
    if (!title || !Array.isArray(list)) continue;
    const answers: { q: string; a: string }[] = [];
    for (const item of list.slice(0, L.answers)) {
      if (!item || typeof item !== "object") continue;
      const q = text((item as { q?: unknown }).q, L.question);
      const full = text((item as { a?: unknown }).a, L.answer);
      if (!q || !full || budget <= 0) continue;
      const a = full.slice(0, Math.min(L.answer, budget));
      budget -= a.length;
      answers.push({ q, a });
    }
    if (answers.length) sections.push({ title, answers });
  }
  return sections.length ? { version: 1, sections } : undefined;
}

/** A referral as sent, cleaned and cut to size; undefined when there's no client's first name. */
export function readReferral(x: unknown): ReferralInfo | undefined {
  if (!x || typeof x !== "object" || Array.isArray(x)) return undefined;
  const b = x as Record<string, unknown>;
  const L = REFERRAL_LIMITS;
  const list = (v: unknown) => (Array.isArray(v) ? v : []).map((s) => str(s, L.word)).filter(Boolean).slice(0, L.list);
  const first = str(b.first, 40);
  if (!first) return undefined;
  const last = str(b.last, 1).toUpperCase();
  const phone = str(b.clientPhone, LIMITS.phone);
  const income = typeof b.income === "number" && Number.isFinite(b.income) ? Math.round(b.income) : 0;
  const when = str(b.when, L.word);
  const moveInDate = okDay(b.moveInDate);
  return {
    org: str(b.org, L.short), orgType: str(b.orgType, L.word), title: str(b.title, L.short),
    first, last: /^[A-Z]$/.test(last) ? last : "",
    clientPhone: phoneDigits(phone).length >= 10 && phoneDigits(phone).length <= 15 && !/[^\d\s()+.\-x]/i.test(phone) ? phone : "",
    staying: list(b.staying), room: str(b.room, L.word),
    when: (REFERRAL_WHEN as readonly string[]).includes(when) ? when : "",
    area: str(b.area, L.word), funding: list(b.funding),
    income: income > 0 && income <= L.income ? income : 0,
    notes: text(b.notes, L.notes),
    ...(moveInDate ? { moveInDate } : {}),
    ...(b.weeklyList === true ? { weeklyList: true } : {}),
  };
}

/** A filled-in honeypot: a script, not a person. The function says "sent" and drops it. */
export const isBot = (f: Pick<WebFormInput, "website">) => f.website.trim() !== "";
export const tooQuick = (f: Pick<WebFormInput, "elapsed">) => !(f.elapsed >= MIN_FILL_MS);

/** Why the form can't be sent yet, or null. The same messages show on the form. */
export function formProblem(f: WebFormInput): string | null {
  if (!okOrgId(f.orgId)) return "This form isn't set up right. Please contact the company another way.";
  if (!isKind(f.kind)) return "Pick what brings you here.";
  const name = f.name.trim();
  if (!name) return "Add your name.";
  if (f.name.length > LIMITS.name) return `Keep your name under ${LIMITS.name} characters.`;
  const email = f.email.trim();
  const phone = f.phone.trim();
  if (!email && !phone) return "Add an email or a phone number so we can reach you.";
  if (email && (f.email.length > LIMITS.email || !validAddress(email))) return "Check your email address.";
  if (phone && (f.phone.length > LIMITS.phone || phoneDigits(phone).length < 10 || phoneDigits(phone).length > 15 || /[^\d\s()+.\-x]/i.test(phone))) return "Check your phone number.";
  if (f.textOk && !phone) return "Add a phone number to get texts, or untick the box.";
  if (f.kind === "room" && f.moveIn && !(MOVE_IN as readonly string[]).includes(f.moveIn)) return "Pick when you need to move in.";
  if (f.kind === "landlord" && f.city.length > LIMITS.city) return `Keep the city under ${LIMITS.city} characters.`;
  if (f.message.length > LIMITS.message) return `Keep your message under ${LIMITS.message.toLocaleString("en-US")} characters.`;
  return null;
}

/** The message as saved: trimmed, cut to size, and only the fields that go with its kind. */
export function newInquiry(f: WebFormInput, o: { id: string; now: string }): WebInquiryDoc {
  const kind = isKind(f.kind) ? f.kind : "other";
  const phone = str(f.phone, LIMITS.phone);
  return {
    id: o.id,
    orgId: f.orgId,
    kind,
    name: str(f.name, LIMITS.name),
    email: str(f.email, LIMITS.email).toLowerCase(),
    phone,
    moveIn: kind === "room" && (MOVE_IN as readonly string[]).includes(f.moveIn) ? f.moveIn : "",
    city: kind === "landlord" ? str(f.city, LIMITS.city) : "",
    message: text(f.message, LIMITS.message),
    textOk: f.textOk === true && !!phone,
    createdAt: o.now,
    ...(kind === "caseworker" && f.referral ? { referral: f.referral } : {}),
    ...(kind === "room" && f.application ? { application: f.application } : {}),
  };
}

/** The form's settings as the form page uses them. Anything odd is dropped. */
export function readForm(d: unknown, orgId: string): PublicFormDoc | null {
  if (!d || typeof d !== "object") return null;
  const x = d as Record<string, unknown>;
  if (x.orgId !== orgId) return null;
  return {
    orgId,
    orgName: str(x.orgName, 200),
    enabled: x.enabled === true,
    privacyUrl: okHttps(x.privacyUrl) ? x.privacyUrl : "",
    termsUrl: okHttps(x.termsUrl) ? x.termsUrl : "",
    accent: okHex(x.accent) ? x.accent : "",
    updatedAt: typeof x.updatedAt === "string" ? x.updatedAt : "",
  };
}

/** Why an owner's form settings can't be saved, or null. Matches firestore.rules. */
export function formSettingsProblem(f: { privacyUrl: string; termsUrl: string; accent: string }): string | null {
  if (f.privacyUrl && !okHttps(f.privacyUrl)) return "The privacy policy link has to start with https://.";
  if (f.termsUrl && !okHttps(f.termsUrl)) return "The terms link has to start with https://.";
  if (f.accent && !okHex(f.accent)) return "Pick a colour like #1d4634.";
  return null;
}

// ---------- limits ----------

export const dayOf = (iso: string) => iso.slice(0, 10);
export const hourOf = (iso: string) => iso.slice(0, 13);

/** The next count for a window (a day or an hour), or null once the limit is reached. */
export function nextWindowCount(saved: { window?: string; count?: number } | undefined, window: string, limit: number): number | null {
  const n = saved?.window === window ? saved.count ?? 0 : 0;
  return n >= limit ? null : n + 1;
}

/** The text hashed for the per-address limit. The salt is secret and the hour is in it, so the hash can't be matched to an address later. */
export const ipHashInput = (salt: string, ip: string, hour: string) => `${salt}|${hour}|${ip.trim().toLowerCase()}`;

// ---------- how the form looks ----------

export type FormTheme = { accent: string; onAccent: string; ink: string; bg: string; radius: number };

/** Black or white text, whichever reads better on a colour. */
export function textOn(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.45 ? "#111111" : "#ffffff";
}

/**
 * The form's colours: the iframe's address (?accent=%231d4634&ink=…&bg=…&radius=16) first, then
 * the company's colour. Hex colours and a radius of 0 to 32 only; anything else is ignored.
 */
export function formTheme(q: { get(name: string): string | null }, savedAccent = ""): FormTheme {
  const hex = (k: string) => { const v = q.get(k); return okHex(v) ? v.toLowerCase() : ""; };
  const accent = hex("accent") || (okHex(savedAccent) ? savedAccent.toLowerCase() : "") || "#1d4634";
  const r = q.get("radius");
  const radius = r !== null && /^\d{1,2}$/.test(r) && Number(r) <= 32 ? Number(r) : 12;
  return { accent, onAccent: textOn(accent), ink: hex("ink") || "#17251d", bg: hex("bg") || "transparent", radius };
}
