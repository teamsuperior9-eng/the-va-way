// Ready-made emails. You read and edit each one before it's sent. Pure functions with tests.

import type { AppState, Person, Placement } from "./types";
import { placementLabel } from "./placement-steps";

/** What to call someone in a greeting: "Kim", or "Ms. Alvarez" when the record starts with a title. */
export function callName(p?: Person) {
  const words = p?.name.trim().split(/\s+/) ?? [];
  if (!words.length || !words[0]) return "there";
  return /^(mr|ms|mrs|mx|dr|rev)\.?$/i.test(words[0]) && words.length > 1 ? `${words[0]} ${words[words.length - 1]}` : words[0];
}
const first = callName;
/** "Marcus T.": enough for a caseworker to know who, without a full name in an email subject. */
const short = (p: Person) => {
  const [a, ...rest] = p.name.split(" ");
  const last = rest.pop();
  return last ? `${a} ${last[0]}.` : a;
};

/** An update for the caseworker who referred someone, from where their application is now. */
export function caseworkerUpdate(s: AppState, p: Placement, person: Person, caseworker: Person): { subject: string; text: string } {
  const who = first(person);
  const missing = [!p.checks.id && "a photo ID", !p.checks.income && "proof of income", !p.checks.consent && "the signed background check consent"].filter(Boolean) as string[];
  const label = placementLabel(p).text;
  const news =
    p.status === "moved_in" ? `Good news: ${who} has moved in. Their house manager is in touch with them.`
    : p.status === "declined" ? `We weren't able to approve ${who} for a bed this time. Give me a call and we can talk about other options.`
    : p.status === "withdrawn" ? `${who} has withdrawn from our waitlist. If that's a surprise, let me know.`
    : label === "Documents needed" && missing.length ? `We still need ${missing.join(", ").replace(/, ([^,]*)$/, " and $1")} from ${who}. Anything you can do to help would speed things up.`
    : label === "Screening" ? `${who}'s application is in screening now. I'll let you know as soon as we have an answer.`
    : label === "Approved" || label === "Moving in" ? `${who} is approved. Next we're setting the move-in date.`
    : `We got your referral for ${who} and we'll be in touch with them soon.`;
  return {
    subject: `Update on ${short(person)} from ${s.org.name}`,
    text: `Hi ${first(caseworker)},\n\n${news}\n\nReply or call with any questions.\n\n${s.org.name}`,
  };
}

/** Asks an applicant for their proof of income. */
export function incomeReminder(s: AppState, person: Person) {
  return {
    subject: "Your proof of income",
    text: `Hi ${first(person)}, this is ${s.org.name}. To keep your spot on the waitlist, please send a photo of your proof of income (a pay stub or benefits letter). Thank you!`,
  };
}
