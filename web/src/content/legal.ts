// Fortwell Living's privacy policy and terms of service. Plain words on purpose: people read these.
// A paragraph is a string; a list is a string[]. Keep fair-housing language in step with the site:
// no "only" for any group, no guarantees, nothing about health or disability beyond accommodations.

import { BRAND } from "./site";

export type LegalBlock = string | string[];
export type LegalSection = { h: string; body: LegalBlock[] };
export type LegalDoc = { title: string; updated: string; intro: string; sections: LegalSection[] };

const UPDATED = "November 28, 2026";
const CONTACT = `${BRAND.legalName}, ${BRAND.email}, ${BRAND.phone}`;

export const PRIVACY: LegalDoc = {
  title: "Privacy Policy",
  updated: UPDATED,
  intro: `This policy explains what ${BRAND.legalName} ("Fortwell", "we", "us") collects when you visit ${BRAND.domain}, contact us, rent a room from us, refer someone to us or talk to us about your house, and what we do with it. We collect what we need to answer you and to run our houses, and we don't sell your information.`,
  sections: [
    {
      h: "What we collect",
      body: [
        "What you tell us. When you use the contact form, call, text or email us, we get what you choose to share:",
        [
          "your name, email address and phone number;",
          "whether you're looking for a room, referring someone as a caseworker, a landlord or homeowner, or something else;",
          "when you'd like to move in, the city your house is in, and your message;",
          "whether you said yes to text messages.",
        ],
        "When you rent with us. To apply, sign a lease and live in one of our houses, we collect what renting requires: who you are, how to reach you, an emergency contact, how you'll pay rent (for example, a job, benefits or a housing program), the room and dates, your lease and payment history, and repair requests. If we check identity, income or rental history, we tell you first and ask for your permission where the law requires it.",
        "From caseworkers and programs. A caseworker or housing program may send us a referral for someone they work with: usually a first name and last initial, a phone number, when they need a room and how rent will be paid. Caseworkers must have their client's permission before sending it.",
        "From landlords and homeowners. If you talk to us about renting or managing your house, we keep your contact details, the address and details of the house, and our conversations.",
        "Automatically. Like any website, the servers that host this site keep short-lived technical logs (IP address, browser type, the page requested and the time) to keep the site running and secure. We don't use advertising cookies, tracking pixels or third-party analytics on this site.",
      ],
    },
    {
      h: "What we don't ask for",
      body: [
        "Our resident application asks some optional questions about health history, household and background. You can leave any of them blank. We use the answers only to review your application and keep them private. Please don't put health details in the contact form. If you ask us for a reasonable accommodation, we'll ask for what's needed to provide it and nothing more, and we keep it private.",
      ],
    },
    {
      h: "How we use it",
      body: [
        [
          "to answer you, book tours and tell you about rooms you asked about;",
          "to process applications, prepare leases, collect rent and handle repairs;",
          "to work with the caseworker or program you or your client chose to involve;",
          "to talk with landlords and homeowners about their houses;",
          "to keep our houses, residents and website safe, and to prevent fraud;",
          "to meet legal, tax and accounting duties, and to enforce our agreements.",
        ],
      ],
    },
    {
      h: "Text messages",
      body: [
        "We text you only if you said yes, for example by ticking the box on our contact form or by texting us first. Texts are about your inquiry, tours, your room, rent and repairs. Message frequency varies. Message and data rates may apply. Reply STOP to stop at any time, or HELP for help. Saying yes to texts is never a condition of renting.",
        "We do not share your mobile number or your text-messaging consent with third parties or affiliates for their marketing or promotional purposes. Text-messaging opt-in data and consent are not shared with any third parties, except the service providers that deliver our messages for us.",
      ],
    },
    {
      h: "Who we share it with",
      body: [
        "We don't sell your personal information, and we don't share it for targeted advertising. We share it only:",
        [
          "with service providers that work for us under contract: CoBunk, the software we use to keep our records and run our contact form; Google Cloud and Firebase, which host our websites and data; Stripe, which processes rent payments (we never see or store full card numbers); and the companies that deliver our email, calls and texts;",
          "with the caseworker or housing program you or your client involved, about your housing search or tenancy;",
          "with the owner of the house you live in, where we manage it for them, about your tenancy;",
          "when the law requires it, to protect someone's safety, or to defend our legal rights;",
          "with a buyer or successor if our business is sold or reorganized, under this same policy.",
        ],
      ],
    },
    {
      h: "How long we keep it",
      body: [
        "We keep inquiries for up to two years after we last hear from you, unless you ask us to delete them sooner. We keep lease, payment and tax records for as long as the law requires us to (usually several years after a tenancy ends). Technical logs are kept for a short time.",
      ],
    },
    {
      h: "Keeping it safe",
      body: [
        "Your information is stored with reputable providers, sent over encrypted connections and seen only by the people who need it to do their job. No system is perfectly secure, so if something ever goes wrong we'll tell you as the law requires.",
      ],
    },
    {
      h: "Your choices",
      body: [
        "Wherever you live, you can ask us to show you what we have about you, correct it, or delete it (unless we must keep it, for example for an active lease or tax records). You can stop texts by replying STOP and stop emails by asking us. Contact us using the details below, and we'll reply within 30 days.",
      ],
    },
    {
      h: "Children",
      body: ["This site is meant for adults. We don't knowingly collect information from children under 13. If you think a child has sent us information, contact us and we'll delete it."],
    },
    {
      h: "Changes",
      body: ["If we change this policy, we'll post the new version here with a new date. If a change is significant, we'll also tell current residents directly."],
    },
    {
      h: "Contact us",
      body: [`Questions or requests: ${CONTACT}.`],
    },
  ],
};

export const TERMS: LegalDoc = {
  title: "Terms of Service",
  updated: UPDATED,
  intro: `These terms cover your use of ${BRAND.domain} and our contact form. They're an agreement between you and ${BRAND.legalName} ("Fortwell", "we", "us"). By using the site, you agree to them. Renting a room is covered by your written lease, not by these terms.`,
  sections: [
    {
      h: "What this site is",
      body: [
        "This site describes our furnished rooms, how renting with us works, and how caseworkers and landlords can work with us. It's for information. Nothing on it is an offer to rent, a lease, or a promise that a particular room will be available.",
      ],
    },
    {
      h: "Rooms, prices and availability",
      body: [
        "Rooms marked “Sample” show the kind of room and price we offer, not a specific room that's open today. Photos show the kind of furnishings and space we provide and may not be the exact room you'd rent. Prices, what's included, move-in dates and availability can change until they're confirmed in writing. Your signed lease sets the actual room, rent, deposit, dates and house rules, and it controls if anything here differs.",
      ],
    },
    {
      h: "Equal housing",
      body: [
        "We rent without regard to race, color, religion, sex, disability, familial status, national origin, or any other status protected by law, and we accept lawful sources of income. Every applicant is reviewed against the same written criteria. If you need a reasonable accommodation to apply or to live with us, ask us.",
      ],
    },
    {
      h: "Using the contact form",
      body: [
        "Please give accurate contact details and keep messages respectful. Don't send anyone else's information without their permission. Caseworkers: send a client's details only with that client's permission. Don't use the form to send ads, spam or harmful content. We reply within one business day where we can, but we can't promise a reply time.",
      ],
    },
    {
      h: "Text messages",
      body: [
        "If you say yes to texts, we'll text you about your inquiry, tours, your room, rent and repairs. Message frequency varies. Message and data rates may apply. Reply STOP to opt out or HELP for help. Carriers aren't liable for delayed or undelivered messages. Saying yes is never a condition of renting. See our Privacy Policy for how we handle your number.",
      ],
    },
    {
      h: "Landlords and homeowners",
      body: [
        "The landlord estimate on this site is a rough guide based on the numbers you choose. It isn't an offer, an appraisal or a promise of income. Any arrangement between us is set out in a signed written agreement.",
      ],
    },
    {
      h: "Our content",
      body: [
        `The site's words, design, logo and images belong to ${BRAND.legalName} or are used with permission. You may view and share pages for personal, non-commercial use. Please don't copy, scrape or reuse them otherwise without asking us.`,
      ],
    },
    {
      h: "Other sites",
      body: ["Links to other sites and services (for example a caseworker's program or a payment page) are there to help you. We don't control those sites, and their own terms and policies apply."],
    },
    {
      h: "No warranties",
      body: [
        "We work hard to keep this site accurate and available, but it's provided “as is” and “as available”. To the extent the law allows, we make no warranties about the site, including that it will always be available, error-free or up to date.",
      ],
    },
    {
      h: "Limits on liability",
      body: [
        `To the extent the law allows, ${BRAND.legalName} isn't liable for indirect, incidental or consequential losses from using this site. Our total liability for any claim about the site is limited to $100. These limits don't apply to your rights under a lease or to anything the law doesn't allow us to limit.`,
      ],
    },
    {
      h: "Law and disputes",
      body: [
        "These terms are governed by the laws of the State of North Carolina, without regard to its conflict-of-law rules. If we have a disagreement, let's try to settle it by talking first. Any case that goes to court will be heard in the state or federal courts in Mecklenburg County, North Carolina, unless the law requires otherwise.",
      ],
    },
    {
      h: "Changes",
      body: ["We may update these terms. The new version takes effect when it's posted here with a new date."],
    },
    {
      h: "Contact us",
      body: [`${CONTACT}.`],
    },
  ],
};
