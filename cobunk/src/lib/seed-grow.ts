// Stage 4 sample data for Sunrise Co-Living: campaigns with people part-way through them,
// and posts the Facebook finder found. Everything is made up. Dates are fixed around Nov 26, 2026.

import type { AppState, Campaign, CampaignStep, Enrollment, FbPost, Message } from "./types";

const at = (day: string, hm = "15:00") => new Date(`${day}T${hm}:00`).toISOString();
const step = (id: string, day: number, kind: CampaignStep["kind"], body: string, subject?: string): CampaignStep => ({ id, day, kind, body, subject });

type Grow = Pick<AppState, "campaigns" | "enrollments" | "posts" | "messages">;

/** Builds the stage 4 records. `messages` comes back with campaign emails tagged and a few added. */
export function growSeed(org: string, base: Message[]): Grow {
  const camp = (id: string, name: string, audience: Campaign["audience"], status: Campaign["status"], steps: CampaignStep[]): Campaign => ({ id, orgId: org, name, audience, status, steps, createdAt: at("2026-10-01") });

  const campaigns: Campaign[] = [
    camp("camp-landlord", "Landlord intro (after a call)", "landlords", "running", [
      step("ll1", 0, "email", "Thanks for talking with me today, {first name}. Here's a one-page overview of how our company lease works: we lease the whole house for 12 or 24 months, pay rent on time every month, and handle cleaning and small repairs.", "Your house on {street}: next steps"),
      step("ll2", 2, "email", "Quick follow-up, {first name}: we pay on time every month and handle cleaning and small repairs. Would a 15-minute walk-through work this week?", "Following up on {street}"),
      step("ll3", 5, "task", "Call {first name} back about {street}."),
      step("ll4", 8, "email", "Last note from me, {first name}. If the timing isn't right, do you have another property coming up? I'd be glad to hear about it.", "One last note"),
    ]),
    camp("camp-caseworker", "Caseworker introduction", "caseworkers", "running", [
      step("cw1", 0, "email", "Hi {first name}, I'm {my name} with {company}. We run furnished shared homes with house rules and a house manager, and we have {open beds} beds open now. Can I send you our one-page sheet?", "Furnished rooms for your clients"),
      step("cw2", 4, "email", "Hi {first name}, following up: we can usually move a client in within a week of an approved application. Who's the best person to send referrals to?", "Following up: open beds"),
      step("cw3", 9, "task", "Call {first name} about referrals."),
    ]),
    camp("camp-docs", "Applicant: documents reminder", "applicants", "running", [
      step("ad1", 0, "email", "Hi {first name}, to keep your spot on the waitlist please send a photo ID and proof of income (pay stubs, a benefits letter or an award letter all count the same).", "Your application: two documents"),
      step("ad2", 3, "text", "Hi {first name}, it's {my name} from {company}. Just a reminder about your ID and proof of income. Reply here with any questions."),
    ]),
    camp("camp-beds", "New beds available", "caseworkers", "draft", [
      step("nb1", 0, "email", "Hi {first name}, we have {open beds} beds opening this month at {company}: furnished, utilities and Wi-Fi included, near the bus line. Send me anyone who's ready.", "Beds opening this month"),
    ]),
  ];

  const enr = (id: string, campaignId: string, personId: string, startedOn: string, stepIdx: number, status: Enrollment["status"], sent: number, nextOn?: string): Enrollment => ({ id, orgId: org, campaignId, personId, startedOn, step: stepIdx, nextOn, status, sent, createdAt: at(startedOn) });
  const enrollments: Enrollment[] = [
    enr("enr-paul", "camp-landlord", "p-paul", "2026-11-22", 1, "replied", 1),
    enr("enr-omar", "camp-landlord", "p-omar", "2026-11-25", 1, "active", 1, "2026-11-27"),
    enr("enr-steve", "camp-landlord", "p-steve", "2026-11-26", 0, "active", 0, "2026-11-26"),
    enr("enr-alvarez", "camp-caseworker", "p-alvarez", "2026-11-12", 2, "replied", 2),
    enr("enr-shah", "camp-caseworker", "p-shah", "2026-11-24", 1, "active", 1, "2026-11-28"),
    enr("enr-ortiz", "camp-caseworker", "p-ortiz", "2026-11-24", 0, "active", 0, "2026-11-24"),
    enr("enr-sam", "camp-docs", "p-sam", "2026-11-24", 1, "active", 1, "2026-11-27"),
    enr("enr-tanya", "camp-docs", "p-tanya", "2026-11-18", 2, "done", 2),
  ];

  const sent = (id: string, personId: string, campaignId: string, day: string, subject: string | undefined, body: string, channel: Message["channel"] = "email"): Message => ({ id, orgId: org, personId, channel, dir: "out", at: at(day, "09:00"), subject, body, read: true, via: "copied", campaignId });
  const messages: Message[] = [
    // The first landlord email to Paul was step 1 of the landlord intro.
    ...base.map((m) => (m.id === "m1" ? { ...m, campaignId: "camp-landlord" } : m)),
    sent("cm1", "p-omar", "camp-landlord", "2026-11-25", "Your house on Hickory Pl: next steps", "Thanks for talking with me today, Omar. Here's a one-page overview of how our company lease works…"),
    sent("cm2", "p-alvarez", "camp-caseworker", "2026-11-12", "Furnished rooms for your clients", "Hi Ms. Alvarez, I'm Alex with Sunrise Co-Living. We run furnished shared homes…"),
    sent("cm3", "p-alvarez", "camp-caseworker", "2026-11-16", "Following up: open beds", "Following up: we can usually move a client in within a week…"),
    sent("cm4", "p-shah", "camp-caseworker", "2026-11-24", "Furnished rooms for your clients", "Hi P. Shah, I'm Alex with Sunrise Co-Living. We run furnished shared homes…"),
    sent("cm5", "p-sam", "camp-docs", "2026-11-24", "Your application: two documents", "Hi Sam, to keep your spot on the waitlist please send a photo ID and proof of income…"),
    sent("cm6", "p-tanya", "camp-docs", "2026-11-18", "Your application: two documents", "Hi Tanya, to keep your spot on the waitlist please send a photo ID and proof of income…"),
    sent("cm7", "p-tanya", "camp-docs", "2026-11-21", undefined, "Hi Tanya, it's Alex from Sunrise Co-Living. Just a reminder about your ID and proof of income.", "text"),
  ];

  const post = (p: Omit<FbPost, "orgId" | "sample">): FbPost => ({ ...p, orgId: org, sample: true });
  const posts: FbPost[] = [
    post({ id: "post-1", where: "Westgate Homes for Rent", area: "Westgate", foundOn: "2026-11-26", title: "5 bed house near the VA hospital", author: "Carol N.", who: "owner", bedrooms: 5, bathrooms: 2, rent: 2100, status: "new",
      text: "5 bedroom 2 bath for rent. It's my late mom's house, I'd rather rent it than sell. Big yard, basement, close to the VA hospital. $2,100. Message me.",
      draft: "Hi Carol, I saw your 5-bedroom near the VA hospital. I'm sorry about your mom. I'm not an agent. I run Sunrise Co-Living, a local housing company, and we'd lease the whole home on a 12-month company lease, with rent on time every month and upkeep handled. Could I see it this week?" }),
    post({ id: "post-2", where: "Marketplace", area: "Riverside", foundOn: "2026-11-24", title: "3 bed house for rent", author: "Dale P.", who: "owner", bedrooms: 3, bathrooms: 1, rent: 1700, phone: "(555) 010-0142", status: "messaged",
      text: "Owner renting directly. 1,150 sq ft, fenced yard, washer/dryer. Available Jan 1. No agents please. Call (555) 010-0142.",
      draft: "Hi Dale, I saw your 3-bedroom in Riverside. I'm not an agent. I run Sunrise Co-Living, a local housing company, and we'd lease the whole home on a 12-month company lease, with rent on time every month and upkeep handled. Is it still available?" }),
    post({ id: "post-3", where: "Marketplace", area: "Eastside", foundOn: "2026-11-26", title: "4 bed 2 bath, no agents", author: "Frank T.", who: "owner", bedrooms: 4, bathrooms: 2, rent: 1850, status: "new",
      text: "4 bed 2 bath house, no agents, owner managed. New carpet, 2 car garage. $1,850.",
      draft: "Hi Frank, I saw your 4-bedroom in Eastside. I'm not an agent. I run Sunrise Co-Living, a local housing company, and we'd lease the whole home on a 12-month company lease, with rent on time every month and upkeep handled. Is it still available? Could I see it this week?" }),
    post({ id: "post-4", where: "Northside Community Board", area: "Northside", foundOn: "2026-11-25", title: "3BR ranch with garage", author: "Irene W.", who: "owner", bedrooms: 3, bathrooms: 1.5, rent: 1450, status: "new",
      text: "I am the owner. 3BR ranch, garage, quiet street. $1,450 a month.",
      draft: "Hi Irene, I saw your 3-bedroom in Northside. I'm not an agent. I run Sunrise Co-Living, a local housing company, and we'd lease the whole home on a 12-month company lease, with rent on time every month and upkeep handled. Is it still available? Could I see it this week?" }),
    post({ id: "post-5", where: "Marketplace", area: "Riverside", foundOn: "2026-11-26", title: "Duplex, both units", author: "Lakeside Property Management", who: "agent", bedrooms: 6, rent: 2400, status: "new",
      text: "Duplex available, both units, 6 bedrooms total. Call our leasing office to schedule a showing. $2,400.",
      draft: "Hi, I saw the 6-bedroom in Riverside. I run Sunrise Co-Living, a local housing company. Would the owner consider a 12-month company lease, with rent paid on time every month and upkeep handled?" }),
    post({ id: "post-6", where: "Westgate Homes for Rent", area: "Westgate", foundOn: "2026-11-26", title: "Room for rent", author: "Nina S.", who: "not_house", rent: 650, status: "skipped",
      text: "Renting one room in my house, $650, utilities included." }),
  ];

  return { campaigns, enrollments, posts, messages };
}
