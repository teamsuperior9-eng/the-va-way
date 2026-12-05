// Everything the public site says lives here, so the name, contact details and wording change in one place.
// Rooms, prices and dates come live from CoBunk (lib/open-rooms.ts). SAMPLE_ROOMS shows only when CoBunk can't be reached.

export const BRAND = {
  name: "Fortwell Living",
  short: "Fortwell",
  domain: "fortwellliving.com",
  tagline: "A place to land.",
  area: "Rock Hill & Charlotte",
  phone: "(609) 977-5129",
  phoneHref: "tel:+16099775129",
  smsHref: "sms:+16099775129",
  phoneE164: "+16099775129",
  email: "marvel@fortwellliving.com",
  replyPromise: "We reply within one business day.",
  legalName: "Fortwell Living, LLC",
};

export const NAV = [
  { href: "#rooms", label: "Rooms" },
  { href: "#how", label: "How it works" },
  { href: "/residents", label: "For residents" },
  { href: "#partners", label: "Caseworkers" },
  { href: "#contact", label: "Contact" },
];

/** The three checked promises under the hero: how fast, how soon we answer, what a room shows. */
export const HERO_PROOF = ["24–48 hr from referral to keys", BRAND.replyPromise, "Every room shows its full move-in total"];

/** The two audiences, side by side under the hero. */
export const PATHS = [
  {
    t: "Caseworkers & agencies",
    d: "Refer a client, check availability, schedule a tour",
    href: "/referral",
    tone: "terra" as const,
  },
  {
    t: "Looking for a room",
    d: "See what's open, what it costs, and how to apply",
    href: "#rooms",
    tone: "forest" as const,
  },
];

export type SampleRoom = {
  id: string;
  house: string;
  area: string;
  kind: "Private room" | "Private room, own bath" | "Shared room";
  /** True for the sample rooms: the card and receipt say Sample. */
  sample?: boolean;
  weekly: number;
  moveInFee: number;
  deposit: number;
  available: string; // "Now" or a date
  /** Beds open in this room right now, and how many beds the room has. Shown only when set, so add real counts only. */
  openBeds?: number;
  bedsInRoom?: number;
  near: { place: string; minutes: number }[];
  perks: string[];
  /** A picture for the card (in public/). */
  image?: string;
};

// What every live room comes with. CoBunk keeps the rent and the dates; these are the same for every room.
// The deposit is one week's rent.
export const ROOM_TERMS = {
  moveInFee: 100,
  perks: ["Furnished", "Utilities & Wi-Fi"],
  sharedPerks: ["Own bed & dresser", "Utilities & Wi-Fi"],
};

// Sample rooms: shown, marked Sample, only when the live rooms can't be loaded.
const SAMPLES: Omit<SampleRoom, "sample">[] = [
  {
    id: "maple-2",
    house: "Maple House",
    area: "Rock Hill, near Winthrop",
    kind: "Private room",
    weekly: 195,
    moveInFee: 100,
    deposit: 200,
    available: "Now",
    near: [
      { place: "Piedmont Medical Center", minutes: 6 },
      { place: "Downtown Rock Hill", minutes: 4 },
    ],
    perks: ["Furnished", "Utilities & Wi-Fi", "Parking"],
  },
  {
    id: "oak-1",
    house: "Oak Street House",
    area: "Charlotte, Plaza Midwood",
    kind: "Private room, own bath",
    weekly: 265,
    moveInFee: 100,
    deposit: 265,
    available: "Dec 12",
    near: [
      { place: "Novant Health Presbyterian", minutes: 9 },
      { place: "Charlotte VA Health Care Center", minutes: 22 },
    ],
    perks: ["Own bathroom", "Utilities & Wi-Fi", "Workspace"],
  },
  {
    id: "cedar-3",
    house: "Cedar House",
    area: "Charlotte, near Uptown",
    kind: "Private room",
    weekly: 225,
    moveInFee: 100,
    deposit: 225,
    available: "Jan 3",
    near: [
      { place: "Atrium Health Carolinas Medical Center", minutes: 7 },
      { place: "LYNX Blue Line", minutes: 5 },
    ],
    perks: ["Furnished", "Utilities & Wi-Fi", "Laundry in house"],
  },
  {
    id: "maple-4",
    house: "Maple House",
    area: "Rock Hill, near Winthrop",
    kind: "Shared room",
    weekly: 145,
    moveInFee: 100,
    deposit: 145,
    available: "Now",
    near: [
      { place: "Piedmont Medical Center", minutes: 6 },
      { place: "Downtown Rock Hill", minutes: 4 },
    ],
    perks: ["Two twin beds", "Own dresser", "Utilities & Wi-Fi"],
    image: "/hero/shared-room.webp",
  },
];
export const SAMPLE_ROOMS: SampleRoom[] = SAMPLES.map((r) => ({ ...r, sample: true }));

export const INCLUDED = [
  { t: "Furnished room", d: "Bed, mattress, dresser, desk, lamp and blackout curtains. Bring your clothes and your toothbrush." },
  { t: "Utilities & fast Wi-Fi", d: "Power, water, gas, trash and Wi-Fi are in the weekly price. No bills in your name." },
  { t: "A kept-up house", d: "Common areas cleaned on a schedule, repairs sent from your phone, and a house manager you can reach." },
  { t: "Lock on your door", d: "Your room is yours. Every bedroom door locks, and the house has clear, written rules." },
  { t: "Laundry & kitchen", d: "A full shared kitchen and in-house laundry. No coins, no laundromat runs." },
  { t: "Flexible stays", d: "Weekly or monthly. Good for a 13-week contract, a new job, or a fresh start." },
];

export const STEPS = [
  { t: "Tell us what you need", d: "Your move-in window, budget and who's paying. Two minutes, no ID or records.", when: "Today" },
  { t: "Talk and tour", d: "A short call, then a tour in person or by video.", when: "1 to 2 days" },
  { t: "Apply", d: "One application, the same written criteria for everyone, and a clear yes or no.", when: "1 to 3 days" },
  { t: "Sign and move in", d: "Sign online, pay the move-in total, get your keys.", when: "As soon as the room is ready" },
];

export const AUDIENCES = [
  {
    key: "nurses",
    t: "Travel nurses & healthcare staff",
    d: "Furnished rooms minutes from the hospitals, with stays that match a 13-week contract.",
    points: ["Drive times to each hospital on every listing", "Weekly or monthly, no long lease", "Quiet hours for night shift"],
  },
  {
    key: "veterans",
    t: "Veterans",
    d: "A stable, furnished place to land, close to the VA clinics. Rent can be paid by you or through a program such as HUD-VASH or SSVF.",
    points: ["Caseworkers can refer you directly", "Paperwork your program needs, on time", "Drive times to the VA on every listing"],
  },
  {
    key: "working",
    t: "Working adults & crews",
    d: "New job, new city, or a crew in town for a project. One price covers the room, the bills and the Wi-Fi.",
    points: ["Move in fast", "Employers can pay directly", "Parking at most houses"],
  },
];

export const PROGRAMS = ["HUD-VASH", "SSVF", "Hospital discharge planners", "Employer housing stipends", "Re-entry programs", "Agency caseworkers"];


export const FAQ = [
  { q: "What do I pay to move in?", a: "The first week's rent, a one-time move-in fee and a deposit. Every room shows the exact total before you ask. The deposit is refundable under the terms in your agreement; the move-in fee is not a deposit." },
  { q: "Can a program or my employer pay?", a: "Yes. Rent can come from you, an employer, or a program such as HUD-VASH or SSVF. We'll give the caseworker or employer the paperwork they need." },
  { q: "How long can I stay?", a: "As long as you like, week to week or month to month. Many residents stay for a 13-week contract; others stay a year or more." },
  { q: "Do you check backgrounds?", a: "We use written screening criteria and look at each application individually. A past record doesn't automatically rule you out. Ask us for the criteria before you apply." },
  { q: "Are the rooms furnished?", a: "Yes: bed, mattress, dresser, desk and lamp. Kitchens have cookware and the houses have laundry." },
  { q: "Can I see the room first?", a: "Yes. Tours are by appointment, in person or by video. We share the street address when the tour is booked." },
];

// ---------- For residents (/residents) ----------
// The questions are the ones the reference resident page asks, word for word, so people get straight answers to
// the things they already went looking for. The answers are ours.
export const RESIDENT_FAQ = [
  {
    q: "Do I need good credit or rental history?",
    a: "No. There's no credit check and no landlord reference. We ask that you have a way to pay the rent — wages, benefits, a program or an employer — and we look at each application individually against written criteria.",
  },
  {
    q: "Can my caseworker visit?",
    a: "Yes. Case managers, social workers, home health aides and peer support workers are welcome in the common areas, with a little notice so someone can be there. We don't provide that care ourselves, but your own support is welcome in the house.",
  },
  {
    q: "How long can I stay?",
    a: "As long as the room works for you. Stays are week to week or month to month, with no fixed end date — many people stay for a 13-week contract, others stay a year or more. When you're ready to go, give us written notice under your agreement.",
  },
  {
    q: "What if I have a disability or need an accommodation?",
    a: "Ask us in writing and we'll work through what's possible in the house — a ground-floor room, a different door, help getting a form filled in. We follow fair housing law, we'll tell you honestly what we can and can't do, and a request for an accommodation is never held against you.",
  },
  {
    q: "What happens if I can't pay on time?",
    a: "Tell us before the day it's due, not after. If a program payment is running late, we'll chase the paperwork with you. Repeated non-payment ends the agreement, but a conversation first fixes most of it.",
  },
  {
    q: "Is my room private?",
    a: "Yes — your own room, with a door that locks and a key only you hold. We only go in for an emergency, a repair you asked for, or a routine check with written notice (never more than monthly).",
  },
];

/** Who we rent to, in the reference page's words: what the house needs from a resident, not who they are. */
export const RESIDENT_QUALIFY = [
  "Are 18 years or older",
  "Can manage your own daily living activities",
  "Have a verifiable income source",
  "Can follow structured community guidelines",
  "Are ready to live respectfully with others",
];

// The hero's background. Files go in public/hero/: `poster` is a wide still (it shows first, and on big screens it
// slowly drifts when there is no `large` video); `small` is a vertical video for phones; `large` a wide video for
// desktops. Leave either video out and the still covers that screen size. Set to null for the plain warm backdrop.
export type HeroClip = { poster: string; small?: string; large?: string };
// AI-made in Cycle Leads (Media library): a walk-in through the front door to a shared room with two twin beds.
export const HERO_CLIP: HeroClip | null = {
  poster: "/hero/front-door.webp",
  small: "/hero/walk-in-shared-room.mp4",
  large: "/hero/walk-in-shared-room.mp4",
};

// A photo of a room: shown behind the door at the bottom of the home page.
export type TourPhoto = { id: string; house: string; space: string; caption: string; src?: string; tall?: boolean };

// ---------- Is this the right fit? ----------
// Fair housing: these lists are about what the house offers (a room, not care), never about who someone is.
// We don't ask about health, diagnoses, medication or records anywhere on the site.

/** Where residents come from. Situations, not labels: everyone applies the same way. */
export const WHO_WE_SERVE = [
  { t: "Veterans", d: "Paying on their own or through HUD-VASH, SSVF or other VA support." },
  { t: "Coming home", d: "Starting again after time away, often through a reentry program." },
  { t: "Leaving a shelter", d: "Moving from a shelter bed to a room with a door that locks." },
  { t: "Leaving the hospital", d: "A furnished room ready on the day a discharge planner needs it." },
  { t: "Referred by a provider", d: "Sent by a behavioral health or social services team." },
  { t: "Working adults", d: "A new job, a 13-week contract, or a crew in town for a project." },
  { t: "A life change", d: "A breakup, a move or a sale: somewhere steady while you sort out what's next." },
];

export const GOOD_FIT = [
  "You want a furnished room and a steady, quiet home base",
  "You're happy sharing a kitchen, living room and laundry",
  "You can pay rent weekly or monthly, from any lawful source",
  "You'll follow the house rules and help keep shared spaces clean",
];

/** About the level of service we offer, not about the person. */
export const NOT_A_FIT = [
  "Nursing or medical care: there's no medical staff in the house",
  "Someone to give or manage medication",
  "Help with personal care, like bathing or dressing, from house staff",
  "Staff awake in the house around the clock",
];
export const NOT_A_FIT_NOTE =
  "We're not a care home or a treatment program. Support from your own providers is welcome: if a home health aide, case manager or peer support worker visits, that's fine. We just don't provide that care ourselves, and we never ask about health or diagnoses.";

/** What every resident needs. The same written criteria for everyone. */
export const REQUIREMENTS = [
  { t: "18 or older", d: "Old enough to sign the room agreement yourself." },
  { t: "A way to pay rent", d: "Income or approved funding. Every lawful source counts." },
  { t: "Can keep the agreement", d: "Pay rent, follow the rules and look after your room, on your own or with support you arrange." },
  { t: "Respects shared living", d: "Treats housemates and their things with respect." },
  { t: "Follows the house rules", d: "Reads and signs them before move-in." },
  { t: "Keeps the space clean", d: "Your room, and your share of the kitchen and bathroom." },
];

/** The house rules, written out. Every resident gets the full rules in writing before signing. */
export const HOUSE_RULES = [
  { t: "No illegal drugs", d: "Not in the house and not on the property." },
  { t: "No alcohol in the house", d: "None kept or used on the property." },
  { t: "No weapons", d: "Not in the house and not on the property." },
  { t: "No smoking indoors", d: "That includes vaping. Smoke outside, away from the doors." },
];

/** Ways to pay. We accept lawful sources of income (the footer says the same). */
export const FUNDING = [
  "SSI",
  "SSDI",
  "VA benefits",
  "HUD-VASH",
  "SSVF",
  "Wages from a job",
  "Pension",
  "Self-pay",
  "Employer pays",
  "Agency payments",
  "Community funding programs",
  "Any other lawful income",
];

/** Who refers to us. */
export const PARTNER_TYPES = [
  { t: "Case managers", d: "For clients who need a room fast and paperwork on time." },
  { t: "Social workers", d: "County, nonprofit and school teams." },
  { t: "Hospitals", d: "Discharge planners who need a bed by a date." },
  { t: "Behavioral health providers", d: "Outpatient teams whose clients live on their own." },
  { t: "Veteran organizations", d: "VA, HUD-VASH and SSVF teams, and veteran nonprofits." },
  { t: "Shelters", d: "A next step out of a shelter bed." },
  { t: "Reentry programs", d: "A furnished room ready on release day." },
  { t: "Employers & staffing", d: "Housing for new hires, travelers and crews." },
];

// ---------- Each house's layout ----------
// Filled in only with real houses. The layout panel on the home page stays hidden while this is empty.
export type HouseLayout = {
  house: string;
  area: string;
  rooms: { name: string; kind: "Private" | "Shared"; beds: number; ownBath?: boolean; openBeds?: number; from?: string }[];
};
export const HOUSE_LAYOUTS: HouseLayout[] = [];

// ---------- Listings and badges ----------
// Only listings we're really on. Nothing shows while this is empty.
export type Listing = { name: string; href: string; note: string };
export const LISTINGS: Listing[] = [];
