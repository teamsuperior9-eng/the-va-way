// The Member Application as a public web form: a company shares cobunk.com/apply/{orgId} (or
// ?h={houseId} for one house), and applicants, or their caseworker, fill it in on a phone.
//   publicApplications/{orgId}       the link's public settings (on or off, the company's name,
//                                    the houses it's offered for). Anyone can read it; the owner or
//                                    VA writes it from the waitlist.
//   orgs/{orgId}/applications/{id}   one application, written only by the memberApplication
//                                    function. The first team app to see it adds it to the records
//                                    (src/lib/member-application.ts) and removes it.
//
// The questions are the Launch Pack's Member Application, word for word, in its order. Everyone
// gets the same questions; nothing else is asked.
//
// Pure functions with no server imports, so the form page shows the same messages the function
// sends back.

import { validAddress } from "./compose";
import { okOrgId, phoneDigits } from "./webform";

// ---------- the application's own words ----------

export const APP_WORDS = {
  title: "Member Application",
  intro: "Thank you for your interest in becoming a Member of our shared housing program. Please complete this short application so we can ensure this is a good fit.",
  propertyName: "Property Name:",
  propertyAddress: "Property Address:",
  personal: "Personal Information",
  living: "Current Living Situation",
  work: "Employment or Assistance",
  background: "Background",
  backgroundNote: "(We do not run background checks but safety is our priority.)",
  emergency: "Emergency Contact",
  ack: "Membership Acknowledgment",
  ackText: "I understand this is a membership agreement, not a lease or tenancy. I will be a Member of this shared housing community with a license to occupy, which can be revoked if rules are not followed.",
  signature: "Member Signature:",
  date: "Date:",
} as const;

export type YesNo = "yes" | "no" | "";

/** The answers, in the application's order. Labels are its own. */
export type ApplicationAnswers = {
  fullName: string;
  dob: string;
  phone: string;
  email: string;
  livingNow: string;
  whyNow: string;
  howLong: string;
  employed: YesNo;
  employedWhere: string;
  assisted: YesNo;
  assistedBy: string;
  pets: YesNo;
  smoke: YesNo;
  violence: YesNo;
  emergencyName: string;
  emergencyRelationship: string;
  emergencyPhone: string;
  ack: boolean;
  signature: string;
  signedOn: string;
};

export type AnswerKey = keyof ApplicationAnswers;

/** Each question as the application words it, grouped under its headings. A section's note comes after its questions. */
export const QUESTIONS: { section: string; note?: string; items: { key: AnswerKey; label: string; kind: "text" | "long" | "yesno" | "date" | "email" | "tel" }[] }[] = [
  {
    section: APP_WORDS.personal,
    items: [
      { key: "fullName", label: "Full Name:", kind: "text" },
      { key: "dob", label: "Date of Birth:", kind: "date" },
      { key: "phone", label: "Phone Number:", kind: "tel" },
      { key: "email", label: "Email Address:", kind: "email" },
    ],
  },
  {
    section: APP_WORDS.living,
    items: [
      { key: "livingNow", label: "Where are you currently living?", kind: "long" },
      { key: "whyNow", label: "Why are you looking for housing right now?", kind: "long" },
      { key: "howLong", label: "How long do you expect to stay?", kind: "text" },
    ],
  },
  {
    section: APP_WORDS.work,
    items: [
      { key: "employed", label: "Are you currently employed?", kind: "yesno" },
      { key: "employedWhere", label: "If yes, where?", kind: "text" },
      { key: "assisted", label: "Are you receiving assistance from an organization, hospital, or caseworker?", kind: "yesno" },
      { key: "assistedBy", label: "If yes, name of organization/caseworker:", kind: "text" },
    ],
  },
  {
    section: APP_WORDS.background,
    note: APP_WORDS.backgroundNote,
    items: [
      { key: "pets", label: "Do you have any pets?", kind: "yesno" },
      { key: "smoke", label: "Do you smoke?", kind: "yesno" },
      { key: "violence", label: "Any history of violence or unsafe behavior?", kind: "yesno" },
    ],
  },
  {
    section: APP_WORDS.emergency,
    items: [
      { key: "emergencyName", label: "Name:", kind: "text" },
      { key: "emergencyRelationship", label: "Relationship:", kind: "text" },
      { key: "emergencyPhone", label: "Phone:", kind: "tel" },
    ],
  },
];

/** "Are you currently employed?" and the rest, without the colon, for lists of answers. */
export const ANSWER_LABEL: Record<AnswerKey, string> = Object.fromEntries([
  ...QUESTIONS.flatMap((q) => q.items.map((i) => [i.key, i.label.replace(/:$/, "")])),
  ["ack", APP_WORDS.ack],
  ["signature", APP_WORDS.signature.replace(/:$/, "")],
  ["signedOn", APP_WORDS.date.replace(/:$/, "")],
]) as Record<AnswerKey, string>;

/** Which answers only make sense after a yes. */
export const AFTER_YES: Partial<Record<AnswerKey, AnswerKey>> = { employedWhere: "employed", assistedBy: "assisted" };

// ---------- limits ----------

export const APP_LIMITS = { short: 120, long: 600, name: 80, email: 120, phone: 30 } as const;
/** A person takes at least this long to fill the application in. Faster is a script. */
export const APP_MIN_FILL_MS = 8000;
/** Applications a company takes in a day. */
export const APP_ORG_DAY_LIMIT = 100;
/** Applications from one address (hashed) in an hour, across every company. A caseworker may send a few. */
export const APP_IP_HOUR_LIMIT = 8;
/** Houses a company can offer the link for. */
export const APP_MAX_HOUSES = 50;

// ---------- what's sent and what's saved ----------

/** Who filled it in, when a caseworker does it for their client. */
export type Filler = { name: string; organization: string; email: string; phone: string };

/** What the page sends. `website` is the honeypot: hidden from people, so it stays empty. */
export type ApplicationInput = {
  orgId: string;
  houseId: string;
  answers: ApplicationAnswers;
  /** A caseworker filling it in for their client. */
  byCaseworker: boolean;
  caseworker: Filler;
  textOk: boolean;
  website: string;
  elapsed: number;
};

/** orgs/{orgId}/applications/{id}: one application, cleaned. Only the memberApplication function writes it. */
export type ApplicationDoc = {
  id: string;
  orgId: string;
  houseId: string; // "" when they didn't pick one
  propertyName: string;
  propertyAddress: string;
  answers: ApplicationAnswers;
  caseworker: Filler | null;
  textOk: boolean;
  createdAt: string;
};

export type OfferedHouse = { id: string; name: string; address: string };

/** publicApplications/{orgId}. firestore.rules checks its shape. */
export type PublicApplicationDoc = {
  orgId: string;
  orgName: string;
  enabled: boolean;
  houses: OfferedHouse[];
  updatedAt: string;
};

export const APP_MESSAGES = {
  closed: "This application isn't taking new applications right now.",
  busy: "Lots of applications right now. Please try again in an hour.",
  quick: "That was quick. Check your answers, then press Send again.",
  broken: "Something went wrong. Please try again in a minute.",
} as const;

export const BLANK_ANSWERS: ApplicationAnswers = {
  fullName: "", dob: "", phone: "", email: "", livingNow: "", whyNow: "", howLong: "",
  employed: "", employedWhere: "", assisted: "", assistedBy: "", pets: "", smoke: "", violence: "",
  emergencyName: "", emergencyRelationship: "", emergencyPhone: "", ack: false, signature: "", signedOn: "",
};
export const BLANK_FILLER: Filler = { name: "", organization: "", email: "", phone: "" };

const one = (x: unknown, max: number) => (typeof x === "string" ? x : "").replace(/\s+/g, " ").trim().slice(0, max);
const many = (x: unknown, max: number) => (typeof x === "string" ? x : "").replace(/\r\n?/g, "\n").replace(/[^\S\n]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, max);
const raw = (x: unknown) => (typeof x === "string" ? x : "");
const yesNo = (x: unknown): YesNo => (x === "yes" || x === "no" ? x : "");
export const isDay = (x: unknown): x is string => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x) && !Number.isNaN(Date.parse(`${x}T12:00:00Z`));
export const okHouseId = (x: unknown): x is string => typeof x === "string" && /^[A-Za-z0-9_-]{0,80}$/.test(x);

const LONG: AnswerKey[] = ["livingNow", "whyNow"];
const YES_NO: AnswerKey[] = ["employed", "assisted", "pets", "smoke", "violence"];
const maxFor = (k: AnswerKey) => (k === "fullName" || k === "emergencyName" || k === "signature" ? APP_LIMITS.name : k === "email" ? APP_LIMITS.email : k === "phone" || k === "emergencyPhone" ? APP_LIMITS.phone : LONG.includes(k) ? APP_LIMITS.long : APP_LIMITS.short);

/** The request body as an ApplicationInput, whatever was sent. Lengths are checked by applicationProblem. */
export function readApplication(body: unknown): ApplicationInput {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const a = (b.answers && typeof b.answers === "object" ? b.answers : {}) as Record<string, unknown>;
  const c = (b.caseworker && typeof b.caseworker === "object" ? b.caseworker : {}) as Record<string, unknown>;
  const answers = { ...BLANK_ANSWERS };
  for (const k of Object.keys(BLANK_ANSWERS) as AnswerKey[]) {
    if (k === "ack") answers.ack = a.ack === true;
    else if (YES_NO.includes(k)) (answers as Record<string, unknown>)[k] = yesNo(a[k]);
    else (answers as Record<string, unknown>)[k] = raw(a[k]);
  }
  return {
    orgId: raw(b.orgId), houseId: raw(b.houseId), answers,
    byCaseworker: b.byCaseworker === true,
    caseworker: { name: raw(c.name), organization: raw(c.organization), email: raw(c.email), phone: raw(c.phone) },
    textOk: b.textOk === true,
    website: raw(b.website),
    elapsed: typeof b.elapsed === "number" && Number.isFinite(b.elapsed) ? b.elapsed : 0,
  };
}

export const appIsBot = (f: Pick<ApplicationInput, "website">) => f.website.trim() !== "";
export const appTooQuick = (f: Pick<ApplicationInput, "elapsed">) => !(f.elapsed >= APP_MIN_FILL_MS);

const badPhone = (p: string) => phoneDigits(p).length < 10 || phoneDigits(p).length > 15 || /[^\d\s()+.\-x]/i.test(p);

/** Why the application can't be sent yet, or null. The same messages show on the page. */
export function applicationProblem(f: ApplicationInput): string | null {
  if (!okOrgId(f.orgId) || !okHouseId(f.houseId)) return "This application link isn't set up right. Please contact the company another way.";
  const a = f.answers;
  if (f.byCaseworker) {
    if (!f.caseworker.name.trim()) return "Add your name, as the caseworker filling this in.";
    if (f.caseworker.name.length > APP_LIMITS.name || f.caseworker.organization.length > APP_LIMITS.short) return "Keep your name and organization shorter.";
    const ce = f.caseworker.email.trim();
    const cp = f.caseworker.phone.trim();
    if (!ce && !cp) return "Add your email or phone number, so we can reach you about your client.";
    if (ce && (f.caseworker.email.length > APP_LIMITS.email || !validAddress(ce))) return "Check your email address.";
    if (cp && (f.caseworker.phone.length > APP_LIMITS.phone || badPhone(cp))) return "Check your phone number.";
  }
  if (!a.fullName.trim()) return "Add the Full Name.";
  for (const k of Object.keys(BLANK_ANSWERS) as AnswerKey[]) {
    const v = a[k];
    if (typeof v === "string" && v.length > maxFor(k)) return `Keep “${ANSWER_LABEL[k]}” under ${maxFor(k)} characters.`;
  }
  const email = a.email.trim();
  const phone = a.phone.trim();
  if (!email && !phone && !f.byCaseworker) return "Add a Phone Number or an Email Address so we can reach you.";
  if (email && !validAddress(email)) return "Check the Email Address.";
  if (phone && badPhone(phone)) return "Check the Phone Number.";
  if (a.emergencyPhone.trim() && badPhone(a.emergencyPhone.trim())) return "Check the emergency contact's Phone.";
  if (a.dob && !isDay(a.dob)) return "Check the Date of Birth.";
  if (f.textOk && !phone) return "Add a Phone Number to get texts, or untick the box.";
  // The applicant signs. A caseworker without their client can send it unsigned; the team gets it signed.
  const signing = !!a.signature.trim() || a.ack;
  if (!f.byCaseworker || signing) {
    if (!a.ack) return "Tick the Membership Acknowledgment.";
    if (!a.signature.trim()) return "Type your full name as the Member Signature.";
    if (!isDay(a.signedOn)) return "Add the date next to the signature.";
  }
  return null;
}

/** The application as saved: trimmed and cut to size. The property comes from the company's own list. */
export function newApplication(f: ApplicationInput, o: { id: string; now: string; form: PublicApplicationDoc }): ApplicationDoc {
  const house = f.houseId ? o.form.houses.find((h) => h.id === f.houseId) : undefined;
  const answers = { ...BLANK_ANSWERS };
  for (const k of Object.keys(BLANK_ANSWERS) as AnswerKey[]) {
    const v = f.answers[k];
    if (k === "ack") answers.ack = f.answers.ack === true;
    else if (YES_NO.includes(k)) (answers as Record<string, unknown>)[k] = yesNo(v);
    else if (k === "email") answers.email = one(v, APP_LIMITS.email).toLowerCase();
    else (answers as Record<string, unknown>)[k] = LONG.includes(k) ? many(v, maxFor(k)) : one(v, maxFor(k));
  }
  for (const [after, q] of Object.entries(AFTER_YES) as [AnswerKey, AnswerKey][]) if (answers[q] !== "yes") (answers as Record<string, unknown>)[after] = "";
  if (!isDay(answers.dob)) answers.dob = "";
  if (!isDay(answers.signedOn)) answers.signedOn = "";
  const cw = f.byCaseworker
    ? { name: one(f.caseworker.name, APP_LIMITS.name), organization: one(f.caseworker.organization, APP_LIMITS.short), email: one(f.caseworker.email, APP_LIMITS.email).toLowerCase(), phone: one(f.caseworker.phone, APP_LIMITS.phone) }
    : null;
  return {
    id: o.id,
    orgId: f.orgId,
    houseId: house ? house.id : "",
    propertyName: house?.name ?? "",
    propertyAddress: house?.address ?? "",
    answers,
    caseworker: cw,
    textOk: f.textOk === true && !!answers.phone,
    createdAt: o.now,
  };
}

/** The link's settings as the page uses them. Anything odd is dropped. */
export function readPublicApplication(d: unknown, orgId: string): PublicApplicationDoc | null {
  if (!d || typeof d !== "object") return null;
  const x = d as Record<string, unknown>;
  if (x.orgId !== orgId) return null;
  const houses = (Array.isArray(x.houses) ? x.houses : [])
    .filter((h): h is Record<string, unknown> => !!h && typeof h === "object" && okHouseId((h as Record<string, unknown>).id) && !!(h as Record<string, unknown>).id)
    .slice(0, APP_MAX_HOUSES)
    .map((h) => ({ id: h.id as string, name: one(h.name, 120), address: one(h.address, 200) }));
  return { orgId, orgName: one(x.orgName, 200), enabled: x.enabled === true, houses, updatedAt: typeof x.updatedAt === "string" ? x.updatedAt : "" };
}
