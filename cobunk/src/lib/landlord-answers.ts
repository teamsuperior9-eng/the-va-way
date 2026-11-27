// What owners ask on the first call, and a plain, honest answer to each. Shown beside every lead
// (Leads → a lead → Landlord answers). Say it in your own words; never promise what you can't do.

export type LandlordAnswer = { q: string; a: string };

export const LANDLORD_ANSWERS: LandlordAnswer[] = [
  { q: "Why would I rent to you instead of a family?", a: "We sign a multi-year company lease and pay the full rent every month, whether every room is filled or not. You get one tenant, one payment and one person to call." },
  { q: "Who would live in the house?", a: "Working adults, veterans and people placed by agencies we work with. Everyone is screened by the same written rules, signs a membership agreement and follows posted house rules." },
  { q: "Won't more people mean more wear and tear?", a: "We furnish the rooms, a house manager checks the house every week, and we fix small things before they become big ones. We return the house in the condition we got it, apart from normal wear, and that's in the lease." },
  { q: "Is renting by the room even allowed here?", a: "We check the city and county rules before we sign: zoning, occupancy limits and any permits. If it isn't allowed, we won't do it, and we'll tell you why." },
  { q: "What about my insurance?", a: "We carry our own liability insurance and add you as an additional insured. Your policy may need to change for a long-term tenant; we'll tell you what to ask your agent." },
  { q: "How do I know you'll pay on time?", a: "Rent comes from the company, not from each resident, on the same day every month. We can set up automatic payments and share references from other owners." },
  { q: "What if a resident stops paying?", a: "That's our problem, not yours. Your rent comes from us either way, and we handle the resident under our own agreement with them." },
  { q: "I don't want strangers in my house.", a: "That's fair. Nobody moves in without screening, a signed agreement and the house rules. You'll know who to call, and we'll keep the house in order." },
  { q: "Who handles repairs?", a: "We handle the day-to-day ones up to an amount we agree in the lease. Big items like the roof or the furnace stay with you, and we'll tell you as soon as we see a problem." },
  { q: "Can I still inspect the house?", a: "Yes. Give us notice and come by. We also do our own inspections and can send you photos and a short report." },
  { q: "How long do you want it for?", a: "Usually one to five years, with the option to renew. Longer terms mean steadier rent for you and fewer turnovers." },
  { q: "Will you change the house?", a: "No structural changes. We furnish the rooms and may add locks on bedroom doors, only with your written OK, and we take them out when we leave if you'd like." },
  { q: "Will you sublet without telling me?", a: "Renting rooms is the whole plan, so it goes in the lease in writing before we sign: a room-rental permission you approve. Nothing is hidden." },
  { q: "There's an HOA. Will that be a problem?", a: "It might be. We read the HOA rules before we sign, and if they don't allow it, we'll walk away rather than put you in a bad spot." },
  { q: "What's the catch? Why pay full rent?", a: "We earn the difference by renting rooms and doing the work of managing them. You get full rent with less work; we take on the vacancies and the day-to-day." },
  { q: "Can I talk to owners you already rent from?", a: "Yes. We'll put you in touch, and you can see our company details and insurance before anything is signed." },
  { q: "I'd rather sell than rent.", a: "We can talk about that too. We can make an offer to buy, including over time with seller financing, so you get monthly income without being a landlord." },
  { q: "I need more rent than that.", a: "Let's look at the numbers together. A longer term, guaranteed payments and us handling small repairs are often worth more than a higher number for one year." },
];
