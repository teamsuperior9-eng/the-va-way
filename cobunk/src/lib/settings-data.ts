// Fixed content for Settings and the house rules: checklists, defaults and the list of connections.

import type { AlertRule, AppState, HouseRule, Settings } from "./types";

export const RULE_ICON: Record<string, string> = {
  "Quiet hours": "M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z",
  Guests: "M16 20v-1a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v1M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM20 8v6M23 11h-6",
  Kitchen: "M7 3v8a3 3 0 0 0 3 3v7M7 3v5M10 3v5M17 3c-2 2-2 6 0 8v10",
  Bathrooms: "M4 12h16v3a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM6 12V5a2 2 0 0 1 4 0",
  Chores: "M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9",
  "No smoking inside": "M3 12h13v4H3zM19 12v4M22 12v4M18 8c0-2 2-2 2-4",
  Respect: "M12 21s-7-4.5-9.5-9A5.5 5.5 0 0 1 12 6a5.5 5.5 0 0 1 9.5 6c-2.5 4.5-9.5 9-9.5 9z",
  Safety: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z",
  "Trash & recycling": "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13",
  Pets: "M8 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM16 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM5 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM19 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM12 21c-3 0-5-2-5-4s2-4 5-4 5 2 5 4-2 4-5 4z",
  Parking: "M5 17V5h7a4 4 0 0 1 0 8H5",
};
export const RULE_ICON_FALLBACK = "M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9";

const RULES: [string, string, boolean][] = [
  ["Quiet hours", "10pm to 7am. Use headphones for music, calls and videos.", true],
  ["Guests", "Day guests until 9pm. Ask the house manager before any overnight guest.", true],
  ["Kitchen", "Clean as you go. Dishes done the same day. Label your food.", true],
  ["Bathrooms", "15 minutes in the morning rush. Wipe down after you use it.", true],
  ["Chores", "Check the chore chart in your app. It changes every Sunday.", true],
  ["No smoking inside", "No smoking or vaping indoors. Use the back patio.", true],
  ["Respect", "No fighting, threats, drugs or weapons. Everyone here deserves peace.", true],
  ["Safety", "Keep exits clear. Don't cover or unplug smoke alarms.", true],
  ["Trash & recycling", "Bins go to the curb Tuesday night.", true],
  ["Pets", "Ask first. Assistance animals are always welcome.", true],
  ["Parking", "Driveway spots are assigned. Street parking for guests.", false],
];

export const SCREENING: string[] = [
  "Income at least 2× the bed price, from any lawful source",
  "Background reviewed case by case, and the person can explain",
  "Agrees to the house rules",
  "Can move in by the date",
];

const ALERTS: Omit<AlertRule, "id">[] = [
  { label: "Rent is late", when: "1 day after the due date", who: "Bookkeeper", app: true, email: true, text: false },
  { label: "New applicant or referral", when: "Right away", who: "VA", app: true, email: true, text: false },
  { label: "Step waiting on you", when: "Morning digest", who: "Whoever owns the step", app: true, email: true, text: false },
  { label: "Move-in tomorrow", when: "Day before, 9am", who: "House manager", app: true, email: false, text: true },
  { label: "Safety check or renewal due", when: "30 and 7 days before", who: "Owner", app: true, email: true, text: false },
  { label: "Emergency from a house", when: "Right away, even in quiet hours", who: "Owner and backup", app: true, email: true, text: true },
];

/** Shown to members in the member app under "How to pay". Owners and VAs change it in Settings. */
export const DEFAULT_PAY_HOW = "Pay the way you agreed at move-in. Not sure? Ask your house manager.";

export function defaultSettings(): Settings {
  const rules: HouseRule[] = RULES.map(([t, d, on], i) => ({ id: `hr${i + 1}`, t, d, on }));
  return {
    setup: {},
    business: {},
    screeningRules: SCREENING.map((text, i) => ({ id: `sr${i + 1}`, text })),
    houseRules: rules,
    deposit: 300,
    alerts: ALERTS.map((a, i) => ({ ...a, id: `al${i + 1}` })),
    quietFrom: "21:00",
    quietTo: "07:00",
    digest: true,
    money: { graceDays: 2, lateFee: 25, returnedFee: 35 },
    supportServices: false,
    outreach: { mailingAddress: "", dailyLimit: 40, sendFrom: "", windowFrom: "08:00", windowTo: "18:00", weekdaysOnly: true },
    grow: { goal: 40000, bedsPerHouse: 8, perQuarter: 2, cashPerHouse: 12000 },
    memberApp: { payHow: DEFAULT_PAY_HOW },
    finder: [
      { id: "fs1", words: "house for rent by owner", where: "marketplace", area: "Westgate", on: true },
      { id: "fs2", words: "3 bedroom house for rent", where: "marketplace", area: "Riverside", on: true },
      { id: "fs3", words: "for rent, no agents", where: "groups", area: "Eastside", on: true },
      { id: "fs4", words: "inherited house what to do", where: "groups", area: "All areas", on: false },
    ],
  };
}

/** Business setup checklist. General information, not legal or tax advice. */
export const BUSINESS_STEPS: { key: string; t: string; why: string; where: string; href?: string; linkLabel?: string }[] = [
  { key: "name", t: "Pick a name and check it is free", why: "Search your state's business name list and check the web domain and social handles too.", where: "Your state's business name search" },
  { key: "llc", t: "Form an LLC with your state", why: "An LLC keeps the business separate from your personal things. File the articles of organization with your state. The fee depends on the state.", where: "Secretary of State (or your state's business office) website" },
  { key: "agent", t: "Choose a registered agent", why: "The person or company that gets legal mail for the LLC. In most states you can be your own if you have an address there.", where: "Named in your LLC filing" },
  { key: "ein", t: "Get an EIN", why: "Your business tax number. You need it for the bank, Stripe and payroll. It is free from the IRS.", where: "IRS.gov · free, about 10 minutes online" },
  { key: "operating", t: "Write an operating agreement", why: "Says who owns what and how decisions are made. Banks and partners often ask for it, even for one owner.", where: "Your attorney or state resources" },
  { key: "bank", t: "Open a business bank account", why: "Keep all rent and bills in the business account, never your personal one.", where: "Any bank · bring the EIN letter and LLC papers" },
  { key: "insurance", t: "Get business insurance", why: "General liability plus coverage made for renting rooms. Ask about property, liability and loss of rent. Landlords often want to be named on it.", where: "An independent insurance agent who knows room rentals" },
  { key: "license", t: "Business license & local registration", why: "Many cities need a business license, and some need rental registration or inspections for shared housing.", where: "Your city or county office", href: "/leads/market", linkLabel: "Open Market check" },
  { key: "stripe", t: "Connect Stripe to the business account", why: "Members and agencies pay into your own Stripe account, which pays out to the business bank.", where: "CoBunk Integrations", href: "/settings/integrations", linkLabel: "Open Integrations" },
  { key: "books", t: "Set up bookkeeping", why: "Track rent, bills and profit by house.", where: "QuickBooks or a bookkeeper", href: "/settings/integrations", linkLabel: "Open Integrations" },
  { key: "deposits", t: "Open a separate deposit account", why: "Many states say member deposits must be held apart from operating money.", where: "Your business bank" },
  { key: "yearly", t: "Set yearly reminders", why: "Annual LLC report, license renewals, insurance renewal and tax dates.", where: "CoBunk Calendar", href: "/calendar", linkLabel: "Open Calendar" },
];

/** Setup guide for new operators. Steps CoBunk can see in your data tick themselves. */
export const SETUP_STEPS: { key: string; t: string; what: string; href: string; cta: string; auto?: (s: AppState) => boolean }[] = [
  { key: "company", t: "Company & team", what: "Finish the business setup checklist and add your VA and house manager as people.", href: "/settings/business", cta: "Open Business setup", auto: (s) => s.people.some((p) => p.roles.includes("team")) },
  { key: "city", t: "Pick your city", what: "Choose a city with steady demand: jobs, a VA medical center or hospitals, and recent housing funding.", href: "/leads/market", cta: "Open Market check" },
  { key: "market", t: "Check the market", what: "Compare room prices nearby and the city's rules on unrelated adults per house.", href: "/leads/market", cta: "Open Market check" },
  { key: "prices", t: "Set room prices", what: "Run a deal check to see the profit at your room price.", href: "/deals/analyze", cta: "Open Analyze a deal", auto: (s) => s.deals.length > 0 },
  { key: "outreach", t: "Start landlord outreach", what: "Find owners in Leads and make your first calls.", href: "/leads", cta: "Open Leads", auto: (s) => s.leads.some((l) => l.attempts > 0) },
  { key: "waitlist", t: "Build your waitlist", what: "Call agencies near your houses and add the people they refer.", href: "/partners/calls", cta: "Open Agency calls", auto: (s) => s.placements.length > 0 },
  { key: "rent", t: "Connect rent payments", what: "Connect your own Stripe account so members pay you directly.", href: "/settings/integrations", cta: "Open Integrations" },
  { key: "open", t: "Open your first house", what: "Sign a lease, finish the launch steps and open the beds.", href: "/launch", cta: "Open House launches", auto: (s) => s.launches.some((l) => l.status === "open") || s.houses.some((h) => h.status === "open" || h.status === "full") },
];

export function setupDone(s: AppState, key: string) {
  const step = SETUP_STEPS.find((x) => x.key === key);
  return !!s.settings.setup[key] || !!step?.auto?.(s);
}

export type Integration = { key: string; name: string; does: string; note?: string; built?: { href: string; cta: string } };

/** Connections CoBunk offers. Email and RentCast are built in; the rest will connect to your own accounts. */
export const INTEGRATIONS: Integration[] = [
  { key: "stripe", name: "Stripe", does: "Members pay rent online by card or bank, straight into your own Stripe account", note: "Money goes from members to your Stripe account. CoBunk never holds it.", built: { href: "/settings/integrations", cta: "Connect Stripe" } },
  { key: "twilio", name: "Twilio", does: "Texts and calls to house owners from your company's own Twilio number", note: "A person sends every text, one at a time. No bulk or automatic texts, STOP is honored, and texts and calls go out 8am to 9pm their time." },
  { key: "email", name: "Email", does: "CoBunk sends the emails you write: inbox replies, invites, reminders and caseworker updates", note: "Sent from \"Your company via CoBunk\". Replies go to your own email. Campaigns are still copied and sent by you.", built: { href: "/inbox/sent", cta: "See sent email" } },
  { key: "gcal", name: "Google Calendar", does: "Two-way sync for tours, move-ins and inspections" },
  { key: "quickbooks", name: "QuickBooks", does: "Send rent, bills and profit by house" },
  { key: "background", name: "Background checks", does: "Applicant consent and the report, on the placement" },
  { key: "padsplit", name: "PadSplit", does: "Import payouts and rooms from a CSV in Money › Import PadSplit (no live link)" },
  { key: "rentcast", name: "RentCast", does: "Houses listed for rent in your area, and who owns a house, for Leads → Find leads", note: "Each search or owner lookup is one of your company's 40 a month. It gives owners' names and mailing addresses, not phone numbers.", built: { href: "/leads/find", cta: "Find leads" } },
  { key: "lob", name: "Lob", does: "Postcards and letters to owners" },
  { key: "facebook", name: "Facebook finder extension", does: "Searches Facebook in its own window. You send every message yourself." },
];
