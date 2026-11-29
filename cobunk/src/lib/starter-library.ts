// CoBunk's own starter library: documents and message snippets every company gets, written by
// CoBunk for the everyday jobs of running shared homes (tours, move-ins, rent, partners, owners).
// A company's own templates live in its own records; these are the built-in ones.
//
// Fair housing: every snippet speaks to everyone. No "only" for groups, no job or income-source
// rules, no health or disability questions, no guarantees, assistance animals always welcome,
// and urgency only when it's true. Texts are drafts a person sends, one at a time, to someone who
// reached out first or agreed to hear from you.
//
// Merge fields look like {first_name}. MERGE_FIELDS lists them; fillSnippet swaps them in.

import { LP_FILES } from "./launch-pack-data";

/** The Launch Pack's "Script to Cancel a Member Agreement", word for word. */
const CANCEL_NOTICE = LP_FILES.find((f) => f.id === "12")!.pieces![0];

/** script: words for a call, a voicemail, a tour or a DM. Nothing sends it. */
export type SnippetChannel = "email" | "text" | "script";
/** pack: the Launch Pack (launch-pack.ts). */
export type SnippetGroup = "members" | "leads" | "partners" | "owners" | "launch" | "listing" | "pack";

export type Snippet = {
  key: string;
  group: SnippetGroup;
  channel: SnippetChannel;
  title: string;
  /** When it's used, in a few words. */
  when: string;
  subject?: string;
  body: string;
};

export const MERGE_FIELDS: Record<string, string> = {
  first_name: "The person's first name",
  company: "Your company's name",
  sender_name: "The team member sending it",
  house_address: "The house's street address",
  house_area: "The house's neighborhood or city",
  room_price: "The room's monthly price",
  move_in_date: "The move-in date",
  tour_time: "The tour day and time",
  tour_link: "A link to the video tour",
  application_link: "A link to apply",
  rent_amount: "The amount due",
  due_date: "The date it's due",
  late_fee: "Your late fee",
  pay_link: "The link to pay in the member app",
  pay_via: "How the member pays: their own way (Cash App, Venmo…) or your rent link",
  open_date: "The house's opening date",
  phone: "Your company's phone number",
  chores: "The member's chores on the chore chart this week",
  clean_day: "The day this month's monthly cleaning is due by",
  house_lead: "The house lead's name",
  house_lead_phone: "The house lead's phone number",
  cleaning_fee: "The monthly cleaning supply fee",
};

const fill = (text: string, values: Record<string, string | undefined>) =>
  text.replace(/\{([a-z_]+)\}/g, (all, k: string) => (values[k] ? values[k]! : all));

/** Swaps merge fields for values; fields with no value stay as {field} so a person spots them. */
export function fillSnippet(s: Snippet, values: Record<string, string | undefined>) {
  return { subject: s.subject ? fill(s.subject, values) : undefined, body: fill(s.body, values) };
}

/** Merge fields a snippet uses, in order, once each. */
export function fieldsIn(s: Pick<Snippet, "subject" | "body">): string[] {
  const out: string[] = [];
  for (const m of `${s.subject ?? ""}\n${s.body}`.matchAll(/\{([a-z_]+)\}/g)) if (!out.includes(m[1])) out.push(m[1]);
  return out;
}

export const SNIPPETS: Snippet[] = [
  // ---------- members ----------
  {
    key: "move-in-confirm", group: "members", channel: "email", title: "Move-in confirmation", when: "A move-in date is set",
    subject: "You're all set for {move_in_date}",
    body: `Hi {first_name},

Your room at {house_address} is ready for you on {move_in_date}. A few things before you arrive:

- Bring your ID. We'll walk through the room together and note its condition, so your deposit is protected.
- Your first payment is {rent_amount}. You can pay in the member app: {pay_link}
- Bedding is fresh and the room is furnished. Bring anything that makes it feel like yours.
- We'll show you the house rules, where things go, and how to reach us.

If your plans change, just reply here or call {phone}.

See you soon,
{sender_name}, {company}`,
  },
  {
    key: "mid-month-check-in", group: "members", channel: "email", title: "Mid-month check-in", when: "The 15th of each month",
    subject: "Quick check-in from {company}",
    body: `Hi {first_name},

Checking in: how is everything at the house? If anything needs fixing, or something in the house isn't working for you, tell us now while it's small. You can reply here or put in a repair request in the member app.

Thanks for being part of the house,
{sender_name}`,
  },
  {
    key: "rent-reminder", group: "members", channel: "email", title: "Rent reminder", when: "A few days before rent is due",
    subject: "Rent of {rent_amount} is due {due_date}",
    body: `Hi {first_name},

A friendly reminder that {rent_amount} is due on {due_date}. Pay in the member app: {pay_link}

If something has come up and you need to talk about timing, reply before the due date and we'll work it out together.

Thank you,
{company}`,
  },
  {
    key: "late-rent", group: "members", channel: "email", title: "Rent is past due", when: "The day after rent was due",
    subject: "Your payment of {rent_amount} is past due",
    body: `Hi {first_name},

We haven't received your payment of {rent_amount}, which was due on {due_date}. Under your agreement a late fee of {late_fee} applies after the grace period. You can pay now in the member app: {pay_link}

If you're having trouble paying, please reply or call {phone} today. We'd much rather make a plan with you than let it build up.

{sender_name}, {company}`,
  },
  {
    key: "house-reminder", group: "members", channel: "email", title: "Shared spaces reminder", when: "When the house needs a nudge",
    subject: "A quick house reminder",
    body: `Hi everyone,

A few reminders to keep the house comfortable for all of us:

- Trash and recycling go out on collection day. Check the chore chart for this week's turn.
- Dishes washed and put away the same day.
- Quiet hours are in the house rules on the wall.
- Shared food and supplies stay in the shared spots.

Thanks for looking after the house and each other.
{company}`,
  },
  // ---------- cleaning (Chapter 6.3, cleaning.ts) ----------
  {
    key: "chores-week", group: "members", channel: "email", title: "This week's chores", when: "Each Monday, from the chore chart",
    subject: "Your chores this week",
    body: `Hi {first_name},

Your turn on the chore chart this week: {chores}.

The chart is on the fridge and in the member app. Each week the tasks move to the next person, so everyone takes a turn. The house gets cleaned every Saturday.

Thanks for doing your part,
{company}`,
  },
  {
    key: "chores-week-text", group: "members", channel: "text", title: "This week's chores (text)", when: "Each Monday, from the chore chart",
    body: `Hi {first_name}, it's {company}. Your turn on the chore chart this week: {chores}. The chart is in the member app too. Thanks!`,
  },
  {
    key: "monthly-clean", group: "members", channel: "email", title: "Monthly cleaning reminder", when: "A few days before the monthly cleaning",
    subject: "Monthly cleaning by {clean_day}",
    body: `Hi {first_name},

Once a month the whole house gets stripped and washed. This month that's by {clean_day}.

Please strip your bed and leave your white sheets and towels in the laundry, so everything can go in the washer together.

Thank you,
{company}`,
  },
  {
    key: "monthly-clean-text", group: "members", channel: "text", title: "Monthly cleaning reminder (text)", when: "A few days before the monthly cleaning",
    body: `Hi {first_name}, it's {company}. The monthly cleaning at {house_address} is by {clean_day}. Please strip your bed and leave your white sheets and towels in the laundry. Thanks!`,
  },
  {
    key: "house-lead-ask", group: "members", channel: "email", title: "Ask a member to be the house lead", when: "Choosing a house lead",
    subject: "Would you be the house lead?",
    body: `Hi {first_name},

Would you be the house lead at {house_address}? The house lead keeps an eye on the shared spaces, checks that the chores on the chore chart get done each week, and tells us when something needs attention. You don't clean for everyone; you help it stay in order.

The house lead gets a small discount as a thank-you. Reply and let us know, and we'll go over the details.

{sender_name}, {company}`,
  },
  {
    key: "house-lead-intro", group: "members", channel: "email", title: "Meet your house lead", when: "A house lead is chosen",
    subject: "Your house lead at {house_address}",
    body: `Hi {first_name},

{house_lead} is now the house lead at {house_address}. They check that the chores on the chore chart get done and that the shared spaces stay in order. Questions about chores or the shared spaces? Reach them at {house_lead_phone}.

For repairs and anything else, you can still reach us here or in the member app.

{company}`,
  },
  {
    key: "roommate-friction", group: "members", channel: "email", title: "Working through a roommate issue", when: "A member raises a conflict",
    subject: "Thanks for telling us",
    body: `Hi {first_name},

Thank you for letting us know. Most house issues settle quickly with a calm, direct conversation, so here's what usually works:

1. Talk privately, at a calm moment, about the specific thing (not the person).
2. Suggest one small change you'd both try for a week.
3. If it keeps happening, tell us. We'll talk with everyone involved and, if needed, update the house rules for all.

We're here if you want us to step in now.
{sender_name}`,
  },
  {
    key: "referral-ask", group: "members", channel: "email", title: "Ask a member for a referral", when: "A member has been in the house a month",
    subject: "Know someone looking for a room?",
    body: `Hi {first_name},

We're glad you're here. If you know someone looking for a clean, furnished room, we'd love to meet them. Send them our way, or share this link: {application_link}

Everyone applies the same way and goes through the same steps.

Thank you,
{company}`,
  },
  {
    key: "ending-membership", group: "members", channel: "email", title: "Notice that a membership will end", when: "Sent with the formal written notice",
    subject: "Your written notice from {company}",
    body: `Hi {first_name},

Attached is a written notice about your membership at {house_address}, with the date it ends and the reason. Please read it carefully.

If you have questions, or believe something in it is wrong, reply or call {phone}. We'll also go over move-out, the room inspection and your deposit before your last day.

{sender_name}, {company}`,
  },
  // The Launch Pack's cancellation notice says it "can also be sent to caseworkers": the same words, as the caseworker's copy.
  {
    key: "ending-membership-caseworker", group: "partners", channel: "email", title: "Copy of the notice for the caseworker", when: "The same day, if a caseworker placed the member",
    subject: CANCEL_NOTICE.subject ?? "", body: CANCEL_NOTICE.body,
  },
  {
    key: "member-application", group: "leads", channel: "email", title: "Your Member Application", when: "Right after a lead passes the three questions",
    subject: "Your Member Application from {company}",
    body: `Hi {first_name},

Here's the Member Application for {house_address}: {application_link}

It takes a few minutes on your phone, and everyone answers the same questions. If you'd like help filling it in, reply or call {phone}.

{sender_name}, {company}`,
  },
  {
    key: "member-application-text", group: "leads", channel: "text", title: "Member Application link (text)", when: "Right after a lead passes the three questions",
    body: `Hi {first_name}, here's the Member Application for {house_address}: {application_link} It takes a few minutes on your phone. Questions? Call {phone}.`,
  },
  {
    key: "member-application-caseworker", group: "partners", channel: "email", title: "Member Application for your client", when: "A caseworker has a client for a room",
    subject: "Member Application for your client",
    body: `Hi {first_name},

Here's our Member Application: {application_link}

You can fill it in with your client, or send them the link. Everyone answers the same questions. If you have any questions, reply or call {phone}.

{sender_name}, {company}`,
  },

  // ---------- leads ----------
  {
    key: "lead-reply", group: "leads", channel: "text", title: "First reply to someone asking about a room", when: "Someone asks if a room is available",
    body: `Hi {first_name}, thanks for reaching out! Yes, we have a furnished room at {house_area} for {room_price}/month, with utilities and Wi-Fi included. When are you hoping to move? I can send a short video tour.`,
  },
  {
    key: "video-tour", group: "leads", channel: "text", title: "Send the video tour", when: "They want to see the room",
    body: `Here's a 2-minute video tour of the room and the house: {tour_link}. If you like it, the next step is a quick in-person visit. What day works for you?`,
  },
  {
    key: "tour-confirm", group: "leads", channel: "email", title: "Tour confirmation", when: "A tour is booked",
    subject: "Your visit on {tour_time}",
    body: `Hi {first_name},

You're booked to see the house at {house_address} on {tour_time}. It takes about 15 minutes. You'll see the room, the kitchen, bathrooms and shared spaces, and we'll answer your questions.

What's included: furnished room, utilities, Wi-Fi, and cleaning of shared areas. The price is {room_price} a month.

Need a different time? Reply here or call {phone}.

{sender_name}, {company}`,
  },
  {
    key: "tour-today", group: "leads", channel: "text", title: "Tour today?", when: "A room opens and they asked to hear about openings",
    body: `Hi {first_name}, a room just opened at {house_area}. You'd asked us to let you know. I'm showing it today and tomorrow. Would you like a time?`,
  },
  {
    key: "tour-follow-up", group: "leads", channel: "text", title: "After the tour", when: "The day of the tour",
    body: `Thanks for coming by today, {first_name}! Any questions about the room or the house? If you'd like to move forward, here's the application: {application_link}`,
  },
  {
    key: "tour-no-reply", group: "leads", channel: "text", title: "Checking back after a tour", when: "Two days after a tour with no reply",
    body: `Hi {first_name}, just checking back on the room at {house_area}. No pressure either way. If the timing isn't right, tell me and I'll let you know about future openings.`,
  },
  {
    key: "honest-urgency", group: "leads", channel: "text", title: "When another applicant is close", when: "Only when it's true",
    body: `Hi {first_name}, a heads-up: another person has applied for the room at {house_area}. We review complete applications in the order they arrive. If you're still interested, here's the link: {application_link}`,
  },
  {
    key: "pets-policy", group: "leads", channel: "text", title: "Pet policy answer", when: "Someone asks about pets",
    body: `Thanks for asking! This house doesn't allow pets, because of the shared space. Service animals and assistance animals aren't pets, though, so they're always welcome. If you have one, just let us know and we'll talk through anything we need.`,
  },

  // ---------- partners ----------
  {
    key: "partner-intro", group: "partners", channel: "email", title: "Introduce yourself to a partner", when: "A caseworker or partner is added",
    subject: "Furnished rooms in {house_area}",
    body: `Hi {first_name},

I'm {sender_name} with {company}. We run furnished shared homes in {house_area}, with rooms at {room_price} a month, utilities and Wi-Fi included, and flexible move-in dates.

If people you work with are looking for housing, we'd be glad to be one of your options. Anyone can apply, and every applicant goes through the same steps. I'm happy to send a video tour or show you a house in person.

Thank you for the work you do,
{sender_name}
{company} · {phone}`,
  },
  {
    key: "partner-follow-up", group: "partners", channel: "email", title: "Partner follow-up", when: "No reply after four days",
    subject: "Following up from {company}",
    body: `Hi {first_name},

Following up on my note last week. If it helps, I can send a one-page overview of our homes, or stop by for ten minutes at a time that suits you.

{sender_name}`,
  },
  {
    key: "partner-thanks", group: "partners", channel: "email", title: "Thank a partner", when: "Someone they referred moves in (with that person's OK)",
    subject: "Thank you",
    body: `Hi {first_name},

A quick thank-you: someone you pointed our way has moved in and is settling in well. We appreciate you thinking of us.

{sender_name}, {company}`,
  },
  {
    key: "house-opening", group: "launch", channel: "email", title: "A new house is opening", when: "Two weeks before a house opens",
    subject: "New rooms opening {open_date} in {house_area}",
    body: `Hi {first_name},

We're opening a new furnished home in {house_area} on {open_date}. Rooms are {room_price} a month with utilities and Wi-Fi included.

Tours start this week. Anyone interested can apply here: {application_link}, and complete applications are reviewed in the order they arrive.

{sender_name}, {company}`,
  },
  {
    key: "house-open-now", group: "launch", channel: "email", title: "Open now", when: "Opening day",
    subject: "{house_area} rooms are open",
    body: `Hi {first_name},

Our new home in {house_area} is open, and rooms are available now. If you know someone who's looking, the application is here: {application_link}. I'm also happy to show the house in person.

{sender_name}, {company}`,
  },
  {
    key: "still-open", group: "launch", channel: "email", title: "Rooms still open", when: "A week after opening, if rooms are empty",
    subject: "Still a few rooms in {house_area}",
    body: `Hi {first_name},

A short update: we still have rooms open in {house_area}, available right away. If anyone you know is looking, I'd be glad to help them.

{sender_name}, {company}`,
  },

  // ---------- owners ----------
  {
    key: "owner-first-touch", group: "owners", channel: "email", title: "First note to a house owner", when: "You found a house that might fit",
    subject: "Your house on {house_address}",
    body: `Hi {first_name},

I'm {sender_name} with {company}. We lease whole houses on longer terms and run them as furnished shared homes. We take care of the residents, upkeep and day-to-day management, and you have one company as your tenant.

Would you be open to a short call about your house on {house_address}?

{sender_name}
{company} · {phone}`,
  },
  {
    key: "owner-new-to-co-living", group: "owners", channel: "email", title: "For an owner new to shared housing", when: "An owner asks how it works",
    subject: "How we'd run your house",
    body: `Hi {first_name},

Good question. Here's how it works with us:

- {company} signs the lease and is your tenant. Rent comes to you from us each month.
- We furnish the rooms, screen every applicant the same way, and each member signs an agreement with us.
- We handle upkeep, cleaning of shared areas and member questions, and we inspect the house regularly.
- We carry our own insurance, and we'll talk with you and your insurer about what your policy needs.

Every house and city is different, so we check the local rules for shared housing before we sign. I'm happy to walk through any of it on a call.

{sender_name}`,
  },

  // ---------- listing ----------
  {
    key: "listing-base", group: "listing", channel: "text", title: "Room listing", when: "Posting a room",
    body: `Furnished room in {house_area}, {room_price}/month

Move-in ready: bed, desk, dresser and fresh linens. Utilities, Wi-Fi and cleaning of shared areas included. Shared kitchen and living space, quiet hours, and month-to-month terms.

Tours this week. Apply: {application_link}

Everyone is welcome to apply. We follow fair housing laws.`,
  },
  {
    key: "listing-travelers", group: "listing", channel: "text", title: "Room listing for people on short work assignments", when: "Posting near hospitals or airports",
    body: `Furnished room near {house_area}: {room_price}/month, month to month

Good for anyone on a short work assignment or a rotating schedule: move-in ready, quiet hours, fast Wi-Fi, utilities included, and flexible start dates.

Apply: {application_link}

Everyone is welcome to apply. We follow fair housing laws.`,
  },
];
