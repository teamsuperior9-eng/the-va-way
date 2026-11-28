// Content and live values for the landing page (ported from the approved mockup's script).
// The markup in Landing.tsx is generated from the mockup; this file is the part people edit.

import { PLANS as PRICES } from "../../../functions/src/plans";

type Tone = [string, string];
const G: Tone = ["#DDF1E8", "#0B5D43"], Y: Tone = ["#FFF0A6", "#6C4A00"], B: Tone = ["#E4E9FB", "#2B45A8"], N: Tone = ["#EEF0F3", "#3B4350"], R: Tone = ["#FBE4E1", "#9B2C1F"];
const row = (a: string, b: string, c: Tone) => ({ a, b, bg: c[0], fg: c[1] });

/**
 * Deterministic star field, so the server and browser draw the same sky. Positions are percentages of
 * the star layer (.lp-stars), so each layer can be sized to sky that has no words in it. The hero
 * layer is top + span + 10 px tall on wide screens.
 * Each star gets its own size (mostly fine, a few bright), tint (white, warm or cool), twinkle speed and
 * phase; every ninth one is a bright four-point sparkle.
 */
export type Star = { x: string; y: string; s: number; t: string; d: string; tone: number; spark: boolean };
const hash = (i: number, k: number) => (((Math.imul(i + 1, 2654435761) >>> k) & 255) / 255);
const sky = (n: number, top: number, span: number, sparks = true): Star[] =>
  Array.from({ length: n }, (_, i) => {
    const spark = sparks && i % 9 === 4;
    const r = hash(i, 3);
    return {
      x: ((i * 37 + 11) % 97) + 1 + "%",
      y: +((((i * 53) % span) + top) / (top + span + 10) * 100).toFixed(2) + "%",
      s: spark ? 3 : r > 0.86 ? 2.6 : r > 0.5 ? 1.9 : 1.3,
      t: (2.6 + hash(i, 11) * 4.2).toFixed(1) + "s",
      d: "-" + (hash(i, 19) * 7).toFixed(1) + "s",
      tone: i % 5 === 0 ? 1 : i % 7 === 0 ? 2 : 0,
      spark,
    };
  });
/** Star dust along the Milky Way: tiny, faint stars scattered around a diagonal band across the hero sky. */
const dust = (n: number): Star[] =>
  Array.from({ length: n }, (_, i) => {
    const x = 50 + (i / n) * 50;
    return { x: x.toFixed(1) + "%", y: (88 - (x - 50) * 1.5 + (hash(i, 5) - 0.5) * 22).toFixed(1) + "%", s: hash(i, 9) > 0.8 ? 1.4 : 1, t: (3 + hash(i, 13) * 5).toFixed(1) + "s", d: "-" + (hash(i, 21) * 8).toFixed(1) + "s", tone: i % 3 === 0 ? 2 : 0, spark: false };
  });

/** Landing classes carry an `lp-` prefix so they never clash with the app's styles. */
export function lpc(names: string) {
  return names
    .split(/\s+/)
    .filter(Boolean)
    .map((n) => (n === "lp" ? n : "lp-" + n))
    .join(" ");
}

const house = (name: string, beds: number, filled: number, cols: number, wall: string, roof: string, meta: string, o: { open?: number; late?: number[]; delay?: number; sign?: string; signBg?: string; signFg?: string } = {}) => {
  const open = o.open || 0, late = o.late || [], base = o.delay || 0;
  const wins = Array.from({ length: beds }, (_, i) => ({ c: i < filled ? "lit" + (late.includes(i) ? " late" : "") : i < filled + open ? "open" : "", d: (base + i * 0.17).toFixed(2) + "s" }));
  return { house: true, tree: false, name, meta, cols, wall, roof, w: cols * 34 + 24, wins, sign: o.sign || "", signBg: o.signBg || "#FFD45E", signFg: o.signFg || "#4A3300", h: "" };
};
const tree = (h: number) => ({ house: false, tree: true, h: h + "px", name: "", meta: "", cols: 0, wall: "", roof: "", w: 0, wins: [] as { c: string; d: string }[], sign: "", signBg: "", signFg: "" });

const STREET = [
  tree(62),
  house("77 Oak Ct", 10, 10, 5, "#2E5A5A", "#183A3D", "10 of 10 beds", { delay: 0.3 }),
  house("1420 Maple Ave", 4, 4, 2, "#3A4F63", "#22313F", "4 of 4 beds", { delay: 1.4 }),
  tree(50),
  house("9 Birch Ln", 12, 11, 4, "#5B4B3A", "#33281D", "11 of 12 beds", { delay: 0.8, open: 1, late: [5] }),
  house("305 Elm St", 8, 6, 4, "#2F4F46", "#1A302A", "6 of 8 beds", { delay: 1.8, open: 2, sign: "Referral matched", signBg: "#4FD1A1", signFg: "#06291D" }),
  tree(58),
  house("418 Pine St", 6, 0, 3, "#2B3A40", "#1A2529", "6 matched, opens Dec 20", { open: 6, sign: "Opens Dec 20" }),
  house("Your next house", 6, 0, 3, "#3A3F44", "#24292D", "Found in Leads", { sign: "For rent", signBg: "#FFFFFF", signFg: "#B4471F" }),
  tree(46),
];

const WALKERS = [
  { x: "6%", to: "520px", t: "16s", l: "Derrick H. · moving in" },
  { x: "38%", to: "420px", t: "13s", l: "Tanya R. · tour" },
  { x: "62%", to: "300px", t: "11s", l: "Caseworker visit" },
];

const MARQUEE = (
  [["🏠", "For-rent listings"], ["📬", "Owner mailers"], ["🛡", "VA Medical Center"], ["🤝", "Caseworkers"], ["🛒", "Facebook Marketplace"], ["📞", "Owner calls"], ["🏛", "Housing agencies"], ["🌐", "Your website"]] as const
).map(([i, t]) => ({ i, t }));

/** The five chapters of "Follow one house". */
const S = [
  { t: "Found", screen: "Leads", tag: "Call session · 38 of 60", eyebrow: "Found · leads", title: "You find the house.", body: "Call owners from a ready queue. Paste a listing and CoBunk shows the facts and whether the deal works before you dial. The script and the 18 landlord answers sit beside every call.", link: "Explore Leads",
    kpis: [["Owners called", "38"], ["Tours booked", "9"], ["Deal check", "$4,000/mo"]], rows: [row("2210 Cedar Rd · owner", "Calling now", B), row("58 Willow Way · free & clear", "Seller-finance lead", Y), row("418 Pine St", "Deal works", G)] },
  { t: "Signed", screen: "Deals & offers", tag: "Offer accepted", eyebrow: "Signed · offers & documents", title: "The landlord says yes.", body: "Send a company lease or a purchase offer with two or three options. CoBunk holds the lease until the landlord signs the room-rental permission.", link: "Explore the offer builder",
    kpis: [["Lease", "$1,500/mo"], ["Term", "24 months"], ["Profit", "$3,950/mo"]], rows: [row("Room-rental permission", "Signed", G), row("City rules", "Checked", G), row("Insurance", "Bound", G)] },
  { t: "Waitlist", screen: "Waitlist & referrals", tag: "6 approved", eyebrow: "Waitlist · caseworker portal", title: "Beds fill before launch.", body: "Caseworkers send referrals from their portal, and your listing brings in more. Everyone is screened by the same written rules and matched to a room. Matched windows pulse green.", link: "Explore referrals",
    kpis: [["Beds", "6"], ["Approved", "6"], ["From agencies", "4"]], rows: [row("Derrick H. · VA Medical Center", "Matched · Room 2", G), row("Tanya R. · listing", "Matched · Room 3", G), row("Marcus L. · mission", "Documents due", Y)] },
  { t: "Move-in", screen: "Launch day", tag: "Dec 20", eyebrow: "Move-in · house manager app", title: "The lights come on.", body: "Utilities switched, rooms furnished, the house rules poster up in the kitchen. Members sign their agreement in the app and the house manager works the move-in checklist on a phone.", link: "Explore the manager app",
    kpis: [["Moving in", "6"], ["Agreements", "6 of 6"], ["Checklist", "8 of 8"]], rows: [row("Utilities & Wi-Fi", "Switched", G), row("Rooms furnished", "Done", G), row("House rules poster", "Posted", G)] },
  { t: "Paid", screen: "Money", tag: "December", eyebrow: "Paid · Stripe", title: "Rent lands in your account.", body: "Members and agencies pay through your own Stripe account. Late payments get a reminder, deposits stay separate, and you see profit house by house.", link: "Explore Money",
    kpis: [["Collected", "$27,900"], ["Expected", "$29,850"], ["Profit", "$20,750"]], rows: [row("418 Pine St · 6 members", "Paid", G), row("9 Birch Ln · Chris N.", "Late 2 days", R), row("VA Medical Center · 2 members", "Agency paid", B)] },
];

const W = (c: string) => Array.from({ length: 6 }, (_, i) => ({ c, d: (i * 0.28).toFixed(2) + "s" }));

/** How the journey scene looks at each chapter: sky, light, sign and windows. */
const SC = [
  { sky: "linear-gradient(180deg,#7EC6DF 0%,#BFE4EE 58%,#F3E7C9 100%)", night: 0, sun: 1, tint: 0, wDark: 1, wOpen: 0, wLit: 0, seq: "", sign: "FOR RENT", signBg: "#FFFFFF", signFg: "#B4471F", wins: W(""), count: "0 of 6 windows lit", alt: "Daytime. An empty house with a For Rent sign and overgrown grass while CoBunk calls the owner and checks the deal." },
  { sky: "linear-gradient(180deg,#F5C98E 0%,#F2A878 55%,#E58A6C 100%)", night: 0, sun: 0.9, tint: 0.12, wDark: 1, wOpen: 0, wLit: 0, seq: "", sign: "LEASED", signBg: "#119A6C", signFg: "#FFFFFF", wins: W(""), count: "0 of 6 windows lit", alt: "Golden hour. The sign says Leased and the lease is signed." },
  { sky: "linear-gradient(180deg,#24505C 0%,#4D7C74 55%,#E8B37A 100%)", night: 0.55, sun: 0, tint: 0.38, wDark: 0, wOpen: 1, wLit: 0, seq: "", sign: "6 MATCHED", signBg: "#4FD1A1", signFg: "#06291D", wins: W("open"), count: "6 beds matched, waiting to move in", alt: "Blue hour. Referrals flow from the caseworker portal into six windows that pulse green." },
  { sky: "linear-gradient(180deg,#0E2830 0%,#1B4146 52%,#3E6A63 78%,#E8B37A 100%)", night: 0.85, sun: 0, tint: 0.5, wDark: 0, wOpen: 0, wLit: 1, seq: "jSeq", sign: "WELCOME HOME", signBg: "#FFD45E", signFg: "#4A3300", wins: W("lit"), count: "6 of 6 windows lit", alt: "Dusk on move-in day. The windows light up one by one as people carry boxes inside." },
  { sky: "linear-gradient(180deg,#061519 0%,#0B2229 55%,#173A40 100%)", night: 1, sun: 0, tint: 0.62, wDark: 0, wOpen: 0, wLit: 1, seq: "", sign: "FULL", signBg: "#FFD45E", signFg: "#4A3300", wins: W("lit"), count: "6 of 6 lit · rent paid", alt: "Night. The house is full and rent rises from every window into a payout." },
].map((o, i) => ({ ...o, is1: i === 0, is2: i === 1, is3: i === 2, is4: i === 3, is5: i === 4, p1: i === 0 ? 1 : 0, p2: i === 1 ? 1 : 0, p3: i === 2 ? 1 : 0, p4: i === 3 ? 1 : 0, p5: i === 4 ? 1 : 0 }));

const WHO = [
  { k: "01 / OWNER", t: "Operators & owners", d: "Start the day with what needs you: calls to make, offers out, open beds, late rent. See profit by house without piecing together five apps.", l: "See the Today screen", icon: "M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" },
  { k: "02 / TEAM", t: "VAs & house managers", d: "Your VA calls owners from Leads and runs the inbox. House managers get move-in checklists, repairs and safety checks on their phone.", l: "See the manager app", icon: "M14.7 6.3a4 4 0 0 0-5.4 5.2L3 17.8V21h3.2l6.3-6.3a4 4 0 0 0 5.2-5.4l-2.6 2.6-2.4-.6-.6-2.4z" },
  { k: "03 / PARTNERS", t: "Caseworkers & members", d: "Caseworkers see open beds and their referrals. Members pay, read house rules and request repairs from the member app.", l: "See the caseworker portal", icon: "M16 20v-1a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v1M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM20 8v6M23 11h-6" },
];

const L = (n: number) => Array.from({ length: 6 }, (_, i) => (i < n ? "l" : ""));
const TOOLS = [
  { k: "Find houses", t: "Leads", lit: L(1), d: "A call queue of owners from listings, public records and Facebook, with the deal check, script and 18 landlord answers beside each call.", rows: [row("2210 Cedar Rd", "Deal works", G), row("58 Willow Way", "Seller finance", Y), row("Today", "38 of 60 calls", B)] },
  { k: "Deals", t: "Offer builder", lit: L(2), d: "Turn the numbers into a company lease or two or three purchase options, including seller finance, then send it for signature.", rows: [row("A · Seller finance, 7 yrs", "$228,400", G), row("B · 0% interest, 10 yrs", "$234,900", B), row("C · Cash in 30 days", "$152,850", N)] },
  { k: "Fill rooms", t: "Waitlist & referrals", lit: L(3), d: "Applicants from your listing and from caseworkers, screened by the same rules and matched to the right open bed.", rows: [row("Derrick H.", "Matched", G), row("Marcus L.", "Documents due", Y), row("Open beds", "3", B)] },
  { k: "Partners", t: "Caseworker portal", lit: L(4), d: "Agencies see your open beds, send referrals in a form and follow their status without calling you.", rows: [row("VA Medical Center", "4 referrals", G), row("Mission shelter", "2 referrals", B), row("Housing office", "Invited", N)] },
  { k: "Money", t: "Rent with Stripe", lit: L(5), d: "Members and agencies pay through your own Stripe account. Reminders, late fees and deposits are handled the way you set them.", rows: [row("Collected", "$27,900", G), row("Late", "$1,950", R), row("Deposits held", "$12,400", N)] },
  { k: "Run homes", t: "Safety, rules & loans", lit: L(6), d: "Smoke alarms, insurance and renewals come up before they're due. House rules print as a poster, and seller-finance loans sit beside them.", rows: [row("Extinguishers · Elm St", "Due in 8 days", Y), row("House rules poster", "Printed", G), row("Balloon · Birch Ln", "Mar 2033", B)] },
];

const POSTS = [
  { n: "Andrea P.", h: "2 houses · 14 beds", i: "AP", bg: "#DDF1E8", fg: "#0B5D43", r: "-3deg", y: "40px", q: "My VA runs the calls now. I just look at the deals that work and send the offer.", stat: "9 tours this week", stat2: "1 new lease" },
  { n: "Ray W.", h: "1 house · 6 beds", i: "RW", bg: "#FFF0A6", fg: "#6C4A00", r: "1.5deg", y: "0px", q: "Caseworkers see my open beds themselves. Our last house had every window lit on launch day.", stat: "6 of 6 lit", stat2: "Full on day one" },
  { n: "Monique S.", h: "4 houses · 34 beds", i: "MS", bg: "#E4E9FB", fg: "#2B45A8", r: "2.5deg", y: "50px", q: "Rent, deposits and the seller-finance payment are all in one place. Tax time is easy.", stat: "Rent 93% in", stat2: "Deposits held apart" },
];

const PW = (n: number, lit: number, open: number) => Array.from({ length: n }, (_, i) => ({ c: i < lit ? "lit" : i < lit + open ? "open" : "", d: (i * 0.06).toFixed(2) + "s" }));
const PLANS = [
  { n: "Starter", price: "$" + PRICES[0].price, beds: "Up to 12 beds", wins: PW(12, 10, 2), f: ["Every part of CoBunk", "Unlimited team seats", "Member app & caseworker portal", "Rent through your own Stripe"], cta: "Start free trial", btn: "obtn", bd: "1px solid #E4E8E6", bg: "rgba(255,255,255,.85)", pop: false },
  { n: "Growth", price: "$" + PRICES[1].price, beds: "Up to 50 beds", wins: PW(50, 44, 6), f: ["Every part of CoBunk", "Unlimited team seats", "Room for about 8 houses", "Member app & caseworker portal"], cta: "Start free trial", btn: "gbtn", bd: "2px solid #EBCB64", bg: "#FFFDF5", pop: true },
  { n: "Portfolio", price: "$" + PRICES[2].price, beds: "Unlimited beds", wins: PW(66, 60, 6), f: ["Every part of CoBunk", "Unlimited team seats", "Unlimited houses", "Seller-finance loans beside your rentals"], cta: "Start free trial", btn: "obtn", bd: "1px solid #E4E8E6", bg: "rgba(255,255,255,.85)", pop: false },
];

const STATIC = {
  stars: sky(64, 10, 420),
  dust: dust(60),
  stars3: sky(64, 10, 700),
  stars4: sky(48, 8, 300),
  street: STREET,
  walkers: WALKERS,
  marquee: MARQUEE.concat(MARQUEE),
  who: WHO,
  tools: TOOLS,
  posts: POSTS,
  plans: PLANS,
};

/** Everything the page shows for the current journey chapter. */
export function landingValues(step: number, setStep: (n: number) => void) {
  const steps = S.map((s, i) => ({
    n: i + 1,
    t: s.t,
    sel: i === step,
    go: () => setStep(i),
    bd: i === step ? "#E2B93B" : "#DCE4E1",
    sh: i === step ? "0 0 0 4px rgba(255,212,94,.25)" : "none",
    nb: i <= step ? "radial-gradient(circle at 50% 35%,#FFF2C4,#FFD45E 60%,#F5B533)" : "#22363B",
    nf: i <= step ? "#4A3300" : "#C3D2D3",
    glow: i <= step ? "0 0 12px rgba(255,205,80,.6)" : "none",
    line: i < S.length - 1,
    lc: i < step ? "#FFD45E" : "#DCE4E1",
  }));
  const c = S[step];
  const cur = { ...c, n: step + 1, kpis: c.kpis.map(([l, v]) => ({ l, v })) };
  const litN = [0, 1, 2, 4, 6][step];
  const d = (i: number) => (i < litN ? "l" : "");
  return {
    ...STATIC,
    steps,
    cur,
    sc: SC[step],
    d0: d(0), d1: d(1), d2: d(2), d3: d(3), d4: d(4), d5: d(5),
    prev: () => setStep((step + S.length - 1) % S.length),
    next: () => setStep((step + 1) % S.length),
    nextLabel: step === S.length - 1 ? "Start over ↺" : "Next: " + S[step + 1].t + " →",
  };
}

export type LandingValues = ReturnType<typeof landingValues>;
