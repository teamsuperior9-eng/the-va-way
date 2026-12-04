// The resident application, in the same six sections, order and questions as the reference application our
// residents were compared against (goodpeoplehousing.com/residents). Only the places and the payment schedule
// are ours: Rock Hill and Charlotte instead of Birmingham, and Weekly added, because that is how we bill.
//
// The questions are the reference's, so the answers are what the team already knows how to read. Everything a
// person types goes to CoBunk with the application (lib/resident-application in the webForm function): it is
// saved as written, never scored here.

export type ShowIf = { k: string; any: string[] };

type Base = { k: string; label: string; hint?: string; showIf?: ShowIf };
/** A one-line text box. */
export type LineQuestion = Base & {
  type: "text" | "email" | "tel" | "date";
  max?: number;
  required?: boolean;
  placeholder?: string;
};
/** A paragraph box. */
export type LongQuestion = Base & { type: "long"; max?: number; rows?: number };
/** Pick one, or tick all that apply. */
export type ChoiceQuestion = Base & { type: "choice" | "multi"; options: string[] };
/** A single box to tick. */
export type ConfirmQuestion = Base & { type: "confirm" };
export type Question = LineQuestion | LongQuestion | ChoiceQuestion | ConfirmQuestion;

export type Section = { title: string; questions: Question[] };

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
        options: ["Single", "Married", "Divorced", "Separated", "Widowed"],
      },
      { k: "phone", label: "Phone Number", type: "tel", max: 30, required: true, placeholder: "(803) 555-0100" },
      { k: "email", label: "Email Address", type: "email", max: 120, placeholder: "you@email.com" },
      { k: "noEmail", label: "I need help setting up an email address", type: "confirm" },
      {
        k: "comms",
        label: "Preferred Communication Method (select all that apply)",
        type: "multi",
        options: ["Text", "Email", "Phone Call", "In Person"],
      },
      { k: "address", label: "Current Full Address", type: "text", max: 160, placeholder: "Street, city, state, ZIP" },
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
      },
    ],
  },
  {
    title: "Housing Preferences",
    questions: [
      { k: "moveIn", label: "Desired Move-In Date", type: "date" },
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
      { k: "sharedOk", label: "I understand this is a shared living home", type: "confirm" },
      { k: "rulesOk", label: "I am able to abide by home rules for safety and harmony", type: "confirm" },
      {
        k: "independent",
        label: "I am able to live independently and do not require in-home care",
        type: "confirm",
      },
      { k: "livedShared", label: "Have you lived in a shared living home before?", type: "choice", options: ["Yes", "No"] },
      { k: "referredBy", label: "Referred By", type: "text", max: 80, hint: "A caseworker, program, or person." },
      { k: "heard", label: "How Did You Hear About Us?", type: "text", max: 80 },
    ],
  },
  {
    title: "Military & Health",
    questions: [
      { k: "militaryYears", label: "Years in the Military", type: "text", max: 40 },
      { k: "branch", label: "Branch & Type of Discharge", type: "text", max: 80 },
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
        showIf: { k: "health", any: ["Yes", "Not diagnosed officially"] },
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
        showIf: { k: "substance", any: ["Yes"] },
      },
      { k: "allergies", label: "Do you have any food or drug allergies?", type: "text", max: 120 },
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
        showIf: { k: "employed", any: ["Yes"] },
      },
      { k: "futureWork", label: "Future Employment Plans", type: "long", max: 300, rows: 3 },
      { k: "benefits", label: "Do you receive SSI, SSDI, or similar benefits?", type: "text", max: 120 },
      {
        k: "payHow",
        label: "How Would You Pay?",
        type: "multi",
        options: ["Self-Pay", "Voucher", "SSI", "SSDI", "Government / State Assistance"],
      },
      { k: "payWhen", label: "Preferred Payment Schedule", type: "choice", options: ["Monthly", "Weekly", "Every 2 Weeks"] },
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
        showIf: { k: "funds", any: ["No", "It's complicated"] },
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
        type: "long",
        max: 300,
        rows: 3,
        showIf: { k: "nonprofit", any: ["Yes"] },
      },
    ],
  },
  {
    title: "Criminal History",
    questions: [
      {
        k: "convicted",
        label: "Have you ever been convicted of a criminal offense (felony or misdemeanor)?",
        type: "choice",
        options: ["Yes", "No"],
      },
      {
        k: "convictionDetail",
        label: "If yes, state the nature of the crime(s), when and where convicted, and the outcome",
        type: "long",
        max: 400,
        rows: 4,
        showIf: { k: "convicted", any: ["Yes"] },
      },
      { k: "pending", label: "Do you have any current pending legal charges?", type: "choice", options: ["Yes", "No"] },
      {
        k: "pendingDetail",
        label: "If yes, list charges and upcoming court dates",
        type: "long",
        max: 300,
        rows: 3,
        showIf: { k: "pending", any: ["Yes"] },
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
        showIf: { k: "supervised", any: ["Yes"] },
      },
    ],
  },
  {
    title: "About You",
    questions: [
      { k: "skills", label: "What skills do you have? What do you consider yourself good at?", type: "long", max: 400, rows: 3 },
      { k: "interests", label: "What interests you? Hobbies, passions, etc.", type: "long", max: 400, rows: 3 },
      { k: "tellUs", label: "What would you like us to know about you?", type: "long", max: 400, rows: 3 },
      { k: "describe", label: "How would you describe yourself?", type: "text", max: 160 },
    ],
  },
];

/** The answers as one record: every question's key, so a section can show only what applies. */
export type Answers = Record<string, string>;

/** Whether a follow-up question applies, given the answers so far. */
export function applies(q: Question, a: Answers): boolean {
  return !q.showIf || q.showIf.any.includes(a[q.showIf.k] ?? "");
}

/** The questions of one section that apply right now. */
export function questionsFor(section: Section, a: Answers): Question[] {
  return section.questions.filter((q) => applies(q, a));
}

/** What's missing on this step, as [key, message], or null. Only the reference's own required fields. */
export function stepProblem(section: Section, a: Answers): [string, string] | null {
  for (const q of questionsFor(section, a)) {
    if (q.type === "confirm" || !("required" in q && q.required)) continue;
    if (!(a[q.k] ?? "").trim()) return [q.k, "Please fill that in before moving on."];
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
