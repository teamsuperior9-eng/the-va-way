// The caseworkers page (/referral): its own words, in the order the page shows them. Facts (prices, hours,
// promises, who isn't a fit) come from house.ts and site.ts, so this file only holds the wording around them.

import { BRAND } from "@/content/site";

export const REFERRAL = {
  hero: {
    eyebrow: "For caseworkers & programs",
    title: "Get your client a room,",
    accent: "fast.",
    line: `Furnished rooms in shared, managed houses in ${BRAND.area}. Send us a referral and we take it from there.`,
    primary: "Submit a referral",
    secondary: "Schedule a tour",
  },
  rates: {
    eyebrow: "Rates & funding",
    from: "Rooms from",
    per: "/mo",
    payersTitle: "Who can pay",
    payBy: "Rent is paid by",
    paperworkTitle: "Paperwork for the program, on time",
    paperwork: "The lease, receipts and the program paperwork, sent to you.",
  },
  fit: {
    eyebrow: "Right fit",
    title: "Who we serve,",
    accent: "and who isn't a fit.",
    workWith: "Who we work with",
    alsoServe: "We also house",
    notAFit: "Not a fit",
    callFirst: "Call us first",
    careTitle: "Housing only, not care.",
    careNote: "Support your client gets from their own providers is welcome in the house.",
  },
  how: {
    eyebrow: "How it works",
    title: "Four steps from referral",
    accent: "to keys.",
    steps: [
      { icon: "phone", t: "We call you", d: "Within one business day, to talk timing, rooms and funding." },
      { icon: "users", t: "We meet your client", d: "A short call, then a tour in person or by video." },
      { icon: "doc", t: "They apply", d: "One application and the same written criteria as everyone, with a clear yes or no." },
      { icon: "key", t: "Move-in", d: "They sign online, the move-in total is paid, and the keys are theirs. You get the paperwork." },
    ],
    call: "Call to book",
    text: "Text to book",
  },
  form: {
    eyebrow: "Refer a client",
    title: "Let’s get your client",
    accent: "a room.",
    line: "A few minutes to fill in. No health questions.",
    full: "Full right now? Send the referral anyway. Your client goes on our waitlist, and you’ll hear first when a bed opens.",
    directTitle: "Rather reach us directly?",
    hoursTitle: "Hours",
    weeklyTitle: "Open beds, every Monday",
    weeklyLive: "Tick the box and you’ll get open beds every Monday.",
    weeklyAsk: "Ask for the list and you’ll get open beds every Monday.",
  },
  footerLabel: "Caseworkers",
} as const;
