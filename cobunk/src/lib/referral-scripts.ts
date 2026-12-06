// Referral partner playbook: the phone, email and text words, in one typed source.

import type { AgencyKind } from "./types";
// The partner screens, the call queue and the Message center all read from here, so the
// script a caseworker sees is the same script the team logs against the agency record.

export type ReferralChannel = "phone" | "email" | "text";
export type ReferralCategory = "first-contact" | "follow-up" | "opening" | "offer" | "placement" | "relationship";

export type ReferralStep = { label: string; say: string };
export type ReferralQA = { q: string; a: string };

export type ReferralScript = {
  id: string;
  channel: ReferralChannel;
  category: ReferralCategory;
  title: string;
  /** When to use it, in one line. */
  when: string;
  /** What a good outcome sounds like. */
  goal: string;
  /** Phone scripts: the words, in order. */
  steps?: ReferralStep[];
  /** Phone scripts: questions the other person may ask. */
  qa?: ReferralQA[];
  /** Phone scripts: what to capture before hanging up. */
  checklist?: string[];
  /** The heading over the checklist, when it isn't "Before you hang up". */
  checklistTitle?: string;
  /** Words that go out by hand (a mailed letter) or by fax: CoBunk shows them to copy, never sends them. */
  delivery?: "mail" | "fax";
  /** Email and text scripts. */
  subject?: string;
  body?: string;
  /** Days after the first touch to schedule the next follow-up. */
  followUpDays?: number;
};

/** A plan step can also be a mailed letter, a fax or a visit: things a person does outside CoBunk. */
export type SequenceChannel = ReferralChannel | "mail" | "fax" | "visit";
export const SEQUENCE_CHANNEL_LABEL: Record<SequenceChannel, string> = {
  phone: "Call",
  email: "Email",
  text: "Text",
  mail: "Letter",
  fax: "Fax",
  visit: "Visit",
};

export type ReferralSequence = {
  id: string;
  title: string;
  when: string;
  steps: { day: number; channel: SequenceChannel; title: string; scriptId: string }[];
};

export type ReferralContext = {
  orgName: string;
  ownerName: string;
  city: string;
  phone: string;
  email: string;
  agencyName?: string;
  contactName?: string;
  area?: string;
  property?: string;
  date?: string;
  openBeds?: number;
  openShared?: number;
  openPrivate?: number;
};

const FIRST = (name?: string) => {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "there";
  // "Ms. Alvarez" is a greeting, not "Hi Ms.". Keep the honorific and the surname.
  if (/^(mr|mrs|ms|miss|dr|prof|rev)\.?$/i.test(parts[0])) return parts.slice(0, 2).join(" ");
  return parts[0];
};

const EMPTY_CONTEXT: ReferralContext = { orgName: "", ownerName: "", city: "", phone: "", email: "" };

/** Every bracket placeholder a script may use, and what it becomes when a detail is missing. */
function referralValues(c: ReferralContext): Record<string, string> {
  return {
    "[Your Name]": c.ownerName || c.orgName,
    "[Your name]": c.ownerName || c.orgName,
    "[Organization]": c.orgName,
    "[Program Name]": c.orgName,
    "[Company]": c.orgName,
    "[City]": c.city || "your city",
    "[Area]": c.area || c.city || "your area",
    "[Neighborhood]": c.area || c.city || "your area",
    "[First Name]": FIRST(c.contactName),
    "[First name]": FIRST(c.contactName),
    "[Name]": c.contactName || "there",
    "[Contact Name]": c.contactName || "there",
    "[Agency]": c.agencyName || "your agency",
    "[Agency Name]": c.agencyName || "your agency",
    "[Phone]": c.phone || "",
    "[Your Phone]": c.phone || "",
    "[Email]": c.email || "",
    "[Your Email]": c.email || "",
    "[Property]": c.property || "our home",
    "[property]": c.property || "our home",
    "[PROPERTY]": c.property || "our home",
    "[Home]": c.property || "our home",
    "[House]": c.property || "our home",
    "[Address]": c.property || "our home",
    "[address]": c.property || "our home",
    "[Date]": c.date || "the date we confirm",
    "[date]": "the date we confirm",
    "[Room Type]": "furnished room",
    "[Population]": "adults",
    "[population]": "adults",
    "[City/Area]": c.area || c.city || "your area",
    "[City/Neighborhood]": c.area || c.city || "your area",
    "[Client First Name]": "your client",
    "[coordinator’s name]": c.contactName || "the housing coordinator",
    "[Referring contact]": "A colleague",
    "[1–2]": "one or two",
    "[accurate housing description]": "furnished shared housing",
    "[brief process or link]": "our normal referral and screening process",
    "[brief process/link]": "our normal referral and screening process",
    "[confirmed availability]": "rooms available",
    "[confirmed openings]": "rooms available",
    "[confirmed room type/features]": "furnished rooms",
    "[confirmed status/date]": "updated weekly",
    "[dates/times]": "times that work for your team",
    "[deposit, fees, later months, or other costs]": "the deposit, fees, and later months",
    "[deposit, fees, later weeks]": "the deposit, fees, and later weeks",
    "[exact amount and dates]": "the approved amount for the covered week",
    "[exact amount and period]": "the approved amount for the first month",
    "[features]": "furnished rooms and utilities",
    "[housing description]": "furnished shared housing",
    "[insert organization if applicable]": "other community partners",
    "[month/week]": "month",
    "[partner referral process/link]": "our normal referral process",
    "[price and what it includes]": "our approved rate and what it includes",
    "[price]": "our approved rate",
    "[referral process/link]": "our normal referral and screening process",
    "[room types and features]": "furnished rooms",
    "[room types]": "furnished rooms",
    "[rooms and date]": "rooms available now",
    "[shared/private]": "furnished",
    "[street or neighborhood]": c.area || "the neighborhood",
    "[target date]": "the target date",
    "[time]": "a time that works for you",
    "[verified member waitlist link]": "available from our team",
    "[veterans / reentry clients / shelter referrals]": "veterans, reentry clients, and shelter referrals",
    "[written criteria]": "the approved written criteria",
    "[number]": String(c.openBeds ?? 1),
    "[shared rooms]": String(c.openShared ?? 0),
    "[private rooms]": String(c.openPrivate ?? 0),
    // Slots with no source field of their own: the copy still has to read as a sentence.
    "[type of housing]": "shared, room-based housing",
    "[shared/room-based]": "shared, room-based",
    "[shared/private room description]": "furnished shared rooms",
    "[item]": "our program overview",
    "[person/channel]": "the right contact",
    "[authorized contact]": c.contactName || "the referring contact",
    "[process]": "a completed referral",
    "[process/link]": "our normal referral process",
    "[steps]": "the submitted information",
    "[actual services]": "furnished shared housing",
    "[out-of-scope services]": "clinical or medical services",
    "[amount and billing period]": "our approved monthly rate",
    "[included items]": "utilities, Wi-Fi, and furnished rooms",
    "[confirmed inclusions]": "utilities, Wi-Fi, and furnished rooms",
    "[brief factual criteria]": "available in writing on request",
    "[number/room types]": `${c.openBeds ?? 1} ${(c.openBeds ?? 1) === 1 ? "room" : "rooms"} (shared and private)`,
    "[status]": "current",
    "[state the actual rule]": "shared with every resident before move-in",
    "[location]": c.property || "the address we agreed",
    "[confirmed rooms]": `${c.openBeds ?? 1} ${(c.openBeds ?? 1) === 1 ? "room" : "rooms"} available`,
  };
}

/** The placeholders in `text` with no fill value, which would reach the copy as bare words. */
export function unfilledReferralSlots(text: string): string[] {
  const known = new Set(Object.keys(referralValues(EMPTY_CONTEXT)));
  return [...new Set(text.match(/\[[^\[\]\n]+\]/g) ?? [])].filter((slot) => !known.has(slot));
}

/** Fill the bracket placeholders in a script from the company, agency, contact and open home. */
export function fillReferral(text: string, c: ReferralContext): string {
  const values = referralValues(c);
  let out = text;
  for (const key of Object.keys(values).sort((a, b) => b.length - a.length)) out = out.split(key).join(values[key]);
  // A signature line of "[Phone] | [Email]" should disappear, not leave a bare pipe.
  return out
    .replace(/^[ \t]*\|[ \t]*$/gm, "")
    .replace(/^[ \t]*\|[ \t]*/gm, "")
    .replace(/[ \t]*\|[ \t]*$/gm, "")
    // Nothing bracket-shaped ever reaches a message: unknown slots fall back to their plain words.
    .replace(/\[([^\]]+)\]/g, (_, label: string) => values[`[${label}]`] ?? label)
    .replace(/[ \t]+([.,;:!?])/g, "$1")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trimEnd();
}

export const PHONE_SCRIPTS: ReferralScript[] = [
  {
    id: "key-person",
    channel: "phone",
    category: "first-contact",
    title: "The Key Person Call",
    when: "The first call to an agency. The phone is not for pitching: it is for finding the right person. Stick to this script exactly.",
    goal: "The right person’s name, direct email, direct phone and mailing address. Then get off the phone.",
    followUpDays: 1,
    steps: [
      { label: "Open", say: "“Hi, my name is [Your Name]. I have an Independent Living Program here in [City] and I want to make sure we are a resource for your clients who need housing.”" },
      { label: "Ask", say: "“Who at your agency handles housing placements or works with clients looking for a place to live?”" },
      { label: "If they give you a name", say: "“Perfect — what is the best email to reach them at? And do you have their direct phone number?”" },
      { label: "If they say “we don’t do that”", say: "“No problem — do you know which agency in the area does handle housing placements for adults? Can I get their phone number?”" },
      { label: "If they ask what you want", say: "“I’m not selling anything — I operate a housing program and I just want to make sure the right person at your agency has our information in case they ever have a client who needs a placement.”" },
    ],
    qa: [
      { q: "What do you do?", a: "“We operate an Independent Living Program. We provide furnished shared housing for adults who need a safe, stable place to rebuild their independence. We work with local nonprofits and agencies for referrals, and we master-lease properties from landlords in the area.”" },
      { q: "What are you selling?", a: "“I’m not selling anything — I operate a housing program and I just want to make sure the right person at your agency has our information in case they ever have a client who needs a placement.”" },
    ],
    checklist: [
      "The housing contact’s name and title",
      "Their direct email",
      "Their direct phone",
      "The mailing address (the letter goes out within 24 hours)",
      "The fax number",
      "If they don’t place: the agency that does, and its number",
    ],
  },
  {
    id: "program-description",
    channel: "phone",
    category: "first-contact",
    title: "Your Program Description & Why",
    when: "Every time someone asks what you do. Same description, every time.",
    goal: "A caseworker who remembers who you are and why you do this.",
    steps: [
      { label: "Say this every time someone asks what you do", say: "“We operate an Independent Living Program. We provide furnished shared housing for adults who need a safe, stable place to rebuild their independence. We work with local nonprofits and agencies for referrals, and we master-lease properties from landlords in the area.”" },
      { label: "Open with your why", say: "“Hi, my name is [Your Name]. I operate an Independent Living Program here in [City].”" },
      { label: "Your why", say: "Say your own why in one or two sentences: who you are and why you started this program." },
      { label: "Then", say: "“I wanted to come introduce myself because I know you work with people who need exactly what we offer.”" },
    ],
  },
  {
    id: "in-person",
    channel: "phone",
    category: "first-contact",
    title: "In-Person Visit",
    when: "After the letter and email have gone out, or walk in cold. Especially good for smaller agencies.",
    goal: "A face they remember, the housing coordinator’s name, and something left behind.",
    followUpDays: 7,
    steps: [
      { label: "Walking in", say: "“Hi, my name is [Your Name] with [Program Name]. We operate an Independent Living Program for adults in [City]. We work with case managers to provide fast, stable housing placements — furnished rooms, utilities included, 24 to 48 hours to move in after approval. Is there someone here who handles housing placements for your clients? I would love to introduce myself and get on your referral list.”" },
      { label: "If they can’t meet with you today", say: "“No problem at all — could I leave this with you?” Hand over a flyer and your card. “My name and contact info are on the card. What is the best way to follow up with [coordinator’s name]?”" },
    ],
    checklistTitle: "Before you leave",
    checklist: [
      "Bring at least five flyers and your business cards",
      "Leave a flyer and a card with every person you speak to: front desk, receptionist, coordinator",
      "Write down every name you heard and add them the same day",
      "Set a follow-up for 7 to 10 days",
      "Send the “great to stop by” email the same day",
      "Come back at least once every 60 days",
    ],
  },
  {
    id: "language",
    channel: "phone",
    category: "relationship",
    title: "Never Say / Always Say",
    when: "Before any call, visit or email to an agency. Caseworkers hear how you talk and decide whether your program is safe for their clients.",
    goal: "Warm, clear and direct. Never a salesperson.",
    steps: [
      { label: "Never “My clients”", say: "Always say “The adults we serve” or “our residents”" },
      { label: "Never “Homeless people” or “the homeless”", say: "Always say “Adults transitioning into stable housing”" },
      { label: "Never “Group home”", say: "Always say “Independent Living Program” or “structured shared housing”" },
      { label: "Never “Beds available” as the opener", say: "Always say “We have availability this week and can move someone in within 24-48 hours”" },
      { label: "Never “We take anyone”", say: "Always say “We serve adults who are ready for independent living”" },
      { label: "Never “Cheap housing”", say: "Always say “Affordable structured housing with utilities included”" },
      { label: "Never “They just need a place to sleep”", say: "Always say “We provide a structured, supportive environment for adults rebuilding stability”" },
      { label: "Never “We’re just getting started”", say: "Always say “We’re growing our program in this area”" },
    ],
    checklistTitle: "Words that build trust",
    checklist: [
      "Structured: rules, accountability, safety",
      "Furnished: move-in ready, no barriers",
      "24-48 hours: speed, a real problem solved",
      "Agency-referred: you work within their system",
      "House rules: program standards",
      "Documentation: professional and protected",
    ],
  },
  {
    id: "gatekeeper",
    channel: "phone",
    category: "first-contact",
    title: "Gatekeeper & Transfer",
    when: "The main line answers and you need to reach the housing decision-maker.",
    goal: "A warm transfer, or the name and direct contact for the right person.",
    followUpDays: 2,
    steps: [
      { label: "Ask for the role", say: "“Hi, I’m calling to reach the social worker or caseworker who handles housing referrals for adults. Could you connect me with that person?”" },
      { label: "Before transfer", say: "“Thank you. Before you transfer me, may I have their name and title in case we get disconnected?”" },
      { label: "If they cannot transfer", say: "“I understand. Who is the right person to receive our program information, and what is the best email or direct number for them?”" },
    ],
    checklist: ["Name and title", "Direct extension or phone", "Best email", "Whether a referral form is required"],
  },
  {
    id: "va-caseworker",
    channel: "phone",
    category: "first-contact",
    title: "VA / Government Caseworker",
    when: "You reach a VA or government caseworker who handles housing referrals.",
    goal: "Learn the local referral path and leave with a specific next step.",
    followUpDays: 3,
    steps: [
      { label: "Open", say: "“Hi, [Name]. My name is [Your Name] with [Organization]. I have [shared/room-based] housing in [Area] for [population]. I’m calling to learn how your team handles housing referrals and what you need from a housing resource.”" },
      { label: "Ask the path", say: "“When someone needs a placement, who makes the referral, how is it submitted, and is there a coordinated-entry step?”" },
      { label: "Ask fit", say: "“Which people may be referred to this housing type, and what written criteria should we review?”" },
      { label: "Close", say: "“Thank you. I will send [item] to [person/channel] by [date]. Is that right? May I follow up on [date]?”" },
    ],
    qa: [
      { q: "Does the VA pay for the room?", a: "That depends on the specific program and the resident’s eligibility. We do not determine benefits. Which program would be responsible, and where can we review the written provider requirements?" },
      { q: "Are you a clinical provider?", a: "No. We provide housing and housing support. If a resident needs clinical care, we coordinate with the appropriate licensed provider, with the person’s permission." },
      { q: "How fast can someone move in?", a: "Once the referral, documents and screening are complete, we confirm the room and a move-in date. I do not promise a date before those steps are done." },
    ],
    checklist: ["Referral route and form", "Eligibility criteria", "Provider enrollment or inspection steps", "Who updates availability", "Payment contact, if any", "Follow-up date"],
  },
  {
    id: "hospital",
    channel: "phone",
    category: "first-contact",
    title: "Hospital / Clinic Discharge Planner",
    when: "A hospital or clinic is preparing someone for discharge and needs a housing option.",
    goal: "A conversation about fit and a clear referral path, without promising a bed.",
    followUpDays: 1,
    steps: [
      { label: "Reach the planner", say: "“Hi, may I speak with the discharge planner or housing navigator? If they are not available, could you tell me who handles housing referrals for adults preparing to leave?”" },
      { label: "Open", say: "“Hi, [Name]. I’m [Your Name] with [Organization]. I have [type of housing] in [Area] for [population]. I wanted to introduce our housing option and understand your discharge referral process.”" },
      { label: "Ask what they need", say: "“What would you need to know first to decide whether this option may work for someone you serve?”" },
      { label: "Close", say: "“I can send the current overview and room availability today. Who should receive it, and when may I follow up?”" },
    ],
    checklist: ["Discharge planner’s direct contact", "Any clinical or support needs they can share with consent", "Target discharge date", "Referral documents", "Follow-up time"],
  },
  {
    id: "public-agency",
    channel: "phone",
    category: "first-contact",
    title: "Public Agency, Reentry & Shelter",
    when: "Calling a public defender, reentry program, shelter or community organization.",
    goal: "Find the person who controls referrals and learn whether an outside provider can be used.",
    followUpDays: 3,
    steps: [
      { label: "Open", say: "“Hi, my name is [Your Name]. I’m with [Organization], and we provide [type of housing] in [Area] for [population]. I have housing. Who is the right person to speak with about referrals?”" },
      { label: "If gatekept", say: "“I understand. Who is the right person to receive our program information or explain the housing referral process? May I have their name, title, and the best way to reach them?”" },
      { label: "Ask the path", say: "“Does your office refer people to outside housing providers? If so, who manages that process and what do they need from us?”" },
    ],
    checklist: ["Housing contact", "Outside-provider process", "Referral form or listing", "Population served", "Follow-up date"],
  },
  {
    id: "questions",
    channel: "phone",
    category: "first-contact",
    title: "What to Ask Before You Hang Up",
    when: "Any first call with a caseworker or agency.",
    goal: "Replace assumptions with the agency’s actual written process.",
    steps: [
      { label: "Referral path", say: "“Who can make a referral, how is it submitted, and is there a coordinated-entry step?”" },
      { label: "Fit", say: "“Which people may be referred, and what written criteria should we review?”" },
      { label: "Provider setup", say: "“Is provider enrollment, listing, screening, inspection or an agreement required? Who verifies each requirement?”" },
      { label: "Consent", say: "“What information or release do you need before information is shared?”" },
      { label: "Availability", say: "“Who should receive openings, and how often should we update them?”" },
      { label: "Next step", say: "“What should I send, to whom, by when, and when may I follow up?”" },
    ],
    checklist: ["Referral path", "Written criteria", "Provider requirements", "Consent/release", "Availability owner", "Payment contact", "Next action and date"],
  },
  {
    id: "follow-up-call",
    channel: "phone",
    category: "follow-up",
    title: "Follow-Up Call",
    when: "7 to 10 business days after the letter. Then every 2 to 3 weeks if there is no response.",
    goal: "Confirm they received it and ask to set a meeting. Not a pitch call.",
    followUpDays: 14,
    steps: [
      { label: "After the letter and email", say: "“Hi, this is [Your Name]. I sent [Contact Name] a letter and email last week about our Independent Living Program. I just wanted to make sure it arrived and see if there are any questions I can answer.”" },
      { label: "If they ask a question", say: "“That is a great question. Would it be easier to meet for a few minutes so I can show you what we offer? I am flexible — what works for you this week?”" },
    ],
    checklist: ["Did the letter and email arrive?", "A meeting time this week", "If no answer: call again in 2 to 3 weeks"],
  },
  {
    id: "difficult-placement",
    channel: "phone",
    category: "relationship",
    title: "Difficult Placement Call",
    when: "A resident is struggling and the caseworker needs to hear it from you first.",
    goal: "Transparency, a shared plan, and a relationship protected through a hard week.",
    followUpDays: 2,
    steps: [
      { label: "Call first", say: "“Hi [Name], this is [Your Name]. I wanted to reach out because [Client First Name] has been having some challenges and I want to keep you in the loop.”" },
      { label: "Describe the situation", say: "Describe the situation briefly and factually." },
      { label: "Ask how to proceed", say: "“I want to handle this the right way and make sure [Client First Name] gets the support they need. Do you have any recommendations on how we should proceed?”" },
    ],
    checklist: ["What happened, in facts", "What you already did", "What the resident agreed to", "What the caseworker will do", "Next check-in"],
  },
  {
    id: "objections",
    channel: "phone",
    category: "relationship",
    title: "Agency Objections",
    when: "A caseworker pushes back. They are protecting their clients, so every concern is about whether their clients will be safe and well-served.",
    goal: "Empathize. Agree. Reframe. Solve. Then move toward the next step.",
    steps: [
      { label: "Empathize", say: "Show them you understand why they are hesitant." },
      { label: "Agree", say: "Validate their concern without arguing." },
      { label: "Reframe", say: "Open the door to a different way of seeing it." },
      { label: "Solve", say: "Give them the answer and move toward the next step." },
    ],
    qa: [
      {
        q: "“We do not do housing placements.”",
        a: "Empathize: “That makes complete sense — not every agency handles direct housing.”\nAgree: “You know your clients and your services better than anyone.”\nReframe: “I am not asking you to change what you do. I just want to make sure you have our information for the moments when housing comes up for a client — whether that is a referral, a resource you mention, or a conversation with another agency.”\nSolve: “Could I leave you our program overview so you have it on file? If a client ever needs a placement, you can pass along our contact info.”",
      },
      {
        q: "“We already have housing partners.”",
        a: "Empathize: “That is great — it means your clients already have some options.”\nAgree: “Having strong housing partners is exactly what good case management looks like.”\nReframe: “We are not trying to replace anyone. We just want to be an option when your regular partners are full, or when a client has a need that is not quite the right fit for your current resources.”\nSolve: “Could I send you our program overview so you have us on file as a backup? We can move clients in within 24 to 48 hours, which is helpful when timing is tight.”",
      },
      {
        q: "“What is your license or certification?”",
        a: "Empathize: “That is a fair question and I am glad you asked it.”\nAgree: “Licensing requirements vary a lot depending on the type of housing program and the state.”\nReframe: “We operate as an Independent Living Program — structured shared housing for adults who are capable of managing their own daily lives. We are not a licensed care facility and we do not provide clinical services, which is exactly why we can move quickly and keep costs low.”\nSolve: “Most of our referral relationships come from case managers who have toured our homes and seen how we operate. Would you like to schedule a quick tour so you can see the program firsthand?”",
      },
      {
        q: "“We will keep you in mind.”",
        a: "Empathize: “I appreciate that — and I believe you mean it.”\nAgree: “The challenge is that case managers work with dozens of resources and it is easy for new contacts to get lost in the shuffle.”\nReframe: “The best way I have found to stay on your radar is to send a short weekly email on Monday mornings with our current bed availability — so when you have a client who needs housing, you already know what we have open.”\nSolve: “Would it be helpful if I added you to that list? It is just one short email a week — no sales pitch, just availability. You can unsubscribe anytime.”",
      },
      {
        q: "“I am not sure your program is the right fit for my clients.”",
        a: "Empathize: “That is completely fair — you know your clients better than anyone.”\nAgree: “Not every program is the right fit for every client, and that is okay.”\nReframe: “Our program is designed for adults who are ready for independent living — meaning they can manage their own daily activities, follow house rules, and maintain shared living with others. If that describes some of the adults you work with, we may be a good option for those individuals specifically.”\nSolve: “Would it help if I walked you through our intake process and house rules so you can see exactly what we expect from residents? That way you will know quickly whether we are a match for your clients.”",
      },
      // More objections, below the five most common ones.
      { q: "Your rooms are too expensive.", a: "I understand. The price includes [confirmed inclusions]. I can also tell you whether any current program or voucher may apply, but I will not promise funding I have not confirmed." },
      { q: "We need something today.", a: "I can check current availability and tell you honestly whether a room is ready. I will not hold a room before the referral and screening steps are complete." },
      { q: "We do not refer to shared housing.", a: "That’s your call. If your written policy allows an exception for a specific client, I can send the house rules and room details for review. If not, I understand." },
      { q: "Your house is too far.", a: "Transportation can be a real barrier. May I send the exact address so you can check the route before you rule it out?" },
      { q: "We have never heard of you.", a: "That’s reasonable. I can send our program overview, the house address and a copy of the house rules. You are also welcome to tour before you refer anyone." },
      { q: "We need a licensed facility.", a: "We are not a licensed clinical facility. If the person needs that level of care, this home is not the right fit. I would rather tell you that now." },
    ],
    checklist: ["The actual objection", "The written fact that answers it", "What you cannot promise", "Next step"],
  },
  {
    id: "va-qa",
    channel: "phone",
    category: "relationship",
    title: "Veteran Housing Q&A",
    when: "A VA contact, shelter or community partner asks how the home works.",
    goal: "Accurate answers that do not overstate eligibility, services or funding.",
    steps: [
      { label: "Answer the question", say: "Use the verified answer below. If the answer depends on the person or program, say so." },
      { label: "Offer the written detail", say: "“I can send the written program overview and the exact room details so your team can review them.”" },
      { label: "Agree the next step", say: "“What would you need to see before you would feel comfortable referring someone?”" },
    ],
    qa: [
      { q: "What type of housing is it?", a: "We provide [shared/private room description] in [City/Area] for [population], subject to the written fit criteria." },
      { q: "Who is eligible?", a: "Our current criteria are [brief factual criteria]. We review each inquiry against those criteria and the rooms available." },
      { q: "How does intake work?", a: "The referral is submitted through [process/link]. We review [steps] and communicate the decision to [authorized contact]." },
      { q: "What does it cost?", a: "The room cost is [amount and billing period], including [included items]. Any third-party assistance must be confirmed by the payer." },
      { q: "What services do you provide?", a: "We provide [actual services]. We do not provide [out-of-scope services]. Residents may continue with their own healthcare and community supports." },
      { q: "How many people can you serve?", a: "Current capacity is [number/room types], and availability as of [date] is [status]." },
      { q: "Do you require sobriety?", a: "Our written house rules are [state the actual rule]. We apply the same rules to everyone and do not make medical claims." },
      { q: "Can a veteran keep their VA benefits?", a: "Yes. The veteran’s benefits remain theirs. We do not take control of a benefit. Any housing payment is handled through the resident or the program that authorizes it." },
    ],
    checklist: ["Verified capacity", "Verified price", "Written criteria", "Actual services", "Referral process"],
  },
  {
    id: "meeting-confirm",
    channel: "phone",
    category: "relationship",
    title: "Meeting Confirmation",
    when: "A caseworker has agreed to a meeting or tour.",
    goal: "Confirm the time, who will be there, and what decision the meeting should produce.",
    followUpDays: 1,
    steps: [
      { label: "Confirm", say: "“Hi [Name], this is [Your Name]. I’m confirming our meeting on [date] at [time] at [location].”" },
      { label: "Ask who", say: "“Who else will be there, and is there anything they want me to bring?”" },
      { label: "Set the outcome", say: "“By the end, I’d like to know whether this home can be a referral option and what a first referral would require. Does that work?”" },
    ],
    checklist: ["Date and time", "Address and parking", "Attendees", "Documents to bring", "Decision to reach"],
  },
  {
    id: "weekly-check-in",
    channel: "phone",
    category: "relationship",
    title: "Weekly Partner Check-In",
    when: "Every week or two with an active partner.",
    goal: "Stay useful, hear about current needs, and ask for the next referral.",
    followUpDays: 7,
    steps: [
      { label: "Open", say: "“Hi [Name], it’s [Your Name]. I’m checking in with our current availability and seeing whether anything changed on your side.”" },
      { label: "Give the update", say: "“This week we have [confirmed rooms] at [property]. Move-in can happen after [process].”" },
      { label: "Ask", say: "“Is there anyone you are trying to place right now? I’d be glad to look at fit with you.”" },
      { label: "Close", say: "“I’ll send the weekly bed email on Monday. If something opens sooner, I’ll call you first.”" },
    ],
    checklist: ["Current availability", "Their open cases", "Any barrier", "Next weekly update"],
  },
];

export const EMAIL_SCRIPTS: ReferralScript[] = [
  {
    id: "intro",
    channel: "email",
    category: "first-contact",
    title: "Initial Outreach to a Caseworker",
    when: "When introducing yourself for the first time.",
    goal: "A reply, a call, or a referral to the right colleague.",
    subject: "Housing Availability for Your Clients — [City]",
    followUpDays: 4,
    body: `Hi [First Name],

My name is [Your Name], and I run shared co-living homes in [City] designed for independent adults who need low-barrier, move-in-ready housing.

We currently have rooms available and wanted to connect with you in case you are looking for placements. Here is what we offer:

• Fully furnished rooms
• Utilities and Wi-Fi included
• Located in [City/Neighborhood]

We have helped place [veterans / reentry clients / shelter referrals] from [insert organization if applicable], and we would love to be a resource for you and your clients.

Let me know if you would like more information or a quick call to see if we are a fit.

Warmly,
[Your Name]
[Phone] | [Email]`,
  },
  {
    id: "letter",
    channel: "email",
    delivery: "mail",
    category: "first-contact",
    title: "Handwritten Introduction Letter",
    when: "Within 24 hours of the Key Person call, while you are still top of mind. Enclose your program overview.",
    goal: "A letter that gets opened and remembered: it says a real person took real time.",
    followUpDays: 7,
    body: `Dear [First Name],

My name is [Your Name] and I operate [Program Name], an Independent Living Program here in [City].

We provide safe, furnished shared housing for adults who need stable placement. We work with case managers and social workers across the area and would love to be a resource for your clients when they need housing fast.

I have enclosed our program overview. I will follow up by email and phone this week.

Thank you for the important work you do.

Warm regards,
[Your Name]
[Program Name]
[Phone] | [Email]`,
    checklistTitle: "Addressing and sending it",
    checklist: [
      "Address it to a specific person, first and last name, handwritten. Never “To Whom It May Concern”",
      "Include a return address with your personal name, not the company name, so it doesn’t look like junk mail",
      "Use a real stamp, not a metered one",
      "Two to three weeks later, send a postcard: program name, what you offer, move-in timeline, contact info",
      "Postcard: five bullet points at most, and your photo if you can",
      "Print it double-sided: program info on one side, a handwritten note on the other",
    ],
  },
  {
    id: "fax",
    channel: "email",
    delivery: "fax",
    category: "first-contact",
    title: "One-Page Program Overview (Fax)",
    when: "The same week as the letter. Many government-funded agencies, hospitals and older nonprofits check their fax more reliably than email.",
    goal: "Your program on file with the agencies that still use fax, especially hospital discharge planning.",
    followUpDays: 7,
    body: `To: [Contact Name], [Agency Name]
From: [Your Name], [Program Name]

We operate an Independent Living Program. We provide furnished shared housing for adults who need a safe, stable place to rebuild their independence. We work with local nonprofits and agencies for referrals, and we master-lease properties from landlords in the area.

• Furnished rooms, utilities included
• Move-in timeline: 24 to 48 hours after approval
• We accept clients on SSI, SSDI, and fixed income

To refer a client, call or text us. We respond same day.
[Phone] | [Email]`,
  },
  {
    id: "visit-thanks",
    channel: "email",
    category: "follow-up",
    title: "Same-Day Email After a Visit",
    when: "The same day you stop by an agency.",
    goal: "Your program info on file with everyone you met.",
    subject: "Great to Stop By Today — [Program Name]",
    followUpDays: 7,
    body: `Hi [First Name],

It was great to stop by today. I wanted to make sure you had our program info on file.

We operate an Independent Living Program. We provide furnished shared housing for adults who need a safe, stable place to rebuild their independence. We work with local nonprofits and agencies for referrals, and we master-lease properties from landlords in the area.

To refer a client: call or text [Your Phone], or reply to this email. We respond same day.

Thank you for the important work you do.

[Your Name]
[Program Name]
[Phone] | [Email]`,
  },
  {
    id: "follow-up",
    channel: "email",
    category: "follow-up",
    title: "Follow-Up After No Response",
    when: "3–5 days after the first email.",
    goal: "A reply without making the caseworker feel guilty.",
    subject: "Just Following Up — Room Availability for Referrals",
    followUpDays: 4,
    body: `Hi [First Name],

Just wanted to circle back in case you missed my last message.

We still have rooms available for independent adults in [City], and I would love to support you and your team if placements are needed. We are especially open to clients who do not have a deposit or who need a quick move-in solution.

Let me know if now is a good time to connect — or if there is someone else I should reach out to.

Thanks again for the work you do.

Best,
[Your Name]
[Phone] | [Email]`,
  },
  {
    id: "new-program",
    channel: "email",
    category: "first-contact",
    title: "Reaching a New Program, Hospital, or Community Organization",
    when: "When you find a potential new referral source.",
    goal: "Open the door and ask who handles housing placements.",
    subject: "Resource for Independent Adults in Need of Housing",
    followUpDays: 4,
    body: `Hi [First Name],

My name is [Your Name], and I run a network of co-living homes in [City] that serve independent adults who need clean, safe, affordable rooms — fast.

We do not require deposits, leases, or perfect credit. We ask residents to live respectfully in a shared space and follow the written house rules.

We currently have openings and wanted to connect in case your organization places clients in need of housing options like ours.

Let me know if you would like to talk, get information, or visit a home. I am happy to make this simple for your team.

Thank you for the work you do — we would love to support it.

Best,
[Your Name]
[Phone] | [Email]`,
  },
  {
    id: "home-intro",
    channel: "email",
    category: "first-contact",
    title: "Independent Living Home Introduction",
    when: "When a caseworker wants the full program overview.",
    goal: "Give enough detail to make a referral decision without a meeting.",
    subject: "Independent Living Home — [Area]",
    followUpDays: 4,
    body: `Hi [First Name],

Thank you for your interest in our Independent Living Program.

We operate a clean, furnished home in [Area] for independent adults who need stable housing. The home includes:

• Private and shared room options
• Utilities and Wi-Fi included
• Shared kitchen, living space and laundry
• Written house rules and a house manager
• A referral and screening process that is the same for everyone

Current availability: [rooms and date]
Room pricing: our approved rate and what it includes
Referral process: [brief process or link]

If someone you serve may be a fit, I would be glad to review the details with you and schedule a tour.

Best,
[Your Name]
[Organization]
[Phone] | [Email]`,
  },
  {
    id: "thanks",
    channel: "email",
    category: "placement",
    title: "Post-Placement Thank-You",
    when: "After a referral successfully moves in.",
    goal: "Close the loop and make the next referral easy.",
    subject: "Thanks for the Referral!",
    followUpDays: 30,
    body: `Hi [First Name],

Just wanted to say thank you for trusting us with your referral.

[Client First Name] moved into our [street or neighborhood] location and everything went smoothly. We are here to support them — and you — if anything comes up.

If you have others in need of clean, calm, affordable housing, we still have [confirmed openings] and would love to help again.

I appreciate what you do every day.

All the best,
[Your Name]
[Organization]
[Phone] | [Email]`,
  },
  {
    id: "discount",
    channel: "email",
    category: "offer",
    title: "Caseworker Discounted Room Offer",
    when: "When you have a specific room and approved terms.",
    goal: "A clear, time-limited offer that a caseworker can act on.",
    subject: "Room Available — [Area]",
    followUpDays: 2,
    body: `Hi [First Name],

We have a room available at [property] in [Area], and I wanted to offer it to your team first.

The room is furnished, with utilities and Wi-Fi included. The rate and what it includes are in the offer terms. This offer is limited to the available rooms and is available until [date], subject to the same referral and screening process as every applicant.

If you have someone who may be a fit, reply with their first name and the best time to talk. I will confirm availability and the next step.

Best,
[Your Name]
[Organization]
[Phone] | [Email]`,
  },
  {
    id: "sponsored",
    channel: "email",
    category: "offer",
    title: "Caseworker Sponsored Room Offer",
    when: "When a first month is covered under approved written terms.",
    goal: "Explain the sponsorship precisely, without implying a guaranteed placement.",
    subject: "First Month Covered — Room Available in [Area]",
    followUpDays: 2,
    body: `Hi [First Name],

We have a room available at [property] in [Area], and a sponsor has approved covering the first month for eligible referrals.

What the sponsorship covers: [exact amount and period]
What it does not cover: [deposit, fees, later months, or other costs]
Eligibility: [written criteria]
Deadline: [date]

The resident still completes the same referral and screening process as everyone else. I cannot hold the room until that process is complete.

If you have someone who may be eligible, reply with their first name and the best time to talk.

Best,
[Your Name]
[Organization]
[Phone] | [Email]`,
  },
  {
    id: "pre-opening",
    channel: "email",
    category: "opening",
    title: "Pre-Opening Announcement",
    when: "When a home is found and the landlord agrees. This is an early notice, not a confirmed opening.",
    goal: "Put the opening on a caseworker’s radar before rooms are ready.",
    subject: "Upcoming Opening for Placements — [Property]",
    followUpDays: 7,
    body: `Hi [First Name],

I wanted to give you an early heads-up: we are preparing a new home at [property] in [Area] for [population].

We expect it to be ready for tours and referrals around [target date]. The home will have [room types and features], with utilities and Wi-Fi included.

This is not a confirmed opening date yet. I will send another note as soon as the lease, readiness and tour schedule are confirmed.

If you would like to see it before then, let me know and I will add you to the tour list.

Best,
[Your Name]
[Organization]
[Phone] | [Email]`,
  },
  {
    id: "new-property",
    channel: "email",
    category: "opening",
    title: "New Property Availability",
    when: "The day you sign for the house and the opening date is real.",
    goal: "Give caseworkers a concrete date they can plan around.",
    subject: "Upcoming Opening at [Property]",
    followUpDays: 7,
    body: `Hi [First Name],

Great news — we have secured a new property at [property] in [Area].

The home will be ready for move-ins soon. It offers [room types] for [population], with [features]. Utilities and Wi-Fi are included.

Referrals are open now. The process is [brief process/link]. If you have someone who may be a fit, please send their first name and the best way to reach you, and I will confirm the next step.

Tours are available — reply with a time that works for you. I would be glad to show you the home.

Best,
[Your Name]
[Organization]
[Phone] | [Email]`,
  },
  {
    id: "holiday",
    channel: "email",
    category: "opening",
    title: "Holiday Housing Availability",
    when: "The weeks around a holiday, when placements are urgent.",
    goal: "A real room and a real date, with no holiday hype.",
    subject: "Holiday Availability — Rooms in [Area]",
    followUpDays: 2,
    body: `Hi [First Name],

I know placements can be harder around the holidays. We have rooms available at [property] in [Area], ready for move-in now.

The rooms are furnished, utilities and Wi-Fi are included, and the same referral and screening process applies. If someone needs a placement before the holiday, please send their first name and the best time to talk today.

I will confirm availability honestly. I will not hold a room before the referral and screening steps are complete.

Best,
[Your Name]
[Organization]
[Phone] | [Email]`,
  },
  {
    id: "holiday-offer",
    channel: "email",
    category: "offer",
    title: "Holiday First-Week Offer",
    when: "When a first week is covered under approved terms.",
    goal: "A specific holiday offer with an exact limit and deadline.",
    subject: "First Week Covered — Holiday Rooms in [Area]",
    followUpDays: 2,
    body: `Hi [First Name],

We have rooms at [property] in [Area] and a sponsor has approved covering the first week for eligible referrals.

What is covered: [exact amount and dates]
What is not covered: [deposit, fees, later weeks]
Eligibility: [written criteria]
Deadline: [date]

The resident completes the same referral and screening process as everyone else. The room is not held until that process is complete.

If you have someone who may be eligible, reply today with their first name and the best time to talk.

Best,
[Your Name]
[Organization]
[Phone] | [Email]`,
  },
  {
    id: "year-end",
    channel: "email",
    category: "opening",
    title: "Year-End Housing Placement",
    when: "The last weeks of the year, when a caseworker is trying to place someone.",
    goal: "A clear availability update before the calendar turns.",
    subject: "Year-End Availability — [Area]",
    followUpDays: 2,
    body: `Hi [First Name],

I wanted to send a final availability update before the end of the year.

We have rooms at [property] in [Area], ready for move-in now. The rooms are furnished, utilities and Wi-Fi are included, and the same referral and screening process applies.

If you are trying to place someone before the end of the year, please send their first name and the best time to talk. I will confirm what is actually available and what the next step is.

If the timing does not work, I will keep you on the weekly availability list for January.

Best,
[Your Name]
[Organization]
[Phone] | [Email]`,
  },
  {
    id: "grand-opening",
    channel: "email",
    category: "opening",
    title: "Grand Opening Invitation",
    when: "1–2 weeks before an open house or grand opening.",
    goal: "Get caseworkers into the home so they can refer with confidence.",
    subject: "You’re Invited: Grand Opening at [Property]",
    followUpDays: 3,
    body: `Hi [First Name],

You are invited to see our new home at [property] in [Area].

Date: [date]
Time: choose a time when you reply
Address: [address]

You will meet the house manager, see the rooms and shared spaces, and get the current availability and referral process. Stop by for ten minutes or stay longer — whatever works for your schedule.

Please reply to let me know if you can make it, and bring anyone from your team who helps with housing placements.

Best,
[Your Name]
[Organization]
[Phone] | [Email]`,
  },
  {
    id: "post-opening",
    channel: "email",
    category: "opening",
    title: "Post-Opening Room Availability",
    when: "After the opening, for caseworkers who could not attend.",
    goal: "A current room count and an easy tour invitation.",
    subject: "[Property] Is Open — Rooms Available",
    followUpDays: 4,
    body: `Hi [First Name],

Our new home at [property] in [Area] is open, and we have rooms available now.

The rooms are furnished, with utilities and Wi-Fi included. The same referral and screening process applies, and move-in can happen after those steps are complete.

If you could not make the opening, I would be glad to schedule a short tour at a time that works for you. If you have someone who may be a fit, send their first name and the best time to talk.

Best,
[Your Name]
[Organization]
[Phone] | [Email]`,
  },
  {
    id: "new-caseworker",
    channel: "email",
    category: "relationship",
    title: "New Caseworker Welcome",
    when: "A colleague passes your information to a new caseworker.",
    goal: "Make the introduction warm and the referral path obvious.",
    subject: "Housing Resource Introduction",
    followUpDays: 4,
    body: `Hi [First Name],

I’m [Your Name] with [Organization]. [Referring contact] suggested I connect with you.

We provide [accurate housing description] in [City/Area] for [population]. Our current availability is [confirmed status/date], and the referral process is [brief process/link].

I would be glad to answer questions or send the program overview that is useful to your team. If you prefer, we can schedule a ten-minute call or a tour.

Best,
[Your Name]
[Organization]
[Phone] | [Email]`,
  },
  {
    id: "weekly-beds",
    channel: "email",
    category: "relationship",
    title: "Weekly Bed Availability",
    when: "Every Monday, 7:30–9:00 AM, even when full.",
    goal: "Stay the first name a caseworker thinks of when a bed opens.",
    subject: "Open Beds This Week — [Program Name] | [Date]",
    followUpDays: 7,
    body: `Hi [First Name],

Quick update on our availability this week:

• Shared rooms available: [shared rooms]
• Private rooms available: [private rooms]
• Move-in timeline: 24 to 48 hours after approval
• We accept clients on SSI, SSDI, and fixed income

To refer a client: call or text [Your Phone], or reply to this email.
We respond same day.

Thank you for partnering with us.
[Your Name]
[Program Name]
[Phone] | [Email]`,
  },
  {
    id: "fully-occupied",
    channel: "email",
    category: "relationship",
    title: "When You Have No Beds Available",
    when: "Every Monday, even when the home is full. Send it anyway. Keep the relationship warm.",
    goal: "Keep the relationship warm so you are the first call when a room opens.",
    subject: "Open Beds This Week — [Program Name] | [Date]",
    followUpDays: 7,
    body: `Hi [First Name],

Just a quick update — we are currently fully occupied. I expect availability to open up within the next [1–2] weeks and will update you as soon as we do.

If you have a client who needs placement sooner, please reach out and I will do my best to help connect them with another resource.

[Your Name]
[Program Name]
[Phone] | [Email]`,
  },
  {
    id: "placement",
    channel: "email",
    category: "placement",
    title: "Placement Confirmation",
    when: "Within 24 hours of a successful move-in.",
    goal: "Close the loop and protect the referral relationship.",
    subject: "Thank You for the Housing Referral",
    followUpDays: 30,
    body: `Hi [First Name],

Just wanted to confirm that [Client First Name] moved in successfully today. Everything went smoothly.

Thank you for the referral — please do not hesitate to reach out if you need to check in on them or if anything comes up. We will keep you in the loop.

[Your Name]
[Organization]
[Phone] | [Email]`,
  },
  {
    id: "interest-link",
    channel: "email",
    category: "relationship",
    title: "Share the Member-Interest Link",
    when: "When a partner will share an interest link with people they serve.",
    goal: "A simple way for people to ask about availability without confusing it with a formal referral.",
    subject: "Share the Member-Interest Link for [Area]",
    followUpDays: 7,
    body: `Hi [First Name],

We are preparing to open [housing description] in [Area] for [population]. We have a way for interested people to ask about availability.

Would you be comfortable sharing our member-interest link with people you serve who want to be contacted? The link is [verified member waitlist link].

Your team can continue using [partner referral process/link] when you are making a formal referral. The interest link is only for someone who wants to hear about availability.

Best,
[Your Name]
[Organization]
[Phone] | [Email]`,
  },
  {
    id: "opening-update",
    channel: "email",
    category: "opening",
    title: "Opening Update — Lease Signed",
    when: "Only after the lease and readiness date are confirmed.",
    goal: "A factual update with a tour schedule and referral path.",
    subject: "Opening Update: [Property]",
    followUpDays: 7,
    body: `Hi [First Name],

[Property] in [City/Area] is expected to be ready for tours and referrals soon. It offers [confirmed room type/features] for [population], with utilities and Wi-Fi included.

We are scheduling tours for [dates/times]. If someone may be a fit, please use [referral process/link] or reply to this email. I can send the current overview and photos if useful.

Best,
[Your Name]
[Organization]
[Phone] | [Email]`,
  },
];

export const TEXT_SCRIPTS: ReferralScript[] = [
  {
    id: "text-room",
    channel: "text",
    category: "first-contact",
    title: "Caseworker Asking About a Room",
    when: "A caseworker texts you directly about availability.",
    goal: "A clear answer and a fast next step.",
    body: `Hi [First Name], yes — we have rooms at [property]. They are furnished, utilities included, and move-in can happen after the referral and screening steps. Would you like the current room details or a tour time? — [Your Name], [Organization]`,
  },
  {
    id: "text-scarcity",
    channel: "text",
    category: "follow-up",
    title: "Limited Spots",
    when: "The room count is real and the tour window is confirmed.",
    goal: "Prompt a decision without inventing urgency.",
    body: `Hi [First Name], a quick update: we have rooms left at [property] this week. If you have someone who is ready to move, send their first name and the best time to talk today. I will confirm fit and the next step. — [Your Name]`,
  },
  {
    id: "text-tour",
    channel: "text",
    category: "relationship",
    title: "Tour Today?",
    when: "You have an empty room and a real tour window.",
    goal: "Book a tour or learn the person’s timing.",
    body: `Hi [First Name], I have a room open at [property] and can show it today at a time that works for you. Would that work for you or someone on your team? — [Your Name], [Organization]`,
  },
  {
    id: "text-waitlist",
    channel: "text",
    category: "opening",
    title: "Priority Waitlist",
    when: "Before a new home is listed publicly, when the waitlist is live.",
    goal: "Give active caseworkers first access to the opening.",
    body: `Hi [First Name], we are opening rooms at [property] soon. Before we post publicly, I wanted to offer your team first access. Reply with a first name and the best time to talk. — [Your Name], [Organization]`,
  },
  {
    id: "text-followup",
    channel: "text",
    category: "follow-up",
    title: "Quick Follow-Up",
    when: "A few days after an email with no response.",
    goal: "A lightweight nudge that is easy to answer.",
    body: `Hi [First Name], just following up on my email about rooms at [property]. We have rooms available and I would be glad to send the details or schedule a tour. Is there someone else I should contact? — [Your Name]`,
  },
];

export const REFERRAL_SEQUENCES: ReferralSequence[] = [
  {
    id: "first-contact",
    title: "First contact to first referral",
    when: "A new agency with no relationship yet. Most referral relationships start on the third or fourth contact.",
    steps: [
      // Week 1: Key Person call, then the letter, the email and the fax.
      { day: 0, channel: "phone", title: "Key Person call: get the name, email, phone and mailing address", scriptId: "key-person" },
      { day: 1, channel: "mail", title: "Mail the handwritten letter", scriptId: "letter" },
      { day: 1, channel: "email", title: "Send the introduction email", scriptId: "intro" },
      { day: 1, channel: "fax", title: "Fax the one-page program overview", scriptId: "fax" },
      // Week 2: the follow-up call about the letter.
      { day: 9, channel: "phone", title: "Follow-up call about the letter", scriptId: "follow-up-call" },
      // Week 3: visit in person if there's been no response.
      { day: 16, channel: "visit", title: "Visit in person if there’s no response", scriptId: "in-person" },
      { day: 16, channel: "email", title: "Email them the same day you visit", scriptId: "visit-thanks" },
      // Week 4, then ongoing: the Monday bed email, and a visit every 60 days.
      { day: 23, channel: "email", title: "Follow-up email with updated bed availability", scriptId: "weekly-beds" },
      { day: 30, channel: "email", title: "Add them to the Monday bed email, every week", scriptId: "weekly-beds" },
      { day: 76, channel: "visit", title: "Visit again (every 60 days)", scriptId: "in-person" },
    ],
  },
  {
    id: "opening",
    title: "Fill a new home",
    when: "A lease is signed and the opening date is confirmed.",
    steps: [
      { day: -14, channel: "email", title: "Send the pre-opening notice", scriptId: "pre-opening" },
      { day: 0, channel: "email", title: "Send the opening availability", scriptId: "new-property" },
      { day: 1, channel: "phone", title: "Call the active caseworkers", scriptId: "weekly-check-in" },
      { day: 7, channel: "email", title: "Send the post-opening update", scriptId: "post-opening" },
    ],
  },
  {
    id: "partner-keep",
    title: "Keep a partner warm",
    when: "An agency has referred at least once.",
    steps: [
      { day: 0, channel: "email", title: "Thank them after the move-in", scriptId: "placement" },
      { day: 7, channel: "phone", title: "Check in on their current needs", scriptId: "weekly-check-in" },
      { day: 14, channel: "email", title: "Send the weekly bed update", scriptId: "weekly-beds" },
      { day: 30, channel: "phone", title: "Ask for the next referral", scriptId: "weekly-check-in" },
    ],
  },
];

const ALL = [...PHONE_SCRIPTS, ...EMAIL_SCRIPTS, ...TEXT_SCRIPTS];
export function scriptById(id: string): ReferralScript | undefined {
  return ALL.find((s) => s.id === id);
}
export function scriptsFor(channel?: ReferralChannel): ReferralScript[] {
  return channel ? ALL.filter((s) => s.channel === channel) : ALL;
}
export const CHANNEL_LABEL: Record<ReferralChannel, string> = { phone: "Phone", email: "Email", text: "Text" };
export const CATEGORY_LABEL: Record<ReferralCategory, string> = {
  "first-contact": "First contact",
  "follow-up": "Follow-up",
  opening: "Opening",
  offer: "Offer",
  placement: "Placement",
  relationship: "Relationship",
};

/** The phone script that fits the kind of organization, before any call history exists. */
function phoneForAgency(a: { kind?: AgencyKind; name?: string; contactRole?: string }): string {
  const who = `${a.name ?? ""} ${a.contactRole ?? ""}`.toLowerCase();
  if (/\bva\b|veteran|vash|ssvf|hud/.test(who)) return "va-caseworker";
  if (a.kind === "health" || /hospital|clinic|medical|discharge/.test(who)) return "hospital";
  if (a.kind === "nonprofit" || /shelter|re-?entry|mission|public defender|legal aid|outreach/.test(who)) return "public-agency";
  if (a.kind === "government" || /county|state|continuum of care|\bcoc\b|social services|housing authority/.test(who)) return "va-caseworker";
  return "key-person";
}

/** The three actions that fit where this agency is right now. */
export function suggestedForAgency(a: {
  call: string;
  providerList: string;
  kind?: AgencyKind;
  name?: string;
  contactRole?: string;
}): { phone: string; email: string; text: string } {
  if (a.call === "partner" || a.providerList === "approved") {
    return { phone: "weekly-check-in", email: "weekly-beds", text: "text-followup" };
  }
  if (a.call === "meeting") return { phone: "meeting-confirm", email: "home-intro", text: "text-tour" };
  if (a.call === "talked") return { phone: "follow-up-call", email: "home-intro", text: "text-room" };
  if (a.call === "call_back" || a.call === "voicemail") return { phone: "follow-up-call", email: "follow-up", text: "text-followup" };
  if (a.call === "not_now") return { phone: "weekly-check-in", email: "weekly-beds", text: "text-room" };
  return { phone: phoneForAgency(a), email: "intro", text: "text-room" };
}
