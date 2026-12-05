// The resident application: the reference application (goodpeoplehousing.com/residents#apply) copied exactly,
// step by step: the same six steps, questions, choices, placeholders, required fields and notes. Only what is
// ours differs: Rock Hill and Charlotte as the places, Weekly added to the payment schedule because that is
// how we bill, our own move-in costs in the step 4 note, and our name in the certification.
//
// Everything a person types goes to CoBunk with the application (the webForm function): it is saved as
// written, never scored here.

import { BRAND } from "./site";

export type ShowIf = { k: string; any: string[] };

type Base = { k: string; label: string; hint?: string; showIf?: ShowIf; required?: boolean };
/** A one-line text box. */
export type LineQuestion = Base & {
  type: "text" | "email" | "tel" | "date";
  max?: number;
  placeholder?: string;
};
/** A paragraph box. */
export type LongQuestion = Base & { type: "long"; max?: number; rows?: number; placeholder?: string };
/** Pick one, or tick all that apply. */
export type ChoiceQuestion = Base & { type: "choice" | "multi"; options: string[] };
/** A single box to tick. */
export type ConfirmQuestion = Base & { type: "confirm" };
/** Words between questions (a small heading or a note), not a question. */
export type NoteItem = Base & { type: "note"; heading?: boolean };
export type Question = LineQuestion | LongQuestion | ChoiceQuestion | ConfirmQuestion | NoteItem;

export type Section = { title: string; intro?: string; questions: Question[] };

export const RESIDENT_APPLICATION: Section[] = [
  {
    title: "Personal Information",
    questions: [
      { k: "first", label: "First Name", type: "text", max: 40, required: true, placeholder: "First name" },
      { k: "last", label: "Last Name", type: "text", max: 40, required: true, placeholder: "Last name" },
      { k: "dob", label: "Date of Birth", type: "date", required: true },
      { k: "birthPlace", label: "Birth Place", type: "text", max: 80, placeholder: "City, State" },
      { k: "gender", label: "Gender", type: "choice", options: ["Male", "Female", "Non-binary", "Other"] },
      {
        k: "marital",
        label: "Marital Status",
        type: "choice",
        options: ["Single", "Married", "Divorced", "Widowed", "Separated"],
      },
      { k: "phone", label: "Phone Number", type: "tel", max: 30, required: true, placeholder: "(803) 000-0000" },
      { k: "email", label: "Email Address", type: "email", max: 120, placeholder: "you@email.com" },
      { k: "noEmail", label: "I need help setting up an email address", type: "confirm" },
      {
        k: "comms",
        label: "Preferred Communication Method (select all that apply)",
        type: "multi",
        options: ["Text", "Email", "Phone Call", "In Person"],
      },
      {
        k: "address",
        label: "Current Full Address",
        type: "text",
        max: 160,
        required: true,
        placeholder: "Street address, city, state, zip",
      },
      {
        k: "living",
        label: "Current Living Situation",
        type: "choice",
        options: ["By Self", "With Family", "With Friends", "With Roommate", "Homeless / Shelter", "Other"],
      },
      {
        k: "id",
        label: "Form of Identification",
        type: "multi",
        options: ["Driver's License", "Birth Certificate", "Social Security Card", "State ID", "Other"],
      },
      {
        k: "children",
        label: "Children (number, ages, genders — would any be living with you?)",
        type: "long",
        max: 300,
        rows: 3,
        placeholder: "e.g. 2 children — boy age 4, girl age 7. Neither would be living with me.",
      },
    ],
  },
  {
    title: "Housing Preferences",
    questions: [
      { k: "moveIn", label: "Desired Move-In Date", type: "date", required: true },
      { k: "room", label: "Room Type Preference", type: "choice", options: ["Private Room", "Shared Room"] },
      {
        k: "stay",
        label: "How Long Would You Like to Stay?",
        type: "choice",
        options: ["2–3 Months", "4–6 Months", "7–12 Months", "1–2 Years", "2+ Years"],
      },
      {
        k: "areas",
        label: "Preferred Home Location(s)",
        type: "multi",
        options: ["Rock Hill", "Charlotte", "Other / No Preference"],
      },
      {
        k: "transport",
        label: "Primary Mode of Transportation",
        type: "choice",
        options: ["Private Vehicle", "Public Transportation", "Other"],
      },
      { k: "parking", label: "Do you need a parking spot?", type: "choice", options: ["Yes", "No"] },
      { k: "confirmNote", label: "Please confirm the following:", type: "note" },
      { k: "sharedOk", label: "I understand this is a shared living home", type: "confirm", required: true },
      { k: "rulesOk", label: "I am able to abide by home rules for safety and harmony", type: "confirm", required: true },
      {
        k: "independent",
        label: "I am able to live independently and do not require in-home care",
        type: "confirm",
        required: true,
      },
      { k: "livedShared", label: "Have you lived in a shared living home before?", type: "choice", options: ["Yes", "No"] },
      { k: "referredBy", label: "Referred By", type: "text", max: 80, placeholder: "Agency or person's name" },
      { k: "heard", label: "How Did You Hear About Us?", type: "text", max: 80, placeholder: "If not referred..." },
    ],
  },
  {
    title: "Military & Health",
    questions: [
      { k: "militaryNote", label: "Military", type: "note", heading: true },
      { k: "militaryYears", label: "Years in the Military", type: "text", max: 40, placeholder: "Leave blank if N/A" },
      { k: "branch", label: "Branch & Type of Discharge", type: "text", max: 80, placeholder: "e.g. Army, Honorable" },
      { k: "healthNote", label: "Health", type: "note", heading: true },
      {
        k: "health",
        label: "Have you ever been diagnosed with any health problems?",
        type: "choice",
        options: ["Yes", "No", "Not diagnosed officially"],
      },
      {
        k: "treatments",
        label: "If yes, list treatments received",
        type: "long",
        max: 300,
        rows: 3,
        placeholder: "Describe any treatments or medications...",
      },
      {
        k: "substance",
        label: "Have you ever had an alcohol or drug problem?",
        type: "choice",
        options: ["Yes", "No"],
      },
      {
        k: "programs",
        label: "If yes, what programs or treatment have you received?",
        type: "long",
        max: 300,
        rows: 3,
        placeholder: "Programs, rehab, AA/NA, etc...",
      },
      {
        k: "allergies",
        label: "Do you have any food or drug allergies?",
        type: "long",
        max: 300,
        rows: 3,
        placeholder: "Please describe any allergies...",
      },
    ],
  },
  {
    title: "Employment & Finances",
    questions: [
      { k: "employed", label: "Are you currently employed?", type: "choice", options: ["Yes", "No"] },
      {
        k: "employer",
        label: "If employed, where and how long?",
        type: "text",
        max: 120,
        placeholder: "Employer name and length of employment",
      },
      {
        k: "futureWork",
        label: "Future Employment Plans",
        type: "long",
        max: 300,
        rows: 3,
        placeholder: "What are your plans for employment going forward?",
      },
      {
        k: "benefits",
        label: "Do you receive SSI, SSDI, or similar benefits?",
        type: "text",
        max: 120,
        placeholder: "List which benefits you receive, if any",
      },
      {
        k: "payHow",
        label: "How Would You Pay?",
        type: "multi",
        required: true,
        options: ["Self-Pay", "Voucher", "SSI", "SSDI", "Government / State Assistance"],
      },
      { k: "payWhen", label: "Preferred Payment Schedule", type: "choice", options: ["Monthly", "Every 2 Weeks", "Weekly"] },
      {
        k: "feesNote",
        label: "No application fee · one-time move-in fee · deposit · 1st week's rent",
        type: "note",
      },
      {
        k: "funds",
        label: "Do you have the funds to move in?",
        type: "choice",
        options: ["Yes", "No", "It's complicated"],
      },
      {
        k: "fundsWhy",
        label: "If no or complicated, please explain",
        type: "long",
        max: 300,
        rows: 3,
        placeholder: "Explain your situation...",
      },
      {
        k: "nonprofit",
        label: "Is a non-profit organization providing rent assistance?",
        type: "choice",
        options: ["Yes", "No"],
      },
      {
        k: "nonprofitHow",
        label: "If yes, describe how and for how long",
        type: "text",
        max: 200,
        placeholder: "Organization name and assistance details",
      },
    ],
  },
  {
    title: "Criminal History",
    intro: "A criminal history does not automatically disqualify you. We review each application individually.",
    questions: [
      {
        k: "convicted",
        label: "Have you ever been convicted of a criminal offense (felony or misdemeanor)?",
        type: "choice",
        options: ["Yes", "No"],
      },
      {
        k: "convictionDetail",
        label: "If yes, state the nature of the crime(s), when and where convicted, and disposition",
        type: "long",
        max: 400,
        rows: 4,
        placeholder: "Nature of crime, date, location, outcome...",
      },
      { k: "pending", label: "Do you have any current pending legal charges?", type: "choice", options: ["Yes", "No"] },
      {
        k: "pendingDetail",
        label: "If yes, list charges and upcoming court dates",
        type: "long",
        max: 300,
        rows: 3,
        placeholder: "Charges and court dates...",
      },
      {
        k: "supervised",
        label: "Are you currently on probation or parole?",
        type: "choice",
        options: ["Yes", "No"],
      },
      {
        k: "officer",
        label: "If yes, name and contact info for your probation/parole officer",
        type: "text",
        max: 160,
        placeholder: "Officer name and phone number",
      },
    ],
  },
  {
    title: "About You",
    intro: "This section helps us get to know you as a person — not just an applicant. There are no wrong answers.",
    questions: [
      {
        k: "skills",
        label: "What skills do you have? What do you consider yourself good at?",
        type: "long",
        max: 400,
        rows: 3,
        placeholder: "Share whatever comes to mind...",
      },
      {
        k: "interests",
        label: "What interests you? Hobbies, passions, etc.",
        type: "long",
        max: 400,
        rows: 3,
        placeholder: "Sports, music, cooking, reading — anything...",
      },
      {
        k: "tellUs",
        label: "What would you like us to know about you?",
        type: "long",
        max: 400,
        rows: 3,
        placeholder: "Anything else you'd like to share...",
      },
      {
        k: "describe",
        label: "How would you describe yourself?",
        type: "long",
        max: 400,
        rows: 3,
        placeholder: "In your own words...",
      },
    ],
  },
];

/** The words above the certify box on the last step. */
export const CERTIFY_TEXT = `By submitting this form, I certify that the information provided is true and correct to the best of my knowledge. I authorize ${BRAND.legalName} to verify any information provided. I understand this application does not guarantee acceptance.`;

/** The answers as one record: every question's key, so a section can show only what applies. */
export type Answers = Record<string, string>;

/** Whether a follow-up question applies, given the answers so far. */
export function applies(q: Question, a: Answers): boolean {
  return !q.showIf || q.showIf.any.includes(a[q.showIf.k] ?? "");
}

/** The questions (and notes) of one section that apply right now. */
export function questionsFor(section: Section, a: Answers): Question[] {
  return section.questions.filter((q) => applies(q, a));
}

/** What's missing on this step, as [key, message], or null. The reference's own required fields. */
export function stepProblem(section: Section, a: Answers): [string, string] | null {
  for (const q of questionsFor(section, a)) {
    if (q.type === "note" || !q.required) continue;
    const v = (a[q.k] ?? "").trim();
    if (q.type === "confirm" ? v !== "Yes" : !v) return [q.k, "Please fill in all required fields."];
  }
  return null;
}

/** The application as CoBunk keeps it: sections in order, answered questions only, each answer cut to fit. */
export type SentApplication = { version: 1; sections: { title: string; answers: { q: string; a: string }[] }[] };

export function asSent(a: Answers): SentApplication {
  let budget = 4200;
  const sections = RESIDENT_APPLICATION.map((s) => {
    const answers: { q: string; a: string }[] = [];
    for (const q of questionsFor(s, a)) {
      if (q.type === "note") continue;
      const v = (a[q.k] ?? "").trim();
      if (!v || budget <= 0) continue;
      const text = v.replace(/\s+/g, " ").slice(0, Math.min(300, budget));
      budget -= text.length;
      answers.push({ q: q.label, a: text });
    }
    return { title: s.title, answers };
  }).filter((s) => s.answers.length);
  return { version: 1, sections };
}
