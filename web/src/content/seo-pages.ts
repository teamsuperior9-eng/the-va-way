// The search pages ("silo"): one page per search people make, each one built on the facts in content/house.ts and
// content/site.ts and nothing else. No street addresses, no reviews, no programs we don't take part in.
//
// Two silos, each under the page that already exists for it:
//   /residents (hub)  → /rooms → /rooms/rock-hill-sc, /rooms/charlotte-nc, and the audience pages
//   /referral  (hub)  → /referral/<who's referring>
// Every page links UP to its hub (or /rooms for the two city pages) and ACROSS to two or three pages in the same
// silo, never into the other silo. Every page's one call to action is its hub's form.
// The page template is components/seo/SpokePage.tsx; each route file under app/ only names its path.

import { HOUSE } from "@/content/house";

export type SiloKey = "residents" | "referral";

/** The two hubs: the existing pages each silo hangs from, and their forms. */
export const HUBS: Record<SiloKey, { path: string; name: string; formHref: string; formLabel: string }> = {
  residents: { path: "/residents", name: "For residents", formHref: "/residents#apply", formLabel: "Apply for a room" },
  referral: { path: "/referral", name: "Caseworkers", formHref: "/referral#referral", formLabel: "Send a referral" },
};

export const SPOKE_PATHS = [
  "/rooms",
  "/rooms/rock-hill-sc",
  "/rooms/charlotte-nc",
  "/furnished-rooms-for-working-adults",
  "/veteran-housing",
  "/housing-after-hospital-discharge",
  "/reentry-housing",
  "/rooms-for-rent-ssi-ssdi",
  "/referral/hospital-discharge-planners",
  "/referral/veteran-programs",
  "/referral/reentry-programs",
  "/referral/shelters-and-case-managers",
] as const;

export type SpokePath = (typeof SPOKE_PATHS)[number];

export type IconName =
  | "bed"
  | "wallet"
  | "home"
  | "pin"
  | "calendar"
  | "door"
  | "clock"
  | "briefcase"
  | "star"
  | "phone"
  | "cross"
  | "doc"
  | "check"
  | "lock";

export type Spoke = {
  silo: SiloKey;
  /** The search this page is built to answer (for the report and the sitemap notes; not shown). */
  keyword: string;
  /** The <title> before " · Fortwell Living". Keep it under about 45 characters. */
  title: string;
  /** The search snippet. About 150 characters. */
  description: string;
  /** The page's name in breadcrumbs and in link cards. */
  crumb: string;
  /** The page this one hangs from, when it isn't the hub (the city pages hang from /rooms). */
  parent?: SpokePath;
  /** The link card other pages show for this one. */
  card: { t: string; d: string; icon: IconName };
  eyebrow: string;
  /** The H1, then the words set in the accent. */
  h1: string;
  h1Accent: string;
  lede: string;
  image: { src: "/hero/front-door.webp" | "/hero/shared-room.webp"; alt: string };
  /** Three facts that sit under the hero. */
  stats: { big: string; small: string }[];
  /** The page's three chapters. */
  sections: { icon: IconName; h: string; body: string[]; points?: string[] }[];
  /** How it goes, in order. */
  steps: { t: string; d: string; when: string }[];
  faq: { q: string; a: string }[];
  /** Pages in the same silo to link across to (two or three). */
  siblings: SpokePath[];
  cta: { h: string; d: string };
  /** Who the page is for, as schema.org's audience. */
  audience?: string;
  city?: "rock-hill" | "charlotte";
  /** When the copy last changed (YYYY-MM-DD): the sitemap's lastmod. */
  updated: string;
  /** /rooms only: the two city cards and the live room list. */
  showCities?: boolean;
  showLiveRooms?: boolean;
};

const UPDATED = "2026-12-05";

/** The facts most resident pages lead with. */
const RESIDENT_STATS = [
  { big: `From $${HOUSE.fromMonthly}/mo`, small: "Utilities, Wi-Fi, furniture & laundry included" },
  { big: "Week to week", small: "Or month to month. No long lease" },
  { big: HOUSE.promises.reply.big, small: "We reply to every application" },
];

/** The facts every referral page leads with. */
const REFERRAL_STATS = [
  { big: HOUSE.promises.placement.big, small: HOUSE.promises.placement.small },
  { big: HOUSE.promises.reply.big, small: "We call back on every referral" },
  { big: HOUSE.promises.weekly.big, small: HOUSE.promises.weekly.small },
];

const RESIDENT_STEPS = [
  { t: "Tell us what you need", d: "Your move-in window, your budget and who's paying. It takes two minutes.", when: "Today" },
  { t: "Talk and tour", d: "A short call, then a tour in person or by video.", when: "1 to 2 days" },
  { t: "Apply", d: "One application, the same written criteria for everyone, and a clear yes or no.", when: "1 to 3 days" },
  { t: "Sign and move in", d: "Sign online, pay the move-in total and get your keys.", when: "When the room is ready" },
];

const REFERRAL_STEPS = [
  { t: "Send the referral", d: "A short form with no health questions: contact details, income source, room preference and move-in date.", when: "Today" },
  { t: "We call you back", d: "To talk timing, open rooms and funding.", when: "Within 1 business day" },
  { t: "Tour and apply", d: "Your client tours in person or by video, then applies against the same written criteria as everyone.", when: "1 to 3 days" },
  { t: "Keys and paperwork", d: "Your client signs, the move-in total is paid, and you get the paperwork your program needs.", when: "24–48 hrs when a room is open" },
];

export const SPOKES: Record<SpokePath, Spoke> = {
  // ---------------------------------------------------------------- residents silo
  "/rooms": {
    silo: "residents",
    keyword: "furnished rooms for rent in Charlotte NC and Rock Hill SC",
    title: "Furnished Rooms in Charlotte & Rock Hill",
    description: `Furnished private and shared rooms in managed houses in Charlotte, NC and Rock Hill, SC. From $${HOUSE.fromMonthly}/mo with utilities, Wi-Fi and laundry included.`,
    crumb: "Rooms",
    card: { t: "All rooms", d: "Private and shared rooms in Charlotte and Rock Hill, and what's open now.", icon: "bed" },
    eyebrow: "Rooms · Charlotte, NC & Rock Hill, SC",
    h1: "Furnished rooms for rent in",
    h1Accent: "Charlotte & Rock Hill.",
    lede: "Private and shared rooms in managed shared houses, furnished from day one. One monthly price covers the room, the power, the water, the Wi-Fi and the laundry, and you can stay week to week or month to month.",
    image: { src: "/hero/shared-room.webp", alt: "A furnished shared room at a Fortwell house: two made beds, a dresser and a window" },
    stats: RESIDENT_STATS,
    sections: [
      {
        icon: "bed",
        h: "Private or shared: two ways to rent",
        body: [
          "A private room is yours alone, with a door that locks and a key only you hold. A shared room gives each resident their own bed and dresser. Either way, you share the kitchen, the living room and the laundry with your housemates, and the common areas are cleaned on a schedule.",
        ],
        points: [
          "Bed, mattress, dresser, desk and lamp",
          "Blackout curtains in every room",
          "A lock on every bedroom door",
          "A full shared kitchen with cookware",
          "In-house laundry, no coins",
        ],
      },
      {
        icon: "wallet",
        h: "One price, no bills in your name",
        body: [
          `Rooms start at $${HOUSE.fromMonthly} a month. Power, water, gas, trash, Wi-Fi, furniture and laundry are all in that price, so there are no utility accounts to open and nothing to buy before your first night.`,
          "To move in you pay the first payment, a one-time move-in fee and a refundable security deposit. Every room shows that total before you ask, and rent can come from wages, benefits, a program or an employer.",
        ],
      },
      {
        icon: "home",
        h: "Who lives in our houses",
        body: [
          "We rent to working adults, travel and contract workers, veterans, seniors 55 and over, adults aging out of foster care, and adults starting again after a hospital stay, a shelter or time away.",
          "Everyone applies the same way, against the same written criteria. There's no credit check and no landlord reference, and we answer every application within one business day.",
        ],
      },
    ],
    steps: RESIDENT_STEPS,
    faq: [
      {
        q: "How much is a room in Charlotte or Rock Hill?",
        a: `Rooms start at $${HOUSE.fromMonthly} a month, with utilities, Wi-Fi, furniture and laundry included. Every room shows its own rent and its full move-in total before you ask.`,
      },
      {
        q: "Are the rooms furnished?",
        a: "Yes. Every room has a bed, mattress, dresser, desk and lamp. The kitchen has cookware and the house has laundry, so you can move in with a bag.",
      },
      {
        q: "Do I have to sign a long lease?",
        a: "No. Stays are week to week or month to month, with no fixed end date. When you're ready to move out, give 30 days' written notice.",
      },
      {
        q: "Can I see a room before I apply?",
        a: "Yes. Tours are by appointment, in person or by video. We share the street address once the tour is booked.",
      },
    ],
    siblings: ["/furnished-rooms-for-working-adults", "/rooms-for-rent-ssi-ssdi"],
    cta: { h: "Found the room for you?", d: "Apply online in a few minutes. We reply to every application within one business day." },
    updated: UPDATED,
    showCities: true,
    showLiveRooms: true,
  },

  "/rooms/rock-hill-sc": {
    silo: "residents",
    keyword: "rooms for rent in Rock Hill SC",
    title: "Rooms for Rent in Rock Hill, SC",
    description: `Furnished private and shared rooms for rent in Rock Hill, SC. From $${HOUSE.fromMonthly}/mo with utilities, Wi-Fi and laundry included. Week to week, no credit check.`,
    crumb: "Rock Hill, SC",
    parent: "/rooms",
    card: { t: "Rooms in Rock Hill, SC", d: "Furnished rooms in York County, just south of Charlotte.", icon: "pin" },
    eyebrow: "Rock Hill, South Carolina",
    h1: "Rooms for rent in",
    h1Accent: "Rock Hill, SC.",
    lede: `Furnished rooms in managed shared houses in Rock Hill, South Carolina. Move in with a bag: the bed, the Wi-Fi, the utilities and the laundry are already there, and rent starts at $${HOUSE.fromMonthly} a month.`,
    image: { src: "/hero/front-door.webp", alt: "The front door of a Fortwell house, open onto the hallway" },
    stats: RESIDENT_STATS,
    sections: [
      {
        icon: "pin",
        h: "Rock Hill, just south of Charlotte",
        body: [
          "Rock Hill sits in York County, South Carolina, about 25 miles south of Charlotte along I-77. A Rock Hill room suits anyone working or getting care on either side of the state line who wants a quieter home base and one steady monthly cost.",
          "We keep the street address private until your tour is booked. Ask us how far a house is from your job, your clinic or your bus line, and we'll tell you straight.",
        ],
      },
      {
        icon: "bed",
        h: "What a Rock Hill room comes with",
        body: [
          "Every house has written rules, a house manager you can reach, and common areas cleaned on a schedule. You bring your clothes; the rest is there.",
        ],
        points: [
          "A private room with a lock, or a shared room",
          "Bed, mattress, dresser, desk, lamp and blackout curtains",
          "Power, water, gas, trash and Wi-Fi in the rent",
          "A full shared kitchen and in-house laundry",
          "Repairs answered within 48 hours, emergencies within 4",
        ],
      },
      {
        icon: "calendar",
        h: "Week to week, with no credit check",
        body: [
          "There's no credit check and no landlord reference. You need to be 18 or older, have a verifiable income source, and be ready to follow the house rules and live respectfully with housemates.",
          "Rent can come from wages, SSI, SSDI, VA benefits, a pension, an employer or a program. Stay a few weeks or a year; when you're ready to go, give 30 days' written notice.",
        ],
      },
    ],
    steps: RESIDENT_STEPS,
    faq: [
      {
        q: "How much is a room in Rock Hill, SC?",
        a: `Rooms start at $${HOUSE.fromMonthly} a month with utilities, Wi-Fi, furniture and laundry included. Every room shows its own rent and full move-in total: the first payment, the one-time move-in fee and a refundable deposit.`,
      },
      {
        q: "Where are the Rock Hill houses?",
        a: "In Rock Hill, South Carolina. To keep residents safe, we share the street address once your tour is booked, in person or by video.",
      },
      {
        q: "Can I live in Rock Hill and work in Charlotte?",
        a: "Yes. Rock Hill is about 25 miles south of Charlotte on I-77. Ask us how far a house is from your work and we'll tell you before you tour.",
      },
      {
        q: "How fast can I move in?",
        a: "Usually about a week from your first call: a short call, a tour, one application and a clear yes or no. With a caseworker's referral and an open room, it can be 24 to 48 hours.",
      },
    ],
    siblings: ["/rooms/charlotte-nc", "/furnished-rooms-for-working-adults", "/veteran-housing"],
    cta: { h: "Want a room in Rock Hill?", d: "Apply online and tell us your move-in window. We reply within one business day." },
    audience: "Adults looking for a furnished room in Rock Hill, SC",
    city: "rock-hill",
    updated: UPDATED,
  },

  "/rooms/charlotte-nc": {
    silo: "residents",
    keyword: "furnished rooms for rent in Charlotte NC",
    title: "Furnished Rooms for Rent in Charlotte, NC",
    description: `Furnished private and shared rooms for rent in Charlotte, NC. From $${HOUSE.fromMonthly}/mo with utilities, Wi-Fi, furniture and laundry included. Week to week or monthly.`,
    crumb: "Charlotte, NC",
    parent: "/rooms",
    card: { t: "Rooms in Charlotte, NC", d: "Furnished rooms with the bills and Wi-Fi in one price.", icon: "pin" },
    eyebrow: "Charlotte, North Carolina",
    h1: "Furnished rooms for rent in",
    h1Accent: "Charlotte, NC.",
    lede: `A furnished room in a managed shared house in Charlotte, North Carolina, with one monthly price for the room, the bills and the Wi-Fi. Rooms start at $${HOUSE.fromMonthly} a month, and you can stay week to week.`,
    image: { src: "/hero/shared-room.webp", alt: "A furnished room at a Fortwell house with made beds and a dresser" },
    stats: RESIDENT_STATS,
    sections: [
      {
        icon: "wallet",
        h: "Charlotte rent without the extras",
        body: [
          "Renting an apartment usually means a long lease, a credit check, utility deposits and buying furniture before the first night. A Fortwell room skips all of that. The rent covers power, water, gas, trash, Wi-Fi, furniture and laundry, so the number you see is the number you budget.",
          "To move in you pay the first payment, a one-time move-in fee and a refundable security deposit, and every room shows that total up front. Pay by cash, Zelle, Cash App or money order.",
        ],
      },
      {
        icon: "briefcase",
        h: "For a new job, a contract or a fresh start",
        body: [
          "Charlotte rooms suit travel nurses and healthcare staff on a 13-week contract, crews in town for a project, new hires waiting on a first paycheck, and anyone who needs somewhere steady while they sort out what's next. Employers and programs can pay the rent directly.",
        ],
        points: [
          "Quiet hours 10 PM – 7 AM, every night",
          "Visitors 9 AM – 9 PM, no overnight guests",
          "Assigned chores keep shared spaces clean",
          "Smoke-free inside",
        ],
      },
      {
        icon: "door",
        h: "See it before you sign",
        body: [
          "Tours are by appointment, in person or by video. We share the street address once the tour is booked, and we'll tell you how far the house is from your work, your hospital or the VA clinic you use.",
          "Then it's one application, the same written criteria for everyone, and a clear yes or no.",
        ],
      },
    ],
    steps: RESIDENT_STEPS,
    faq: [
      {
        q: "How much does a furnished room in Charlotte cost?",
        a: `Rooms start at $${HOUSE.fromMonthly} a month, and that includes utilities, Wi-Fi, furniture and laundry, with no hidden fees. Every room shows its own rent up front.`,
      },
      {
        q: "Do you check credit?",
        a: "No. There's no credit check and no landlord reference. We ask for a verifiable income source and look at each application individually against written criteria.",
      },
      {
        q: "Can my employer pay for my room?",
        a: "Yes. Employers, staffing agencies and programs can pay the rent directly, and we'll send them the paperwork they need.",
      },
      {
        q: "What's not allowed in the house?",
        a: "No illegal drugs, no alcohol, no weapons and no smoking indoors, including vaping. Every resident reads and signs the full house rules before move-in.",
      },
    ],
    siblings: ["/rooms/rock-hill-sc", "/furnished-rooms-for-working-adults", "/veteran-housing"],
    cta: { h: "Want a room in Charlotte?", d: "Apply online and tell us your move-in window. We reply within one business day." },
    audience: "Adults looking for a furnished room in Charlotte, NC",
    city: "charlotte",
    updated: UPDATED,
  },

  "/furnished-rooms-for-working-adults": {
    silo: "residents",
    keyword: "furnished rooms for travel nurses, contract workers and working adults in Charlotte and Rock Hill",
    title: "Rooms for Travel Nurses & Contract Workers",
    description: `Furnished rooms in Charlotte and Rock Hill for travel nurses, contract workers, crews and new hires. Week to week, from $${HOUSE.fromMonthly}/mo with utilities and Wi-Fi.`,
    crumb: "Working adults",
    card: { t: "Travel nurses & working adults", d: "Rooms that rent as long as the contract lasts.", icon: "briefcase" },
    eyebrow: "Travel nurses, crews & new hires",
    h1: "A furnished room that fits",
    h1Accent: "your contract.",
    lede: `Travel nurses, healthcare staff, crews and new hires: rent a furnished room in Charlotte or Rock Hill for as long as the job lasts. One monthly price from $${HOUSE.fromMonthly} covers the room, the utilities, the Wi-Fi and the laundry.`,
    image: { src: "/hero/front-door.webp", alt: "The front door of a Fortwell house" },
    stats: [
      { big: "13 weeks?", small: "Rent week to week or month to month" },
      { big: `From $${HOUSE.fromMonthly}/mo`, small: "Utilities, Wi-Fi, furniture & laundry included" },
      { big: "10 PM – 7 AM", small: "Quiet hours, every night" },
    ],
    sections: [
      {
        icon: "calendar",
        h: "Stays that match the job",
        body: [
          "A 13-week assignment shouldn't need a 12-month lease. Rooms rent week to week or month to month, and you give 30 days' written notice when the job ends. If the contract runs long, so can your stay.",
        ],
        points: ["No long lease", "No utility accounts to open", "Furnished on day one", "A desk and lamp in every room"],
      },
      {
        icon: "clock",
        h: "A house that respects your shift",
        body: [
          "Quiet hours run from 10 PM to 7 AM every night, visitors leave by 9 PM, and there are no overnight guests. Every room has blackout curtains for sleeping after a night shift.",
          "Assigned chores keep the kitchen and bathrooms clean, repairs are answered within 48 hours, and the house is smoke-free inside, so you come home to a kept-up house.",
        ],
      },
      {
        icon: "briefcase",
        h: "Your employer can pay",
        body: [
          "Rent can come from your paycheck, a housing stipend or your employer directly, and we'll send whoever pays the paperwork they need. Placing a crew or several travelers at once? Ongoing partners can ask about contract rates.",
          "Paying yourself? Cash, Zelle, Cash App or money order.",
        ],
      },
    ],
    steps: RESIDENT_STEPS,
    faq: [
      {
        q: "Can I rent a room for just 13 weeks?",
        a: "Yes. Rooms rent week to week or month to month with no fixed end date, so a 13-week contract fits. Give 30 days' written notice before you leave.",
      },
      {
        q: "Is there Wi-Fi I can work on?",
        a: "Yes. Fast Wi-Fi is in the rent at every house, and every room has a desk and a lamp.",
      },
      {
        q: "Can my staffing agency or employer pay the rent?",
        a: "Yes. Employers and staffing agencies can pay directly, and ongoing partners can ask about contract rates.",
      },
      {
        q: "Will I be able to sleep during the day?",
        a: "Every room has blackout curtains, and the house keeps quiet hours from 10 PM to 7 AM. Your door locks, and the room is yours.",
      },
    ],
    siblings: ["/rooms", "/rooms/charlotte-nc", "/rooms/rock-hill-sc"],
    cta: { h: "Starting a contract soon?", d: "Apply now with your start date. We reply within one business day." },
    audience: "Travel nurses, contract workers and working adults",
    updated: UPDATED,
  },

  "/veteran-housing": {
    silo: "residents",
    keyword: "veteran housing in Charlotte NC and Rock Hill SC (HUD-VASH, SSVF, VA benefits)",
    title: "Veteran Housing in Charlotte & Rock Hill",
    description: `Furnished rooms for veterans in Charlotte, NC and Rock Hill, SC. Pay with VA benefits, HUD-VASH or SSVF, or on your own. From $${HOUSE.fromMonthly}/mo, utilities included.`,
    crumb: "Veteran housing",
    card: { t: "Veteran housing", d: "Pay with VA benefits, HUD-VASH or SSVF, or on your own.", icon: "star" },
    eyebrow: "Veterans · HUD-VASH · SSVF",
    h1: "Veteran housing in",
    h1Accent: "Charlotte & Rock Hill.",
    lede: "A furnished room of your own in a managed shared house, with rent paid by you or through VA benefits, HUD-VASH or SSVF. Your caseworker can refer you directly, and we reply within one business day.",
    image: { src: "/hero/front-door.webp", alt: "The front door of a Fortwell house, open onto the hallway" },
    stats: [
      { big: "VA · VASH · SSVF", small: "All count as ways to pay rent" },
      { big: HOUSE.promises.placement.big, small: "From referral to keys, when a room is open" },
      { big: `From $${HOUSE.fromMonthly}/mo`, small: "Utilities, Wi-Fi, furniture & laundry included" },
    ],
    sections: [
      {
        icon: "star",
        h: "Pay your way: VA benefits, HUD-VASH or SSVF",
        body: [
          "Rent can come from VA benefits, a HUD-VASH voucher, SSVF, a pension, wages or any other lawful income. HUD-VASH pairs a housing voucher with VA case management; SSVF programs can help some veterans with rent and move-in costs. Your case manager will know what applies to you.",
          "Whichever program pays, we get its paperwork back on time, so your move-in isn't held up by a missing form.",
        ],
        points: ["VA benefits", "HUD-VASH", "SSVF", "Pension", "Wages", "Self-pay"],
      },
      {
        icon: "phone",
        h: "Your caseworker can refer you",
        body: [
          "If you have a HUD-VASH or SSVF case manager, they can send us a referral and we'll call them back within one business day. When a room is open, it can take 24 to 48 hours from referral to keys.",
          "No caseworker? Apply yourself. Everyone uses the same written criteria, there's no credit check, and a past record doesn't automatically rule you out.",
        ],
      },
      {
        icon: "home",
        h: "A steady place to land",
        body: [
          "Each room is furnished, with a lock on the door and a key only you hold. Utilities, Wi-Fi and laundry are in the rent, the house runs on written rules (no drugs, no alcohol, no weapons), and repairs are answered within 48 hours.",
          "We're housing, not a care home: there's no medical staff in the house. Support from your own VA team is welcome, and we'll tell you how far a house is from the VA clinic you use.",
        ],
      },
    ],
    steps: RESIDENT_STEPS,
    faq: [
      {
        q: "Do you accept HUD-VASH?",
        a: "Yes. HUD-VASH is one of the ways rent can be paid, along with SSVF, VA benefits and self-pay. Your VA case manager can refer you, and we'll handle the paperwork with them.",
      },
      {
        q: "Can SSVF help with my move-in costs?",
        a: "Some SSVF programs help with rent and move-in costs; your SSVF case manager decides. We'll give them the full move-in total and any paperwork they need.",
      },
      {
        q: "Do I need a caseworker to apply?",
        a: "No. You can apply yourself. A caseworker's referral can speed things up, but everyone is held to the same written criteria.",
      },
      {
        q: "Is there a credit check?",
        a: "No. There's no credit check and no landlord reference. We ask for a verifiable income source, such as VA benefits, a voucher, SSVF, a pension or wages.",
      },
    ],
    siblings: ["/rooms-for-rent-ssi-ssdi", "/housing-after-hospital-discharge", "/rooms"],
    cta: { h: "Ready for a room of your own?", d: "Apply online, or ask your VA case manager to refer you. We reply within one business day." },
    audience: "Veterans, including HUD-VASH and SSVF participants",
    updated: UPDATED,
  },

  "/housing-after-hospital-discharge": {
    silo: "residents",
    keyword: "housing after hospital discharge in Charlotte and Rock Hill",
    title: "Housing After Hospital Discharge, Charlotte",
    description: `A furnished room in Charlotte or Rock Hill, ready when you leave the hospital. From $${HOUSE.fromMonthly}/mo with utilities included. Discharge planners can refer you.`,
    crumb: "After a hospital stay",
    card: { t: "After a hospital stay", d: "A furnished room ready on discharge day.", icon: "cross" },
    eyebrow: "Leaving the hospital",
    h1: "Housing after",
    h1Accent: "hospital discharge.",
    lede: `Leaving the hospital and can't go back to where you were? A furnished room in Charlotte or Rock Hill can be ready on the day you're discharged, with utilities, Wi-Fi and laundry included, from $${HOUSE.fromMonthly} a month.`,
    image: { src: "/hero/shared-room.webp", alt: "A made bed and dresser in a furnished Fortwell room" },
    stats: [
      { big: HOUSE.promises.placement.big, small: "From referral to keys, when a room is open" },
      { big: "Video tours", small: "Tour from your hospital bed" },
      { big: `From $${HOUSE.fromMonthly}/mo`, small: "Utilities, Wi-Fi, furniture & laundry included" },
    ],
    sections: [
      {
        icon: "clock",
        h: "Ready by discharge day",
        body: [
          "Discharge planners work to a date, and so do we. Your planner or social worker sends the referral, we call them back within one business day, and when a room is open it can take 24 to 48 hours from referral to keys.",
          "Still on the unit? We can do the tour by video, and the room is furnished, so you don't need to arrange furniture or set up utilities before you arrive.",
        ],
      },
      {
        icon: "cross",
        h: "Housing, not care: know this first",
        body: [
          "We rent furnished rooms in shared houses. That makes us a good fit if you can manage your own daily living, on your own or with support you arrange, and the wrong fit if you need supervision or care through the day and night.",
          "Your own support is welcome: home health aides, case managers and peer support workers can visit, with a little notice.",
        ],
        points: [
          "No medical staff in the house",
          "No one to give or manage medication",
          "No help with bathing or dressing from house staff",
          "No staff awake around the clock",
        ],
      },
      {
        icon: "door",
        h: "Need a ground-floor room or another change?",
        body: [
          "Ask us in writing and we'll work through what's possible in the house: a ground-floor room, a different door, or help getting a form filled in. We follow fair housing law, we'll tell you honestly what we can and can't do, and asking is never held against you.",
        ],
      },
    ],
    steps: [
      { t: "Your planner refers you", d: "Or you apply yourself. The form asks no health questions.", when: "Before discharge" },
      { t: "We call back", d: "To talk timing, open rooms and how rent is paid.", when: "Within 1 business day" },
      { t: "Tour by video", d: "See the room and the house from where you are, then apply.", when: "1 to 2 days" },
      { t: "Keys on discharge day", d: "Sign online, pay the move-in total, and the room is yours.", when: "24–48 hrs when a room is open" },
    ],
    faq: [
      {
        q: "Can a room be ready the day I leave the hospital?",
        a: "When a room is open, yes: it can take 24 to 48 hours from referral to keys. The sooner your discharge planner refers you, the easier it is to line up the date.",
      },
      {
        q: "Will someone help with my medication or care?",
        a: "No. There's no medical staff in the house and no one to give or manage medication. If you need that support, a home health aide or other provider you arrange is welcome to visit.",
      },
      {
        q: "Can my home health aide or case manager visit?",
        a: "Yes. Home health aides, case managers, social workers and peer support workers are welcome in the common areas, with a little notice so someone can be there.",
      },
      {
        q: "How do I pay if I'm on SSI or SSDI?",
        a: `SSI, SSDI, VA benefits, a pension and agency payments all count as income. Rooms start at $${HOUSE.fromMonthly} a month with utilities, Wi-Fi, furniture and laundry included.`,
      },
    ],
    siblings: ["/rooms-for-rent-ssi-ssdi", "/veteran-housing", "/reentry-housing"],
    cta: { h: "Leaving the hospital soon?", d: "Apply now with your discharge date, or ask your discharge planner to refer you." },
    audience: "Adults leaving the hospital who can live independently",
    updated: UPDATED,
  },

  "/reentry-housing": {
    silo: "residents",
    keyword: "reentry housing in Charlotte NC and Rock Hill SC",
    title: "Reentry Housing in Charlotte & Rock Hill",
    description: `Furnished rooms for adults coming home in Charlotte and Rock Hill. A past record isn't an automatic no, no credit check, from $${HOUSE.fromMonthly}/mo with bills included.`,
    crumb: "Reentry housing",
    card: { t: "Reentry housing", d: "A record isn't an automatic no. Rooms ready on release day.", icon: "doc" },
    eyebrow: "Coming home",
    h1: "Reentry housing, ready on",
    h1Accent: "release day.",
    lede: `Coming home after time away? Rent a furnished room in a managed shared house in Charlotte or Rock Hill. A past record doesn't automatically rule you out, there's no credit check, and rooms start at $${HOUSE.fromMonthly} a month with the bills included.`,
    image: { src: "/hero/front-door.webp", alt: "The open front door of a Fortwell house" },
    stats: [
      { big: "No credit check", small: "And no landlord reference" },
      { big: HOUSE.promises.placement.big, small: "From referral to keys, when a room is open" },
      { big: `From $${HOUSE.fromMonthly}/mo`, small: "Utilities, Wi-Fi, furniture & laundry included" },
    ],
    sections: [
      {
        icon: "doc",
        h: "A record isn't an automatic no",
        body: [
          "We use written screening criteria and look at each application individually. A past record doesn't automatically rule you out, and you can ask for the criteria before you apply, so you know where you stand.",
          "There's no credit check and no landlord reference. We ask for a verifiable income source and a commitment to the house rules.",
        ],
      },
      {
        icon: "calendar",
        h: "Ready when you walk out",
        body: [
          "Reentry programs and case managers can refer you before your release date. When a room is open, it can go from referral to keys in 24 to 48 hours, and the tour can be by video.",
          "Everything is furnished: bed, mattress, dresser, desk, lamp, a shared kitchen with cookware, and laundry in the house. You can walk in with what you have.",
        ],
      },
      {
        icon: "home",
        h: "Clear rules, a calm house",
        body: [
          "Every resident reads and signs the full house rules before move-in. Quiet hours run 10 PM to 7 AM, visitors are welcome 9 AM to 9 PM with no overnight guests, and everyone shares the chores.",
        ],
        points: ["No illegal drugs", "No alcohol in the house", "No weapons", "No smoking indoors"],
      },
    ],
    steps: RESIDENT_STEPS,
    faq: [
      {
        q: "Will my record stop me from renting a room?",
        a: "Not automatically. We use written screening criteria and look at each application individually. Ask us for the criteria before you apply.",
      },
      {
        q: "Can my reentry program pay the rent?",
        a: "Yes. Agency payments and community funding programs count, as do wages, SSI, SSDI, VA benefits and any other lawful income.",
      },
      {
        q: "I don't have income yet. Can I still apply?",
        a: "You need a verifiable income source to move in, such as wages, benefits or a program payment. If income is on the way, call us first and we'll tell you honestly where you stand.",
      },
      {
        q: "Can my case manager visit me at the house?",
        a: "Yes. Case managers and peer support workers are welcome in the common areas, with a little notice so someone can be there.",
      },
    ],
    siblings: ["/furnished-rooms-for-working-adults", "/rooms-for-rent-ssi-ssdi", "/housing-after-hospital-discharge"],
    cta: { h: "Coming home soon?", d: "Apply now with your release date, or ask your reentry program to refer you." },
    audience: "Adults returning home after incarceration",
    updated: UPDATED,
  },

  "/rooms-for-rent-ssi-ssdi": {
    silo: "residents",
    keyword: "rooms for rent on SSI or SSDI (fixed income, seniors 55+) in Charlotte and Rock Hill",
    title: "Rooms for Rent on SSI & SSDI in Charlotte",
    description: `Furnished rooms in Charlotte and Rock Hill for renters on SSI, SSDI, VA benefits or a pension. From $${HOUSE.fromMonthly}/mo with utilities included. Seniors 55+ welcome.`,
    crumb: "SSI & SSDI",
    card: { t: "Rooms on SSI, SSDI or a pension", d: "One monthly price with the bills included.", icon: "wallet" },
    eyebrow: "Fixed incomes · Seniors 55+",
    h1: "Rooms for rent on",
    h1Accent: "SSI, SSDI or a pension.",
    lede: `Living on a fixed income? A furnished room in Charlotte or Rock Hill costs one monthly price from $${HOUSE.fromMonthly}, with power, water, Wi-Fi, furniture and laundry included, so there are no surprise bills. Seniors 55 and over are welcome.`,
    image: { src: "/hero/shared-room.webp", alt: "A furnished room at a Fortwell house" },
    stats: [
      { big: `From $${HOUSE.fromMonthly}/mo`, small: "One price, bills included" },
      { big: "No credit check", small: "And no landlord reference" },
      { big: "4 ways to pay", small: HOUSE.payMethods.join(", ") },
    ],
    sections: [
      {
        icon: "wallet",
        h: "One number to budget",
        body: [
          "When your check is the same every month, surprise bills hurt. The rent includes utilities, Wi-Fi, furniture and laundry, with no hidden fees, so you know exactly what's left after rent.",
          "SSI, SSDI, VA benefits, a pension, and agency or community program payments all count as income. Pay by cash, Zelle, Cash App or money order.",
        ],
        points: ["SSI", "SSDI", "VA benefits", "Pension", "Agency payments", "Community funding programs"],
      },
      {
        icon: "check",
        h: "No credit check, no landlord reference",
        body: [
          "A fixed income often comes with thin credit or no recent rental history. We don't check credit and we don't ask for a landlord reference.",
          "You need to be 18 or older, have a verifiable income source, and be able to manage your own daily living, on your own or with support you arrange. Each application is looked at individually against the same written criteria.",
        ],
      },
      {
        icon: "home",
        h: "Quiet and steady, seniors 55+ welcome",
        body: [
          "Quiet hours every night from 10 PM to 7 AM, no overnight guests, a house manager you can reach, and repairs answered within 48 hours (emergencies within 4).",
          "Need a ground-floor room or help with a form? Ask in writing and we'll work through what's possible. A home health aide or case manager is welcome to visit, though there's no care staff in the house.",
        ],
      },
    ],
    steps: RESIDENT_STEPS,
    faq: [
      {
        q: "Can I rent a room if my only income is SSI or SSDI?",
        a: "Yes. SSI and SSDI are verifiable income and count the same as wages. We look at each application individually against written criteria.",
      },
      {
        q: "What's included in the rent?",
        a: "Power, water, gas, trash, Wi-Fi, furniture and laundry. You pay one monthly price, with no bills in your name and no hidden fees.",
      },
      {
        q: "Are seniors welcome?",
        a: "Yes. We welcome seniors 55 and over. The houses are shared and there's no care staff, so the rooms suit anyone who manages their own daily living, on their own or with support they arrange.",
      },
      {
        q: "Can a program pay part of my rent?",
        a: "Yes. Rent can come from any lawful source, including agency payments, community funding programs, VA benefits or a pension, alone or combined.",
      },
    ],
    siblings: ["/veteran-housing", "/housing-after-hospital-discharge", "/rooms"],
    cta: { h: "Want a room that fits your check?", d: "Apply online in a few minutes. We reply within one business day." },
    audience: "Adults on SSI, SSDI, VA benefits or a pension, including seniors 55+",
    updated: UPDATED,
  },

  // ---------------------------------------------------------------- caseworkers silo
  "/referral/hospital-discharge-planners": {
    silo: "referral",
    keyword: "discharge housing for hospital discharge planners in Charlotte and Rock Hill",
    title: "Housing for Discharge Planners, Charlotte",
    description: "For discharge planners in Charlotte and Rock Hill: furnished rooms for patients who live independently. Call back in 1 business day, keys in 24–48 hrs.",
    crumb: "Hospital discharge planners",
    card: { t: "Hospital discharge planners", d: "A furnished room by the discharge date.", icon: "cross" },
    eyebrow: "For hospital discharge planners",
    h1: "Discharge housing, ready by",
    h1Accent: "the date you need.",
    lede: "For discharge planners, case managers and hospital social workers in Charlotte and Rock Hill: refer a patient who can live independently to a furnished room in a managed shared house. We call back within one business day, and an open room can go from referral to keys in 24 to 48 hours.",
    image: { src: "/hero/shared-room.webp", alt: "A furnished room ready for a new resident" },
    stats: REFERRAL_STATS,
    sections: [
      {
        icon: "check",
        h: "Who's a good fit",
        body: [
          "Patients who can manage their own daily living, on their own or with support you arrange, and who have an income source: SSI, SSDI, VA benefits, wages, a pension or an agency payment.",
          "The room is furnished and the bills are included, so there's nothing to set up before discharge. Home health aides, case managers and peer support workers can visit.",
        ],
      },
      {
        icon: "cross",
        h: "Who isn't, so you don't lose a day",
        body: [
          "We're housing only: no medical staff, no medication management, no help with personal care from house staff, and no staff awake overnight. We're not the right placement for a patient who:",
        ],
        points: [...HOUSE.notAFit],
      },
      {
        icon: "doc",
        h: "What we handle for you",
        body: [
          "One referral form with no health questions. A call back within one business day. A tour by video if the patient is still on the unit. The paperwork for whoever is paying, on time.",
          `${HOUSE.notAFitNote} Call or text ${HOUSE.hours}.`,
        ],
      },
    ],
    steps: REFERRAL_STEPS,
    faq: [
      {
        q: "How fast can you place a patient?",
        a: "When a room is open, 24 to 48 hours from referral to keys. We call you back within one business day of the referral.",
      },
      {
        q: "Do you need medical records?",
        a: "No. The referral form asks no health questions: contact details, income source, room preference and the move-in date.",
      },
      {
        q: "Can you take a patient who needs help with medication?",
        a: "Not with house staff. There's no one in the house to give or manage medication. A home health provider the patient arranges is welcome to visit.",
      },
      {
        q: "Can I get a list of open beds?",
        a: "Yes. We send open beds by email every Monday if you ask for the list.",
      },
    ],
    siblings: ["/referral/shelters-and-case-managers", "/referral/veteran-programs"],
    cta: { h: "Have a discharge date coming up?", d: "Send the referral now. We call you back within one business day." },
    audience: "Hospital discharge planners and hospital social workers",
    updated: UPDATED,
  },

  "/referral/veteran-programs": {
    silo: "referral",
    keyword: "HUD-VASH and SSVF housing referrals in Charlotte and Rock Hill",
    title: "HUD-VASH & SSVF Housing in Charlotte",
    description: `For VA, HUD-VASH and SSVF teams: refer a veteran to a furnished room in Charlotte or Rock Hill. From $${HOUSE.fromMonthly}/mo with utilities, paperwork on time.`,
    crumb: "Veteran programs",
    card: { t: "Veteran programs", d: "HUD-VASH, SSVF and VA teams: paperwork on time.", icon: "star" },
    eyebrow: "For HUD-VASH, SSVF & VA teams",
    h1: "Housing referrals for",
    h1Accent: "HUD-VASH & SSVF.",
    lede: `For VA social workers, HUD-VASH case managers, SSVF teams and veteran nonprofits: refer a veteran to a furnished room in Charlotte or Rock Hill. Rent from $${HOUSE.fromMonthly} a month includes utilities, Wi-Fi and laundry, and we get the program's paperwork back on time.`,
    image: { src: "/hero/front-door.webp", alt: "The front door of a Fortwell house" },
    stats: REFERRAL_STATS,
    sections: [
      {
        icon: "doc",
        h: "Paperwork, back when you need it",
        body: [
          "A placement can stall on one missing form. Tell us what your program needs and we'll turn it around on time, whether rent comes through HUD-VASH, SSVF, VA benefits or the veteran's own income.",
          `${HOUSE.partnerRates} Every room shows its full move-in total up front: the first payment, a one-time move-in fee and a refundable deposit.`,
        ],
      },
      {
        icon: "door",
        h: HOUSE.tour.title,
        body: [
          `${HOUSE.tour.d} We share the street address once it's booked, so you can tell your veteran exactly what they're walking into.`,
        ],
      },
      {
        icon: "home",
        h: "What your veteran gets",
        body: [
          "A stable, furnished room in a managed shared house, with no credit check and no landlord reference. Support from the VA team is welcome in the house.",
        ],
        points: [
          "A private or shared room with a lock on the door",
          "Utilities, Wi-Fi and laundry included",
          "Written house rules: no drugs, no alcohol, no weapons",
          "Repairs within 48 hours, emergencies within 4",
          "Week to week or month to month",
        ],
      },
    ],
    steps: REFERRAL_STEPS,
    faq: [
      {
        q: "Can rent be paid through HUD-VASH?",
        a: "Yes. HUD-VASH is one of the ways rent can be paid, along with SSVF, VA benefits and self-pay. Tell us your timeline and what's needed from us, and we'll work through it with you.",
      },
      {
        q: "Can SSVF cover the move-in costs?",
        a: "If your SSVF program covers them, yes. Every room shows its move-in total up front, so you can request the right amount.",
      },
      {
        q: "How do I find out which beds are open?",
        a: "Ask for the list and we'll email open beds every Monday. You can also call or text any weekday, 9 to 5.",
      },
      {
        q: "Do you offer partner rates?",
        a: HOUSE.partnerRates,
      },
    ],
    siblings: ["/referral/hospital-discharge-planners", "/referral/shelters-and-case-managers"],
    cta: { h: "Have a veteran who needs a room?", d: "Send the referral now. We call you back within one business day." },
    audience: "VA social workers, HUD-VASH case managers and SSVF teams",
    updated: UPDATED,
  },

  "/referral/reentry-programs": {
    silo: "referral",
    keyword: "reentry program housing referrals in Charlotte and Rock Hill",
    title: "Housing for Reentry Programs, Charlotte",
    description: "For reentry programs in Charlotte and Rock Hill: furnished rooms for clients coming home. Written criteria, individual review, keys in 24–48 hrs.",
    crumb: "Reentry programs",
    card: { t: "Reentry programs", d: "Written criteria and a room ready on release day.", icon: "doc" },
    eyebrow: "For reentry programs",
    h1: "Reentry housing referrals that",
    h1Accent: "move fast.",
    lede: "For reentry programs and case managers in Charlotte and Rock Hill: refer a client coming home to a furnished room in a managed shared house. Each application is reviewed individually against written criteria, and a past record doesn't automatically rule anyone out.",
    image: { src: "/hero/front-door.webp", alt: "The open front door of a Fortwell house" },
    stats: REFERRAL_STATS,
    sections: [
      {
        icon: "doc",
        h: "Written criteria, individual review",
        body: [
          "Ask us for the screening criteria before you refer, so you and your client know where they stand. There's no credit check and no landlord reference.",
          "We look for a verifiable income source, such as wages, benefits, or agency and community program payments, and a commitment to the house rules.",
        ],
      },
      {
        icon: "calendar",
        h: "Plan around the release date",
        body: [
          "Send the referral before release. We call you back within one business day, tour your client by video if needed, and when a room is open it can go from referral to keys in 24 to 48 hours.",
          "Everything is furnished, so your client can arrive with what they have.",
        ],
      },
      {
        icon: "home",
        h: "A house with clear rules",
        body: [
          "Every resident signs the written house rules before move-in. Quiet hours run 10 PM to 7 AM, visitors are welcome 9 AM to 9 PM with no overnight guests, and chores are assigned. Case managers and peer support workers are welcome to visit.",
        ],
        points: ["No illegal drugs", "No alcohol in the house", "No weapons", "No smoking indoors"],
      },
    ],
    steps: REFERRAL_STEPS,
    faq: [
      {
        q: "Do you accept clients with a criminal record?",
        a: "A past record doesn't automatically rule anyone out. We use written criteria and review each application individually. Ask for the criteria before you refer.",
      },
      {
        q: "Can our program pay the rent?",
        a: "Yes. Agency payments and community funding programs count, as do wages, SSI, SSDI, VA benefits and any other lawful income.",
      },
      {
        q: "What if my client has no income yet?",
        a: "A verifiable income source is needed to move in. If income is on the way, call us first and we'll tell you honestly whether it can work.",
      },
      {
        q: "Can I visit my client at the house?",
        a: "Yes. Case managers and peer support workers are welcome in the common areas, with a little notice so someone can be there.",
      },
    ],
    siblings: ["/referral/shelters-and-case-managers", "/referral/hospital-discharge-planners"],
    cta: { h: "Have a client coming home?", d: "Send the referral before the release date. We call you back within one business day." },
    audience: "Reentry programs and reentry case managers",
    updated: UPDATED,
  },

  "/referral/shelters-and-case-managers": {
    silo: "referral",
    keyword: "shelter exit housing for case managers and social workers in Charlotte and Rock Hill",
    title: "Shelter Exit Housing, Charlotte & Rock Hill",
    description: `For shelter staff and case managers: move a client from a shelter bed to a furnished room in Charlotte or Rock Hill. From $${HOUSE.fromMonthly}/mo, bills included.`,
    crumb: "Shelters & case managers",
    card: { t: "Shelters & case managers", d: "From a shelter bed to a room that locks.", icon: "lock" },
    eyebrow: "For shelters, case managers & social workers",
    h1: "From a shelter bed to",
    h1Accent: "a door that locks.",
    lede: `For shelter staff, case managers and social workers on county, nonprofit and school teams: move a client out of a shelter bed and into a furnished room of their own in Charlotte or Rock Hill, from $${HOUSE.fromMonthly} a month with utilities and Wi-Fi included.`,
    image: { src: "/hero/shared-room.webp", alt: "A furnished room with made beds at a Fortwell house" },
    stats: REFERRAL_STATS,
    sections: [
      {
        icon: "lock",
        h: "A real next step",
        body: [
          "A room with a lock and a key only your client holds, a bed and dresser that are theirs, and a kitchen and laundry to share. No furniture to find, no utility accounts to open, and no long lease: rooms rent week to week or month to month.",
        ],
      },
      {
        icon: "wallet",
        h: "Funding that fits",
        body: [
          "Rent can come from wages, SSI, SSDI, VA benefits, agency payments, community funding programs or any other lawful income. Every room shows its full move-in total up front, so you can line up the funding before move-in day.",
          HOUSE.partnerRates,
        ],
        points: ["SSI & SSDI", "VA benefits", "Agency payments", "Community funding", "Wages"],
      },
      {
        icon: "phone",
        h: "Built for busy caseloads",
        body: [
          "One short referral form with no health questions. A call back within one business day. A list of open beds every Monday by email if you ask, and the program's paperwork on time.",
          `Rather talk it through first? Call or text, ${HOUSE.hours}.`,
        ],
      },
    ],
    steps: REFERRAL_STEPS,
    faq: [
      {
        q: "How quickly can a client leave the shelter?",
        a: "When a room is open, 24 to 48 hours from referral to keys. We call you back within one business day.",
      },
      {
        q: "What does my client need to qualify?",
        a: "To be 18 or older, have a verifiable income source, be able to manage their own daily living (on their own or with support), and follow the house rules.",
      },
      {
        q: "Is this transitional housing?",
        a: "No. It's a furnished room in a managed shared house with no fixed end date. Stays are week to week or month to month, for as long as the room works for your client.",
      },
      {
        q: "Can you take a client with no income yet?",
        a: "Not yet: an income source is needed to move in. If income is on the way, call us first and we'll tell you honestly where your client stands.",
      },
    ],
    siblings: ["/referral/reentry-programs", "/referral/veteran-programs", "/referral/hospital-discharge-planners"],
    cta: { h: "Ready to move a client on?", d: "Send the referral now. We call you back within one business day." },
    audience: "Shelter staff, case managers and social workers",
    updated: UPDATED,
  },
};

/** The breadcrumb trail for a page, Home first and the page itself last. */
export function trailFor(path: SpokePath) {
  const page = SPOKES[path];
  const hub = HUBS[page.silo];
  const trail = [
    { name: "Home", path: "/" },
    { name: hub.name, path: hub.path },
  ];
  if (page.parent) trail.push({ name: SPOKES[page.parent].crumb, path: page.parent });
  trail.push({ name: page.crumb, path });
  return trail;
}

/** The silo's pages, in order, for footers and link lists. Children of /rooms come right after it. */
export function siloPages(silo: SiloKey) {
  return SPOKE_PATHS.filter((p) => SPOKES[p].silo === silo).map((p) => ({ path: p, ...SPOKES[p].card }));
}
