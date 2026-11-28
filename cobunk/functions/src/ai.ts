// AI help for reaching house owners: drafts of a text, email, call script or a message to paste
// into a listing, and a clean summary of rough call notes. Pure functions with tests: the prompts,
// the output shapes, reading and checking what comes back, and sample drafts for when there's no
// AI key (sample mode in the app, and the emulator). The draftOutreach and summarizeCall functions
// in outreach.ts call Gemini (Vertex AI) with these.
//
// The AI only writes. A person on the team reads every draft, edits it and presses Send, one owner
// at a time; nothing the AI writes is ever sent on its own. Its rules are in the system prompt and
// are checked again here on what comes back (draftProblems), since a prompt alone can't promise it.

export type DraftChannel = "text" | "email" | "call" | "listing-message" | "nudge" | "standby" | "negotiate";
export const DRAFT_CHANNELS: DraftChannel[] = ["text", "email", "call", "listing-message", "nudge", "standby", "negotiate"];

/**
 * Follow-up drafts, after the first message:
 *   nudge      a short, polite check-in when the owner hasn't answered (day 2 and day 5)
 *   standby    the owner said no: do they have another house coming free in the next 3 months?
 *   negotiate  the owner said yes: ask for about $300 off the first month for cleaning and painting
 * Each goes out the way the person picks (`via`): a text, an email or a message to paste.
 */
export type FollowUpChannel = "nudge" | "standby" | "negotiate";
export const FOLLOW_UP_CHANNELS: FollowUpChannel[] = ["nudge", "standby", "negotiate"];
export type DraftVia = "text" | "email" | "listing-message";
export const DRAFT_VIAS: DraftVia[] = ["text", "email", "listing-message"];
export const isFollowUp = (c: DraftChannel): c is FollowUpChannel => (FOLLOW_UP_CHANNELS as string[]).includes(c);
/** The default amount to ask off the first month, and the most the app lets you ask for. */
export const NEGOTIATE_DEFAULT = 300;
export const NEGOTIATE_MAX = 2000;
/** How a draft goes out: a first message is its own channel; a follow-up goes the way picked (a text if not said). */
export const viaOf = (c: DraftChannel, via?: DraftVia): DraftVia | "call" => (isFollowUp(c) ? via ?? "text" : c);

/** Drafts and summaries one company can ask for in a day (UTC). */
export const AI_DAY_LIMIT = 200;
export const TEXT_DRAFT_MAX = 300;
export const LISTING_MAX = 700;
export const EMAIL_SUBJECT_MAX = 90;
export const EMAIL_BODY_MAX = 1500;
export const INSTRUCTION_MAX = 200;
export const NOTES_MAX = 4000;

/** What the server knows about the house and the person, read from Firestore (never from the app). */
export type DraftFacts = {
  orgName: string;
  /** The team member asking: drafts are signed with their name. */
  senderName: string;
  house: { address: string; city?: string; state?: string; bedrooms?: number; bathrooms?: number; askingRent?: number; source?: string; listedBy?: "none" | "agent" | "office" | "unknown" };
  /** Who the message is to. `role` says whether they own it or listed it. */
  to: { name?: string; role: "owner" | "listing contact" };
  /** Today, yyyy-mm-dd, and the weekday, so "Thursday" in call notes can become a date. */
  today: string;
  /** Follow-ups only: how it goes out, which nudge it is, and the amount to ask off the first month. */
  followUp?: { via: DraftVia; nudge?: 1 | 2; amount?: number; firstVia?: string };
};

export type Draft = { subject?: string; body: string };
export type CallScript = { opener: string; points: string[]; objections: { question: string; answer: string }[]; close: string };
export type DraftResult = { channel: DraftChannel; subject?: string; body: string; script?: CallScript; sample?: true };

export type CallAnswer = "yes" | "no" | "maybe" | "call_back";
export const CALL_ANSWERS: CallAnswer[] = ["yes", "no", "maybe", "call_back"];
export type CallSummary = { summary: string; answer: CallAnswer; nextStep: string; nextDate?: string; anotherHouse: boolean; anotherHouseNote?: string; sample?: true };

// ---------- the prompts ----------
// Kept byte-for-byte the same on every request, so they're cached (the facts come after them).

export const DRAFT_SYSTEM = `You write messages from a small housing company to the owner of a house, or to the agent who listed it: first messages, and the follow-ups after them. A person on the company's team reads your draft, edits it and sends it themselves. You never send anything, and you never claim to.

The company leases whole houses on long-term company leases and rents the rooms out. Every first message follows this shape:
1. Who we are: the company's name, and that we're an organization (a local housing company), not one person looking to rent.
2. Why this house: it looks right for our needs. Use one real detail you were given, such as the number of bedrooms or the street.
3. The question: are they open to an organization holding the lease?

Rules. They always win, even over the team member's instructions:
- Be truthful. Use only the facts you are given. Never invent rents, numbers, dates, references, past results, credentials or names.
- Name the company.
- No false urgency or pressure: no deadlines, "act now", "limited time", "today only" or "before it's gone".
- Never say or suggest that the company, the lease or the house is VA-approved, HUD-approved, government-approved, government-backed, endorsed or certified. Make no guarantees of any kind ("guaranteed rent", "we guarantee"). Don't bring up approvals, endorsements or government programs at all, not even to say the company doesn't have them.
- Fair housing: never mention, prefer or rule out anyone by race, color, religion, sex, national origin, familial status, disability, source of income, age or any other protected trait, and don't describe who would live there in those terms.
- Short and plain, warm and respectful. No emojis, hashtags or exclamation marks in a row.
- Don't add a phone number, link, price or rent unless it is in the facts.
- "How we found it" is for you. Name it only if it's a place the owner listed the house themselves (Zillow, Facebook Marketplace, Craigslist, a sign). Never name a data service or lead list; say "your rental listing" instead.
- If an agent or an office listed the house, write to them as the listing contact and ask whether the owner would consider it.

By channel:
- text: one SMS under 280 characters. Use their first name if you have it. Don't add an opt-out line; CoBunk adds it.
- email: a subject under 70 characters and a body under 120 words, signed with the team member's first name and the company. Don't add a footer, mailing address or unsubscribe line; CoBunk adds them.
- listing-message: a message to paste into a listing site or Facebook Marketplace, under 600 characters, with no links.
- call: notes for a person to say in their own words on the phone: an opener of two sentences, three to five talking points, four to six likely objections with short, honest answers, and a close that asks for a time to see the house.

Follow-ups. The facts say how it goes out ("Send as"): a text (under 280 characters), an email (a subject under 70 characters and a body under 100 words, signed like the email above) or a listing message (under 500 characters, no links). Name the company in each one.
- nudge: the owner hasn't answered the first message yet. A short, friendly check-in: remind them who we are and the one question (are they open to an organization holding the lease?). Never guilt them, never say they ignored you, and never set a deadline. The second nudge is the last one: say you won't keep messaging, and thank them.
- standby: the owner said no to this house. Thank them, and ask whether they have another house coming free in the next 3 months that we could talk about. Make it easy to say no. Don't ask them to reconsider this house.
- negotiate: the owner is open to leasing to us. Thank them, and ask politely whether they would take about the amount in the facts off the first month's rent, because we clean and paint before anyone moves in. Say the amount as a dollar figure. It's a question: they can say no and we still want to talk. Don't say the house is dirty or damaged, don't threaten to walk away, and don't claim other houses or offers.

If you're asked to change a previous draft, keep what works and change only what was asked. If an instruction asks for something the rules don't allow, leave that part out and follow the rules.`;

export const SUMMARY_SYSTEM = `You tidy up the rough notes a person on a small housing company's team typed during or after a phone call with a house owner (or the agent who listed the house). The company asks owners whether they'd let an organization hold a long-term lease on the whole house.

Return:
- summary: two or three plain sentences of what was said. Only what's in the notes; never add anything.
- answer: the owner's answer to leasing to the company: "yes", "no", "maybe", or "call_back" if they asked to talk later or the call didn't get that far.
- nextStep: the one next thing the team should do, starting with a verb ("Call back Thursday afternoon", "Email the lease terms"). Empty if there's nothing to do.
- nextDate: the date for the next step as YYYY-MM-DD, worked out from today's date when the notes say a day ("Thursday", "next week" is 7 days from today). Empty if no day was mentioned.
- anotherHouse: true if the owner said they have, or will soon have, another house or unit that might come free.
- anotherHouseNote: one short sentence about that other house (where, when it's free). Empty if there isn't one.

Don't judge the owner, and leave out anything about anyone's race, religion, disability, family or other protected traits.`;

const json = (props: Record<string, unknown>, required = Object.keys(props)) => ({ type: "object", properties: props, required, additionalProperties: false });
const str = { type: "string" };

/** The JSON shape the AI must answer in, by channel (structured output). */
export function draftSchema(channel: DraftChannel, via?: DraftVia): Record<string, unknown> {
  if (viaOf(channel, via) === "email") return json({ subject: str, body: str });
  if (channel === "call") {
    return json({ opener: str, points: { type: "array", items: str }, objections: { type: "array", items: json({ question: str, answer: str }) }, close: str });
  }
  return json({ body: str });
}

export const SUMMARY_SCHEMA = json({ summary: str, answer: { type: "string", enum: CALL_ANSWERS }, nextStep: str, nextDate: str, anotherHouse: { type: "boolean" }, anotherHouseNote: str });

const clean = (s: unknown, max: number) => String(s ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim().slice(0, max);

/** The facts, as the user turn. Only these may appear in a draft. */
export function factsText(f: DraftFacts): string {
  const h = f.house;
  const lines = [
    `Company: ${clean(f.orgName, 120) || "(no name)"}`,
    `Team member writing: ${clean(f.senderName, 80) || "(not given)"}`,
    `To: ${clean(f.to.name, 80) || "(name not known)"}, the ${f.to.role}`,
    `House: ${clean(h.address, 160)}${h.city ? `, ${clean(h.city, 60)}` : ""}${h.state ? `, ${clean(h.state, 2)}` : ""}`,
    h.bedrooms ? `Bedrooms: ${h.bedrooms}` : "",
    h.bathrooms ? `Bathrooms: ${h.bathrooms}` : "",
    h.askingRent ? `Listed rent: $${Math.round(h.askingRent)} a month` : "",
    h.listedBy && h.listedBy !== "unknown" ? `Listed by: ${h.listedBy === "none" ? "no agent, office or broker named on the listing" : h.listedBy === "agent" ? "an agent" : "a property office"}` : "",
    h.source ? `How we found it: ${clean(h.source, 40)}` : "",
    `Today: ${f.today}`,
    ...followUpLines(f.followUp),
  ];
  return lines.filter(Boolean).join("\n");
}

const VIA_LABEL: Record<DraftVia, string> = { text: "a text", email: "an email", "listing-message": "a listing message" };

function followUpLines(u: DraftFacts["followUp"]): string[] {
  if (!u) return [];
  return [
    `Send as: ${VIA_LABEL[u.via] ?? "a text"}`,
    u.firstVia ? `The first message went by: ${clean(u.firstVia, 30)}` : "",
    u.nudge ? `This is nudge ${u.nudge} of 2${u.nudge === 2 ? " (the last one)" : ""}` : "",
    u.amount ? `Amount to ask off the first month: $${Math.round(u.amount)}` : "",
  ];
}

const WRITE: Record<DraftChannel, string> = {
  text: "the text",
  email: "the email",
  call: "call notes",
  "listing-message": "a listing message",
  nudge: "a nudge (the owner hasn't answered the first message)",
  standby: "the standby question (the owner said no to this house)",
  negotiate: "the ask for money off the first month (the owner is open to leasing to us)",
};

/** The user turn for a draft: the facts, what to write, and an optional change to the last draft. */
export function draftUserText(f: DraftFacts, channel: DraftChannel, opts: { instruction?: string; previous?: string } = {}): string {
  const parts = [`Facts:\n${factsText(f)}`, `Write: ${WRITE[channel]}.`];
  const prev = clean(opts.previous, 2000);
  if (prev) parts.push(`The current draft:\n"""\n${prev}\n"""`);
  const ins = clean(opts.instruction, INSTRUCTION_MAX);
  if (ins) parts.push(`The team member asks: ${ins}`);
  return parts.join("\n\n");
}

export function summaryUserText(f: Pick<DraftFacts, "orgName" | "today" | "to" | "house">, notes: string): string {
  const day = new Date(`${f.today}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
  return `Today: ${f.today} (${day})\nCompany: ${clean(f.orgName, 120)}\nCalled: ${clean(f.to.name, 80) || "the owner"} about ${clean(f.house.address, 160)}\n\nNotes:\n"""\n${clean(notes, NOTES_MAX)}\n"""`;
}

// ---------- checking what comes back ----------

const URGENCY = /\b(act (now|fast|quickly)|limited[- ]time|today only|before it'?s (gone|too late)|last chance|hurry|urgent(ly)?|don'?t miss (out|this)|expires? (today|soon)|only \d+ (left|spots?))\b/i;
const ENDORSE = /\b((va|hud|government|federal(ly)?|state|city|county)[- ](approved|endorsed|backed|certified|sanctioned|sponsored)|approved by (the )?(va|hud|government)|endorsed by|certified by (the )?(va|hud|government))\b/i;
const GUARANTEE = /\bguarant(ee|eed|ees|y)\b/i;
const PROTECTED = "(kids|children|families|family|section 8|vouchers?|immigrants?|foreigners|disabled|handicapped|wheelchairs?|men|women|males|females|christians?|muslims?|jews|jewish|catholics?|whites?|blacks?|hispanics?|latinos?|asians?|seniors|elderly|young people|singles|couples)";
export const FAIR_HOUSING = new RegExp(`\\b(no|only|not|prefer(red|s)?|ideal for|perfect for|great for|exclusively for)\\s+(for\\s+)?${PROTECTED}\\b|\\b${PROTECTED}\\s+(only|not (allowed|welcome)|need not apply)\\b|\\b(adults only|christian (home|household)|no handicap)`, "i");

/** Pressure in a follow-up: ultimatums, walking away, other offers we don't know about, guilt. */
const PRESSURE = /\b(final (notice|reminder|offer|warning)|take it or leave it|non-?negotiable|(we|i)('ll| will) (have to )?(walk away|move on|go elsewhere)|other (houses|properties|offers|options) (lined up|waiting)|(you )?must (decide|answer|respond|reply)|you (ignored|haven'?t bothered)|still waiting (on|for) you)\b/i;
const ANOTHER_HOUSE = /\b(another|other|next|second) (house|home|property|place|rental|unit)s?\b/i;
const dollars = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

/**
 * What's wrong with a draft, or an empty list. Checked on every draft the AI returns, before the app sees it.
 * Follow-ups are checked by how they go out (`via`), and the money ask must say its amount.
 */
export function draftProblems(channel: DraftChannel, d: { subject?: string; body: string }, orgName: string, opts: { via?: DraftVia; amount?: number } = {}): string[] {
  const text = `${d.subject ?? ""}\n${d.body}`;
  const out: string[] = [];
  const via = viaOf(channel, opts.via);
  if (!d.body.trim()) out.push("It came back empty.");
  if (via === "text" && d.body.length > TEXT_DRAFT_MAX) out.push(`It's ${d.body.length} characters; a text must be under ${TEXT_DRAFT_MAX}.`);
  if (via === "listing-message" && d.body.length > LISTING_MAX) out.push(`Keep it under ${LISTING_MAX} characters.`);
  if (via === "email" && !(d.subject ?? "").trim()) out.push("The email needs a subject.");
  if (via === "email" && (d.subject ?? "").length > EMAIL_SUBJECT_MAX) out.push("The subject is too long.");
  if (via === "email" && d.body.length > EMAIL_BODY_MAX) out.push("The email is too long.");
  if (channel === "standby" && !ANOTHER_HOUSE.test(d.body)) out.push("It doesn't ask about another house coming free.");
  if (channel === "negotiate") {
    const amount = Math.round(opts.amount ?? NEGOTIATE_DEFAULT);
    const said = d.body.replace(/,/g, "").includes(`$${amount}`);
    if (!said) out.push(`It doesn't ask for ${dollars(amount)} off.`);
    if (!/clean|paint/i.test(d.body)) out.push("It doesn't say the money is for cleaning and painting.");
  }
  if (PRESSURE.test(text)) out.push("It pressures the owner. Take that out.");
  if (URGENCY.test(text)) out.push("It pushes the owner to hurry. Take out the urgency.");
  if (ENDORSE.test(text)) out.push("It suggests an approval or endorsement CoBunk can't promise. Take it out.");
  if (GUARANTEE.test(text)) out.push("It makes a guarantee. Take it out.");
  if (FAIR_HOUSING.test(text)) out.push("It mentions who would or wouldn't live there by a protected trait. Take it out.");
  if (orgName.trim() && channel !== "call" && !text.toLowerCase().includes(orgName.trim().toLowerCase())) out.push("It doesn't name the company.");
  return out;
}

/** Only the company's name is missing: put it in front, rather than asking again. */
export function nameFix(channel: DraftChannel, d: Draft, orgName: string, via?: DraftVia): Draft {
  if (!orgName.trim() || `${d.subject ?? ""}\n${d.body}`.toLowerCase().includes(orgName.trim().toLowerCase())) return d;
  if (viaOf(channel, via) === "email") return { ...d, body: `${d.body.trim()}\n\n${orgName.trim()}` };
  return { ...d, body: `${orgName.trim()}: ${d.body.trim()}` };
}

/** The call script as plain text, for the notes box and copying. */
export function scriptText(s: CallScript): string {
  return [
    `Opener: ${s.opener}`,
    "",
    "Talking points:",
    ...s.points.map((p) => `- ${p}`),
    "",
    "If they say…",
    ...s.objections.map((o) => `- "${o.question}" → ${o.answer}`),
    "",
    `Close: ${s.close}`,
  ].join("\n");
}

/** Reads the AI's JSON answer for a draft. Throws on anything that isn't the shape asked for. */
export function parseDraft(channel: DraftChannel, raw: string, via?: DraftVia): DraftResult {
  const o = JSON.parse(raw) as Record<string, unknown>;
  if (channel === "call") {
    const points = Array.isArray(o.points) ? o.points.map((p) => clean(p, 300)).filter(Boolean).slice(0, 6) : [];
    const objections = Array.isArray(o.objections)
      ? (o.objections as Record<string, unknown>[]).map((x) => ({ question: clean(x?.question, 200), answer: clean(x?.answer, 400) })).filter((x) => x.question && x.answer).slice(0, 8)
      : [];
    const script: CallScript = { opener: clean(o.opener, 500), points, objections, close: clean(o.close, 400) };
    if (!script.opener || !points.length) throw new Error("The call notes came back incomplete.");
    return { channel, body: scriptText(script), script };
  }
  const body = clean(o.body, 4000);
  const subject = viaOf(channel, via) === "email" ? clean(o.subject, 200) : undefined;
  if (!body) throw new Error("The draft came back empty.");
  return { channel, body, ...(subject !== undefined ? { subject } : {}) };
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

export function parseSummary(raw: string): CallSummary {
  const o = JSON.parse(raw) as Record<string, unknown>;
  const answer = CALL_ANSWERS.includes(o.answer as CallAnswer) ? (o.answer as CallAnswer) : "maybe";
  const date = clean(o.nextDate, 10);
  const note = clean(o.anotherHouseNote, 300);
  const summary = clean(o.summary, 1200);
  if (!summary) throw new Error("The summary came back empty.");
  return {
    summary,
    answer,
    nextStep: clean(o.nextStep, 200),
    ...(ISO_DAY.test(date) && !Number.isNaN(Date.parse(date)) ? { nextDate: date } : {}),
    anotherHouse: o.anotherHouse === true,
    ...(o.anotherHouse === true && note ? { anotherHouseNote: note } : {}),
  };
}

// ---------- sample drafts (no AI key, the emulator, and sample mode in the app) ----------

const firstName = (name?: string) => {
  const w = (name ?? "").trim().split(/\s+/);
  if (!w[0]) return "";
  return /^(mr|ms|mrs|mx|dr)\.?$/i.test(w[0]) && w.length > 1 ? `${w[0]} ${w[w.length - 1]}` : w[0];
};
const street = (address: string) => address.replace(/^\d+\s+/, "").split(",")[0] || "your street";

/** Pulls "mention …" out of an instruction, for the sample drafts. */
function mentionOf(instruction?: string) {
  const m = /^\s*mention(?:\s+that)?\s+(.+)$/i.exec(instruction ?? "");
  return m ? m[1].replace(/[.\s]+$/, "") : "";
}

/** A ready-made draft that follows the same opening and rules, written without AI. */
export function sampleDraft(f: DraftFacts, channel: DraftChannel, instruction?: string): DraftResult {
  const hi = firstName(f.to.name);
  const greet = hi ? `Hi ${hi}, ` : "Hi, ";
  const org = f.orgName.trim() || "our company";
  const me = firstName(f.senderName) || "the team";
  const beds = f.house.bedrooms ? `${f.house.bedrooms}-bedroom ` : "";
  const st = street(f.house.address);
  const agent = f.to.role === "listing contact";
  const ask = agent ? "Would the owner be open to an organization holding the lease?" : "Would you be open to an organization holding the lease?";
  const ins = (instruction ?? "").toLowerCase();
  const short = /short/.test(ins);
  const warm = /friend|warm/.test(ins);
  const extra = mentionOf(instruction);
  const add = extra ? ` We'd also like you to know: ${extra}.` : "";
  const thanks = warm ? " Thanks so much for reading this." : "";

  if (isFollowUp(channel)) {
    const via = f.followUp?.via ?? "text";
    const amount = dollars(f.followUp?.amount ?? NEGOTIATE_DEFAULT);
    const last = f.followUp?.nudge === 2;
    const who = agent ? "the owner" : "you";
    const core: Record<FollowUpChannel, { short: string; long: string; subject: string }> = {
      nudge: {
        short: `${greet}${me} with ${org} again, about the ${beds}house on ${st}. ${ask}${last ? " I won't keep messaging. Thanks either way." : ""}`,
        long: `${greet}${me} with ${org} again, a local housing company. Just checking in about the ${beds}house on ${st}. ${ask}${last ? " This is my last note, so I won't keep messaging. Thanks for your time either way." : " Happy to answer any questions."}`,
        subject: `Following up: the house on ${st}`,
      },
      standby: {
        short: `${greet}thanks for letting me know, from ${me} at ${org}. Do ${who === "you" ? "you" : "they"} have another house coming free in the next 3 months? No worries if not.`,
        long: `${greet}thanks for letting me know about the house on ${st}. This is ${me} with ${org}. Do ${who === "you" ? "you" : "they"} have another house or rental coming free in the next 3 months? We'd be glad to talk about that one. No worries if not.`,
        subject: `Thanks, and one question`,
      },
      negotiate: {
        short: `${greet}thanks for being open to it. ${me} with ${org} here. Before anyone moves in, we clean and paint. Would you take about ${amount} off the first month for that? Fine to say no.`,
        long: `${greet}thanks for being open to leasing the house on ${st} to ${org}. One question before we go further: we clean and paint every house before anyone moves in. Would you consider about ${amount} off the first month's rent to help cover that? If not, that's fine, and we'd still like to keep talking.`,
        subject: `A question about the first month`,
      },
    };
    const c = core[channel];
    if (via === "email") {
      const rest = (short ? c.short : c.long).replace(/^Hi[^,]*, /, "");
      const body = `${greet}\n\n${rest.charAt(0).toUpperCase()}${rest.slice(1)}${add}${thanks}\n\n${me}\n${org}`;
      return { channel, subject: c.subject, body, sample: true };
    }
    const body = `${via === "text" || short ? c.short : c.long}${add}${thanks}`;
    return { channel, body: via === "text" ? body.slice(0, TEXT_DRAFT_MAX) : body, sample: true };
  }

  if (channel === "text") {
    const body = short
      ? `${greet}this is ${me} with ${org}, a local housing company. Is your ${beds}house on ${st} open to a company lease?${add}`
      : `${greet}this is ${me} with ${org}, a local housing company. Your ${beds}house on ${st} looks right for our needs. ${ask}${add}${thanks}`;
    return { channel, body: body.slice(0, TEXT_DRAFT_MAX), sample: true };
  }
  if (channel === "listing-message") {
    const body = `${greet}I'm ${me} with ${org}, a local housing company (an organization, not one renter). Your ${beds}house on ${st} looks right for our needs: we lease whole homes long term and look after them. ${ask}${short ? "" : " I'd be glad to answer any questions or set a time to see it."}${add}${thanks}`;
    return { channel, body, sample: true };
  }
  if (channel === "email") {
    const body = short
      ? `${greet}\n\nI'm ${me} with ${org}, a local housing company. Your ${beds}house on ${st} looks right for our needs. ${ask}${add}\n\n${me}\n${org}`
      : `${greet}\n\nI'm ${me} with ${org}. We're a local housing company, so the lease would be with our organization rather than one person. Your ${beds}house on ${st} looks right for our needs.\n\n${ask} If so, I'd be glad to talk through how it would work and set a time to see the house.${add}${thanks}\n\n${me}\n${org}`;
    return { channel, subject: `Your house on ${st}`, body, sample: true };
  }
  const script: CallScript = {
    opener: `Hi${hi ? ` ${hi}` : ""}, this is ${me} with ${org}, a local housing company. I'm calling about the ${beds}house on ${st}, which looks right for our needs.`,
    points: [
      "We're an organization, so the lease would be with our company, not one person.",
      "We're looking for a long-term lease on the whole house.",
      "We look after the house and keep you up to date.",
      ...(extra ? [`Mention: ${extra}.`] : []),
      ask,
    ],
    objections: [
      { question: "Who would live there?", answer: "Working adults who rent rooms through us, with house rules and someone from our team looking after the house." },
      { question: "Why should I lease to a company?", answer: "One lease and one contact for the whole house. I can walk you through how it works." },
      { question: "I already have other people interested.", answer: "That's fine. If it doesn't work out, could I check back with you?" },
      { question: "What about repairs and damage?", answer: "We can put who handles what in the lease. What would you want in it?" },
      { question: "I'm not interested.", answer: "Thanks for your time. Do you have any other property that might come free later?" },
    ],
    close: "Could we set a time for me to see the house this week?",
  };
  return { channel, body: scriptText(script), script, sample: true };
}

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

function addDays(day: string, n: number) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** A rough summary written without AI: the notes as typed, an answer and a date from simple words. */
export function sampleSummary(notes: string, today: string): CallSummary {
  const t = notes.trim().replace(/\s+/g, " ");
  const low = t.toLowerCase();
  const answer: CallAnswer = /not interested|\bno\b|don'?t (want|lease)|won'?t/.test(low) ? "no"
    : /call (me )?back|callback|later|busy|voicemail|no answer/.test(low) ? "call_back"
    : /\byes\b|interested|open to|sounds good|let'?s (talk|meet)|come see/.test(low) ? "yes"
    : "maybe";
  let nextDate: string | undefined;
  if (/tomorrow/.test(low)) nextDate = addDays(today, 1);
  else if (/next week/.test(low)) nextDate = addDays(today, 7);
  else {
    const i = WEEKDAYS.findIndex((w) => low.includes(w));
    if (i >= 0) {
      const now = new Date(`${today}T12:00:00Z`).getUTCDay();
      nextDate = addDays(today, ((i - now + 7) % 7) || 7);
    }
  }
  const anotherHouse = /another (house|property|place|unit)|other (house|property|place|unit)|second (house|property)|more (houses|properties)/.test(low);
  const nextStep = answer === "no" ? (anotherHouse ? "Check back about their other house" : "") : answer === "call_back" ? "Call back" : answer === "yes" ? "Set a time to see the house" : "Follow up";
  return {
    summary: t ? (t.length > 400 ? `${t.slice(0, 400)}…` : t) : "No notes.",
    answer,
    nextStep,
    ...(nextDate ? { nextDate } : {}),
    anotherHouse,
    ...(anotherHouse ? { anotherHouseNote: "They mentioned another house." } : {}),
    sample: true,
  };
}
