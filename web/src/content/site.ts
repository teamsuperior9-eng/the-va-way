// Everything the public site says lives here, so the name, contact details and wording change in one place.
// Rooms, prices and dates are SAMPLES until the site reads live availability from CoBunk.

export const BRAND = {
  name: "Fortwell Living",
  short: "Fortwell",
  domain: "fortwellliving.com",
  tagline: "A place to land.",
  area: "Rock Hill & Charlotte",
  phone: "(803) 555-0142", // placeholder (555-01xx numbers are reserved for examples)
  phoneHref: "tel:+18035550142",
  smsHref: "sms:+18035550142",
  email: "hello@fortwellliving.com", // placeholder until the mailbox exists
  replyPromise: "We reply within one business day.",
  legalName: "Fortwell Living",
};

export const NAV = [
  { href: "#rooms", label: "Rooms" },
  { href: "#photos", label: "Photos" },
  { href: "#compare", label: "Compare" },
  { href: "#how", label: "How it works" },
  { href: "#partners", label: "Caseworkers" },
  { href: "#landlords", label: "Landlords" },
];

export type SampleRoom = {
  id: string;
  house: string;
  area: string;
  kind: "Private room" | "Private room, own bath" | "Shared room";
  weekly: number;
  moveInFee: number;
  deposit: number;
  available: string; // "Now" or a date
  near: { place: string; minutes: number }[];
  perks: string[];
  /** A picture for the card (in public/). */
  image?: string;
};

// SAMPLE rooms for the mockup. Real rooms, prices and dates will come from CoBunk.
export const SAMPLE_ROOMS: SampleRoom[] = [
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

export const WE_ARE = [
  "Furnished private rooms in shared, managed houses",
  "Weekly or monthly rent with bills included",
  "Written house rules and screening criteria, applied the same way to everyone",
];
export const WE_ARE_NOT = [
  "A care home: we don't provide medical care, medication help or personal care",
  "A treatment program",
  "A place that asks about your health or diagnoses",
];

export const FAQ = [
  { q: "What do I pay to move in?", a: "The first week's rent, a one-time move-in fee and a deposit. Every room shows the exact total before you ask. The deposit is refundable under the terms in your agreement; the move-in fee is not a deposit." },
  { q: "Can a program or my employer pay?", a: "Yes. Rent can come from you, an employer, or a program such as HUD-VASH or SSVF. We'll give the caseworker or employer the paperwork they need." },
  { q: "How long can I stay?", a: "As long as you like, week to week or month to month. Many residents stay for a 13-week contract; others stay a year or more." },
  { q: "Do you check backgrounds?", a: "We use written screening criteria and look at each application individually. A past record doesn't automatically rule you out. Ask us for the criteria before you apply." },
  { q: "Are the rooms furnished?", a: "Yes: bed, mattress, dresser, desk and lamp. Kitchens have cookware and the houses have laundry." },
  { q: "Can I see the room first?", a: "Yes. Tours are by appointment, in person or by video. We share the street address when the tour is booked." },
];

export const LANDLORD_POINTS = [
  { t: "Fixed rent, every month", d: "We lease the whole house and pay you the same amount on the same day, in writing, whether rooms are full or not." },
  { t: "We handle the residents", d: "Screening, rent, house rules and day-to-day repairs are ours. You get one contact and a monthly report." },
  { t: "Your house, cared for", d: "Regular inspections, cleaning on a schedule, and the house returned in the condition the lease says." },
];

// The photo tour. Put real photos in public/photos/ and set `src` (for example "/photos/maple-room2.jpg").
// Until a photo is added, its slot shows a labeled placeholder. Never use stock photos here: these must be our houses.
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

export type TourPhoto = { id: string; house: string; space: string; caption: string; src?: string; tall?: boolean };
export const PHOTO_TOUR: TourPhoto[] = [
  { id: "maple-front", house: "Maple House", space: "Front of the house", caption: "Street view, porch and parking", tall: true },
  { id: "maple-room2", house: "Maple House", space: "Bedroom, Room 2", caption: "Bed, dresser, desk, lamp and blackout curtains" },
  { id: "maple-kitchen", house: "Maple House", space: "Kitchen", caption: "Full shared kitchen with cookware" },
  { id: "oak-room1", house: "Oak Street House", space: "Bedroom, Room 1", caption: "Private room with its own bathroom", tall: true },
  { id: "oak-bath", house: "Oak Street House", space: "Bathroom", caption: "Cleaned on a schedule" },
  { id: "cedar-living", house: "Cedar House", space: "Living room", caption: "Shared space, quiet hours posted" },
  { id: "cedar-laundry", house: "Cedar House", space: "Laundry", caption: "In-house washer and dryer, no coins", tall: true },
];
