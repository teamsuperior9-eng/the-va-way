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
  open_date: "The house's opening date",
  phone: "Your company's phone number",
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

// ---------- documents ----------

export type StarterDoc = {
  key: string;
  group: "members" | "landlords";
  title: string;
  what: string;
  status: "ready" | "lawyer";
  signs: "one" | "both" | "none";
  body: string;
};

const BLANK = "__________";

export const STARTER_DOCS: StarterDoc[] = [
  {
    key: "member-application", group: "members", title: "Room application", status: "ready", signs: "one",
    what: "The same questions for every applicant: contact details, move-in date, income to cover the fee, references and consent to the checks you run.",
    body: `ROOM APPLICATION · {company}

Every applicant answers the same questions and is reviewed by the same written standards.

1. About you
Full legal name: ${BLANK}
Phone: ${BLANK}   Email: ${BLANK}
Current address: ${BLANK}
Date you'd like to move in: ${BLANK}

2. Paying the membership fee
Monthly fee for this room: {room_price}
Monthly income from all sources (any lawful source counts, including benefits and housing assistance): ${BLANK}
Source(s) of income: ${BLANK}

3. Where you've lived
Current or most recent housing provider and phone: ${BLANK}
How long you lived there: ${BLANK}
Previous housing provider and phone: ${BLANK}

4. References
Two people who know you and aren't related to you, with phone numbers:
1. ${BLANK}
2. ${BLANK}

5. Emergency contact
Name, relationship and phone: ${BLANK}

6. Consent
I agree that {company} may verify the information above and run the checks listed in its written screening standards, which I was given before applying. I understand the decision is based on those standards, and that I may ask for the reason if I'm not approved.

I need a reasonable accommodation in this process (optional; you don't need to explain why): ${BLANK}

Signature: ${BLANK}   Date: ${BLANK}`,
  },
  {
    key: "ending-notice", group: "members", title: "Notice that a membership will end", status: "lawyer", signs: "none",
    what: "Written notice to a member with the end date, the reason and the next steps. Notice periods and allowed reasons depend on your state.",
    body: `NOTICE THAT YOUR MEMBERSHIP WILL END

Date of this notice: ${BLANK}
To: ${BLANK}
Home: {house_address}

{company} is giving you written notice that your membership agreement for the home above ends on ${BLANK} (your last day in the home).

Reason (if your agreement or state law requires one): ${BLANK}

Before your last day:
1. Schedule your move-out inspection by calling {phone}.
2. Remove your belongings and return all keys.
3. Give us a forwarding address for your deposit and any itemized charges, which we'll send within the time your state requires.

If you believe this notice is wrong, contact us at {phone}. Nothing in this notice waives any right you have under the law.

For {company}: ${BLANK}   Title: ${BLANK}`,
  },
  {
    key: "parking-license", group: "members", title: "Parking or storage space agreement", status: "lawyer", signs: "both",
    what: "Rents a parking spot or storage space separately from the room, month to month.",
    body: `PARKING OR STORAGE SPACE AGREEMENT

Between {company} ("we") and ${BLANK} ("you").

1. The space. You may use ${BLANK} (describe the spot or storage area) at {house_address}.
2. Fee. ${BLANK} per month, due with your membership fee. This agreement is separate from your membership agreement.
3. Term. Month to month. Either of us may end it with ${BLANK} days' written notice. It also ends when your membership ends.
4. Use. Vehicle: make, model, color and plate: ${BLANK}. Keep the vehicle registered, insured and running. No repairs, fluids or stored items outside the vehicle. Storage: no flammable, perishable or illegal items.
5. Our responsibility. We aren't responsible for theft or damage to anything in the space unless caused by our negligence.
6. Removal. A vehicle or items left after this agreement ends may be removed only as your state and city allow, after the notice they require.

Your signature: ${BLANK}   Date: ${BLANK}
For {company}: ${BLANK}   Date: ${BLANK}`,
  },
  {
    key: "house-info-sheet", group: "members", title: "House info sheet", status: "ready", signs: "none",
    what: "One page for tours and move-in day: what's included, the price, how to apply and the main house rules. Hand it out or text it.",
    body: `{company} · {house_address}

THE ROOM
Monthly fee: {room_price}, month to month
Included: furnished room (bed, desk, dresser, linens), utilities, Wi-Fi, cleaning of shared areas

THE HOUSE
Shared kitchen, bathrooms and living space
Quiet hours, guest and chore rules are posted in the house and given to you before you sign

HOW TO APPLY
1. Tour the house (in person or by video).
2. Apply here: {application_link}. Everyone answers the same questions.
3. Once approved, sign your agreement, pay the first fee and deposit, and pick your move-in day.

Animals: pets aren't allowed in this house. Service and assistance animals are always welcome.
Questions? Call or text {phone}.
We follow fair housing laws. Everyone is welcome to apply.`,
  },
];
