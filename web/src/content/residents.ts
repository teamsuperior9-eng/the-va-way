// The residents page (/residents): its own words, in the order the page shows them. Facts come from house.ts
// (price, hours, promises, life in the house, pay methods, not-a-fit) and site.ts (contact, what's included,
// who qualifies, house rules, questions), so a change there shows here too. Only the wording lives in this file.

import type { IconName } from "@/components/residents/Icon";
import { HOUSE } from "./house";
import { BRAND, FUNDING, HOUSE_RULES, INCLUDED, RESIDENT_FAQ, RESIDENT_QUALIFY } from "./site";

export const RESIDENTS_META = {
  title: "For residents",
  description: `Furnished rooms in shared, managed houses in ${BRAND.area}, from $${HOUSE.fromMonthly}/mo with utilities, Wi-Fi and laundry included. Apply online in about 6 minutes. ${BRAND.replyPromise}`,
};

/** The five blocks, numbered down the page. */
export const BLOCKS = {
  rooms: { n: "01", label: "Rooms & price" },
  fit: { n: "02", label: "Who it's for" },
  how: { n: "03", label: "How it works" },
  apply: { n: "04", label: "Apply" },
} as const;

// ---------- 1. Hero ----------
export const HERO = {
  eyebrow: `For residents · ${BRAND.area}`,
  lead: "A room of your own.",
  accent: "Just bring a bag.",
  line: "Furnished rooms in shared, managed houses. Utilities, Wi-Fi and laundry are in the rent, and there are no bills in your name.",
  apply: "Apply now",
  rooms: "See rooms",
  photoAlt: "A furnished bedroom at a Fortwell house: two made beds, dressers and a sunny window",
  photoStamp: "Furnished on day one",
  /** The three promises: how fast we answer, how fast a room can be yours, and what it costs. */
  badges: [
    { icon: "clock", big: HOUSE.promises.reply.big, small: HOUSE.promises.reply.small, tone: "forest" },
    { icon: "key", big: HOUSE.promises.placement.big, small: HOUSE.promises.placement.small, tone: "terra" },
    { icon: "tag", big: `From $${HOUSE.fromMonthly}/mo`, small: "Utilities, Wi-Fi and furniture included", tone: "sun" },
  ] satisfies { icon: IconName; big: string; small: string; tone: "forest" | "terra" | "sun" }[],
};

// ---------- 2. Rooms & price ----------
const INCLUDED_ICONS: IconName[] = ["bed", "bolt", "home", "lock", "wash", "calendar"];

export const ROOMS = {
  title: HOUSE.priceLine,
  lead: "Rooms from",
  amount: `$${HOUSE.fromMonthly}`,
  per: "/mo",
  note: HOUSE.priceNote,
  includedTitle: "In the rent",
  included: INCLUDED.map((x, i) => ({ ...x, icon: INCLUDED_ICONS[i] ?? "check" })),
  openTitle: "Pick a room",
  openLine:
    "Tap a room to see its exact move-in total: the first week, the one-time move-in fee and the deposit. Cards show the weekly rate; pay weekly or monthly.",
  payTitle: "How to pay",
  payMethods: HOUSE.payMethods,
  payNote: HOUSE.payNote,
  /** Where the rent can come from, as one short line. FUNDING's last entry ("Any other lawful income") is the lead-in. */
  sources: `Rent can come from any lawful source: ${FUNDING.filter((f) => !/^any other/i.test(f)).join(" · ")}.`,
};

// ---------- 3. Is it a fit? ----------
const LIFE_ICONS: Record<string, IconName> = {
  "Quiet hours": "moon",
  Visitors: "door",
  Chores: "broom",
  Repairs: "wrench",
  "Moving out": "out",
};

export const FIT = {
  title: "Is it a fit?",
  line: "The same written criteria for everyone. Read both lists, and if you're unsure, call before you apply.",
  yesTitle: "You qualify if you",
  yes: RESIDENT_QUALIFY,
  noTitle: "Not a fit",
  no: HOUSE.notAFit,
  /** site.ts's "we're housing, not care" points, in one breath. */
  housingOnly:
    "We're housing, not care: there's no medical staff, no help with medication or personal care, and no staff awake overnight. Your own case manager, aide or peer support worker is welcome to visit.",
  unsure: HOUSE.notAFitNote,
  call: `Call ${BRAND.phone}`,
  lifeTitle: "Life in the house",
  lifeLine: "Every resident gets the full rules in writing before signing, and they're the same for everyone.",
  /** HOUSE.life without its smoking line: the house rules below already say it. */
  life: HOUSE.life.filter((x) => !/smok/i.test(x.t)).map((x) => ({ ...x, icon: LIFE_ICONS[x.t] ?? "home" })),
  rules: HOUSE_RULES,
  photoAlt: "The front hall of a Fortwell house: a green front door, a side table and a bedroom beyond",
};

// ---------- 4. How it works ----------
export const HOW = {
  title: "Four steps to your key.",
  line: "Most applicants go from application to move-in inside a week.",
  cta: "Start step 1",
  steps: [
    { icon: "form", t: "Apply", d: "Online in six short steps, or by phone. No account needed.", when: "About 6 minutes" },
    { icon: "phone", t: "Phone screen", d: "A person reads every application, then calls you to talk rooms, budget and timing.", when: `Within ${HOUSE.promises.reply.big}` },
    { icon: "eye", t: "Tour", d: "See the house in person or by video, at a time that suits you.", when: "1 to 2 days" },
    { icon: "key", t: "Approval & move-in", d: "A clear yes or no. Then sign online, pay the move-in total and get your keys.", when: "1 to 3 days" },
  ] satisfies { icon: IconName; t: string; d: string; when: string }[],
};

// ---------- 5. Apply ----------
export const APPLY = {
  title: "Apply now.",
  line: `It takes about 6 minutes. ${BRAND.replyPromise}`,
  chips: ["About 6 minutes", "Six short steps", "No account needed"],
  talkTitle: "Rather talk first?",
  talkLine: "Call or text and we'll walk you through the room, the total and the timing.",
  hoursLabel: "Hours",
  hours: HOUSE.hours,
  faqTitle: "Quick answers",
  /** Five at most: the long-stay question is answered by "Moving out" and the weekly-or-monthly line above. */
  faq: RESIDENT_FAQ.filter((f) => f.q !== "How long can I stay?").slice(0, 5),
};
