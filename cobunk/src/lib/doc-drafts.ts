// Starting drafts for documents sent for e-signing. The team edits the text before sending, and
// the signer signs exactly what they see. These are plain starting points written for CoBunk, not
// legal advice: rules on room rentals, deposits, fees and background checks differ by state.

import type { AppState, House, Person } from "./types";
import { fmtMoney } from "./signing";
import { WEEKDAY } from "./money";
import { profileOf } from "./company-profile";

const BLANK = "__________";

function memberAccount(s: AppState, personId?: string) {
  if (!personId) return undefined;
  const mine = s.accounts.filter((a) => a.personId === personId).sort((a, b) => b.startOn.localeCompare(a.startOn));
  return mine.find((a) => !a.endOn) ?? mine[0];
}

function longDate(day?: string) {
  if (!day) return BLANK;
  const d = new Date(`${day}T12:00:00`);
  return Number.isNaN(d.getTime()) ? day : d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
}

function ordinal(n: number) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

/** The text to start from, filled in with what the records know. Blanks are left as lines. */
/** What to do with a draft before sending it, shown beside the text. */
export const DRAFT_HINT: Record<string, string> = {
  lease: "An outline only: paste the landlord's lease, or your own, in place of it.",
  inspection: "Fill in each line after the walk-through, before you send it.",
  application: "Fill in the term, rent and references.",
};

/** How many blanks (__________) are still in the text. */
export const blanksIn = (text: string) => (text.match(/_{4,}/g) ?? []).length;

export function docDraft(s: AppState, template: string, person?: Person, house?: House): string {
  const co = profileOf(s);
  const org = co.legalName;
  const who = person?.name ?? BLANK;
  const where = house ? `${house.address}, ${house.city}` : BLANK;
  const m = s.settings.money;
  const a = memberAccount(s, person?.id);
  const fee = a ? fmtMoney(a.amount) : BLANK;
  const every = !a ? "each month" : a.plan === "monthly" ? "each month" : a.plan === "weekly" ? "each week" : "every two weeks";
  const due = !a ? BLANK : a.plan === "monthly" ? `the ${ordinal(a.dueDay)} of each month` : `${a.plan === "weekly" ? "each" : "every other"} ${WEEKDAY[a.dueDay] ?? BLANK}`;
  const bed = house && a?.bedId ? house.rooms.find((r) => r.beds.some((b) => b.id === a.bedId)) : undefined;
  const room = bed ? bed.name : BLANK;

  switch (template) {
    case "membership":
      return [
        `MEMBERSHIP AGREEMENT (MONTH TO MONTH)`,
        `This agreement is between ${org} ("we") and ${who} ("you"). It lets you live in a furnished shared home as a member.`,
        `1. The home. You may use a bed in ${room} at ${where}, and share the kitchen, bathrooms and common areas with the other members. Your bed and room may be changed with 7 days' written notice, to a bed of the same kind and price.`,
        `2. Start date and term. Your membership starts on ${longDate(a?.startOn)} and continues month to month. You or we may end it with at least 30 days' written notice, or as your state's law requires.`,
        `3. Membership fee. Your fee is ${fee} ${every}, due on ${due}. It includes furniture, utilities, Wi-Fi and regular cleaning of shared areas.`,
        `4. Late and returned payments. A fee not paid within ${m.graceDays} days of its due date has a late fee of ${fmtMoney(m.lateFee)}. A returned or failed payment has a fee of ${fmtMoney(m.returnedFee)}. These are only charged where your state's law allows them.`,
        `5. Deposit. You pay a deposit of ${fmtMoney(s.settings.deposit)} before move-in. We return it, less any amounts you owe that we itemize in writing, within the time your state's law sets after you move out.`,
        `6. House rules. You agree to follow the house rules, which are part of this agreement. We may update them with 7 days' written notice.`,
        `7. Entry. We may enter shared areas at any time, and your room with 24 hours' notice for repairs, inspections or showings, or right away in an emergency.`,
        `8. Damage. You pay for damage you or your guests cause, beyond normal wear.`,
        `9. Ending early. If you break this agreement in a serious way (for example violence, threats, illegal activity or unpaid fees), we may end it as your state's law allows.`,
        `10. Notices. Notices may be sent by email, text or through the member app, to the contacts you give us.`,
        `This is the whole agreement between us. If any part can't be enforced, the rest still applies.`,
      ].join("\n\n");
    case "rules": {
      const rules = s.settings.houseRules.filter((r) => r.on);
      return [
        `HOUSE RULES`,
        `${org} · ${where}`,
        ...rules.map((r, i) => `${i + 1}. ${r.t}. ${r.d}`),
        `I've read these house rules and agree to follow them while I live here. I understand that breaking them can end my membership.`,
      ].join("\n\n");
    }
    case "inspection":
      return [
        `ROOM INSPECTION`,
        `Member: ${who}`,
        `Home: ${where}${bed ? ` · ${bed.name}` : ""}`,
        `Date: ${BLANK}    Move-in / Move-out (circle one)`,
        `Walls and ceiling: ${BLANK}`,
        `Floor or carpet: ${BLANK}`,
        `Windows, blinds and screens: ${BLANK}`,
        `Door and lock: ${BLANK}`,
        `Bed frame and mattress: ${BLANK}`,
        `Dresser, desk and chair: ${BLANK}`,
        `Lights and outlets: ${BLANK}`,
        `Smoke and carbon monoxide alarms: ${BLANK}`,
        `Keys given: ${BLANK}`,
        `Photos of the room were taken on this date and are kept with your file.`,
        `By signing, you agree this describes the room's condition on this date.`,
      ].join("\n\n");
    case "consent":
      return [
        `BACKGROUND CHECK DISCLOSURE AND AUTHORIZATION`,
        `${org} may get a consumer report about you (a background check) from a consumer reporting agency, to help decide on your membership application. It may include criminal records, eviction records and identity checks. It will not include your credit score unless we tell you separately.`,
        `We use written screening rules and apply them the same way to every applicant. If we decide not to offer you a bed because of something in the report, we'll tell you, give you the agency's name and contact details, and you can get a free copy of the report and dispute anything that's wrong.`,
        `I, ${who}, authorize ${org} to get a consumer report about me for my membership application.`,
      ].join("\n\n");
    case "application":
      return [
        `BUSINESS RENTAL APPLICATION`,
        `Applicant: ${org}`,
        `Contact: ${co.signerName}${co.phone ? `, ${co.phone}` : ""}`,
        `Property: ${where}`,
        `Use: furnished shared housing, rented by the room to adults, with a house manager and written house rules. We handle all repairs under ${fmtMoney(250)} and keep the home cleaned and inspected monthly.`,
        `Lease term wanted: ${BLANK} months, starting ${BLANK}`,
        `Monthly rent offered: ${house?.askingRent ? fmtMoney(house.askingRent) : BLANK}`,
        `Insurance: general liability of at least ${fmtMoney(1000000)}, with the owner named as additional insured.`,
        `References: ${BLANK}`,
        `By signing, the owner or their agent approves this application, subject to a signed lease.`,
      ].join("\n\n");
    case "lease":
      return [
        `COMPANY LEASE`,
        `Landlord: ${who}`,
        `Tenant: ${org}`,
        `Property: ${where}`,
        `Term: ${house?.lease ? `${longDate(house.lease.start)} to ${longDate(house.lease.end)}` : BLANK}`,
        `Rent: ${house?.lease ? fmtMoney(house.lease.rent) : BLANK} per month`,
        `Use: the tenant may rent rooms to individual members under written agreements, and is responsible for them.`,
      ].join("\n\n");
    case "permission":
      return [
        `PERMISSION TO RENT BY THE ROOM`,
        `I, ${who}, own or manage the property at ${where}.`,
        `I give ${org} permission to rent rooms in this property to individual adults, each under their own written agreement, during its lease with me and any renewal.`,
        `${org} is responsible for its members, for following the law where the property is, and for returning the property in the condition the lease requires.`,
      ].join("\n\n");
    default:
      return "";
  }
}
