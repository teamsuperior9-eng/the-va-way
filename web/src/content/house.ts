// The house facts every page shows: prices, hours, promises and how life in the house works. One place, so the
// residents page, the caseworkers page and the search pages never say two different things. Change a fact here
// and every page follows.

export const HOUSE = {
  /** The lowest monthly rent for a room, in dollars. */
  fromMonthly: 850,
  priceLine: "Rooms from $850/mo",
  priceNote: "Utilities, Wi-Fi, furniture and laundry included. No hidden fees.",
  partnerRates: "Ongoing partners can ask about contract rates.",
  hours: "Mon–Fri, 9 AM – 5 PM",
  /** The promises at the top of the pages: the same words everywhere. */
  promises: {
    reply: { big: "1 business day", small: "We reply to every referral and application" },
    placement: { big: "24–48 hours", small: "From referral to keys, when a room is open" },
    weekly: { big: "Every Monday", small: "Open beds by email, if you ask for the list" },
  },
  payMethods: ["Cash", "Zelle", "Cash App", "Money order"],
  payNote: "A refundable security deposit is due at move-in, with the first payment and the one-time move-in fee.",
  /** Life in the house, short. */
  life: [
    { t: "Quiet hours", d: "10 PM – 7 AM, every night." },
    { t: "Visitors", d: "9 AM – 9 PM. No overnight guests." },
    { t: "Chores", d: "Assigned chores. Everyone keeps the shared spaces clean." },
    { t: "Repairs", d: "Answered within 48 hours. Emergencies within 4." },
    { t: "Moving out", d: "30 days' written notice." },
    { t: "Smoke-free inside", d: "Smoke outside, in the outdoor area, away from the doors." },
  ],
  /** Who isn't a fit. Call first if you're not sure. */
  notAFit: [
    "Needs supervision or care around the clock",
    "Active violent behavior",
    "In a psychiatric crisis right now",
    "No income source yet",
  ],
  notAFitNote: "Not sure? Call us first and we'll tell you honestly.",
  /** Who we serve, on top of the groups already on the site. */
  alsoServe: ["Seniors 55+", "Adults aging out of foster care"],
  tour: {
    title: "Tour before you refer",
    d: "See a house in person or by video before you send anyone. Call or text to book a time.",
  },
} as const;
