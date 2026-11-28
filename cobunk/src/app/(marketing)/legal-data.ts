// CoBunk's privacy policy and terms of service, shown at /privacy and /terms on the public site.
// CoBunk is run by Fortwell Living, LLC (North Carolina). A paragraph is a string; a list is a string[].
// Keep these in step with what the product does: functions/src (Stripe, Resend, RentCast), plans.ts
// (trial length and prices), and the "records stay readable, nothing is deleted" rule in firestore.rules.

import { PLANS, TRIAL_DAYS } from "../../../functions/src/plans";

export type LegalBlock = string | string[];
export type LegalSection = { h: string; body: LegalBlock[] };
export type LegalDoc = { title: string; updated: string; intro: string; sections: LegalSection[] };

const COMPANY = "Fortwell Living, LLC";
const EMAIL = "support@cobunk.com";
const UPDATED = "November 28, 2026";
const prices = PLANS.map((p) => `${p.name} $${p.price} a month (${p.blurb.toLowerCase()})`).join(", ");

export const PRIVACY: LegalDoc = {
  title: "Privacy Policy",
  updated: UPDATED,
  intro: `CoBunk is software for companies that rent homes by the room. It is run by ${COMPANY} ("CoBunk", "we", "us"). This policy explains what we collect through cobunk.com and the CoBunk app, what we do with it, and who we share it with. We don't sell personal information, and we don't use anyone's information for advertising.`,
  sections: [
    {
      h: "Two kinds of information",
      body: [
        "Account information is about the companies that use CoBunk and the people on their teams: who signed up, who signs in, and how the company pays us. We decide how this is used, and this policy covers it.",
        "Customer data is everything a company puts into CoBunk to run its homes: its houses, residents, applicants, caseworkers, landlords and owner leads, messages, documents, payments and website form submissions. That company decides what goes in and how it's used. We hold and process it for them, on their instructions, to provide the service. If you're a resident, applicant, caseworker or landlord in a company's records, that company is responsible for your information. Contact them first; we'll help them answer you.",
      ],
    },
    {
      h: "What we collect",
      body: [
        [
          "Account details: name, email address, company name, team role and sign-in information (including your Google account name and email if you sign in with Google).",
          "Billing: your plan and subscription status. Card payments go straight to Stripe; we never see or store full card numbers.",
          "What you put in: the customer data described above, including files and photos you upload and documents you send for signature.",
          "Usage and technical data: sign-in times, actions that keep records in sync, error reports, and the short-lived server logs every website keeps (IP address, browser and pages requested), used to run and secure the service.",
          "Local storage: the app stores small settings on your device, such as which company you last opened, so you stay signed in and land in the right place. We don't use advertising cookies, tracking pixels or third-party analytics.",
        ],
      ],
    },
    {
      h: "How we use it",
      body: [
        [
          "to provide the app: store records, keep every team member's screen in sync, send the emails and texts you write, take rent through your own Stripe account and collect signatures;",
          "to bill for subscriptions and tell you about your account;",
          "to answer support requests;",
          "to keep the service secure, prevent abuse and fix problems;",
          "to meet legal duties and enforce our terms.",
        ],
        "We don't sell customer data, use it for advertising, or look at it except to provide the service, to help when you ask, or when the law requires it.",
      ],
    },
    {
      h: "Each company's data is kept apart",
      body: [
        "Every company's records are stored separately, and our database rules check on every request that a person belongs to the company they're reading. Residents and caseworkers see only their own page. A company never sees another company's records.",
      ],
    },
    {
      h: "Services we use",
      body: [
        "We use these providers to run CoBunk. Each gets only what it needs and works under its own privacy and security terms:",
        [
          "Google Cloud and Firebase: hosting, sign-in, database and file storage (United States).",
          "Stripe: our subscription billing, and rent payments through each company's own connected Stripe account.",
          "Resend: delivering the emails CoBunk sends for you.",
          "RentCast: rental listings and public-record property and owner details, when you search for houses or look up an owner.",
          "Twilio: phone calls and texts, if a company turns them on.",
        ],
      ],
    },
    {
      h: "Text messages",
      body: [
        "Texts sent through CoBunk go only to people who said yes to texts, and CoBunk doesn't send cold automated texts. Message frequency varies, and message and data rates may apply. Reply STOP to opt out or HELP for help. We don't share mobile numbers or text-messaging consent with third parties or affiliates for marketing or promotional purposes, and text opt-in data and consent aren't shared with any third parties except the providers that deliver the messages.",
      ],
    },
    {
      h: "Public records",
      body: [
        "When a company looks up who owns a house, CoBunk shows owner names and mailing addresses from public property records (through RentCast), so the company can contact the owner about renting or buying the house. A company must use this information lawfully, including the rules on email and calls in the CoBunk Terms.",
      ],
    },
    {
      h: "How long we keep it",
      body: [
        "We keep account information and customer data while the company's account is open. If a subscription ends, records stay readable so nothing is lost. When a company closes its account and asks us to delete its data, we delete it within 90 days, except copies in backups (which roll off on their normal schedule) and records we must keep by law, such as billing records.",
      ],
    },
    {
      h: "Security",
      body: [
        "Data is encrypted in transit and at rest by our hosting providers, access is limited by role, and every request is checked against the company it belongs to. No system is perfectly secure. If a breach affects your information, we'll tell the affected company, and you where the law requires, without undue delay.",
      ],
    },
    {
      h: "Your choices",
      body: [
        "Team members can update their own details in the app. A company owner can export or delete the company's records. For account information, you can ask us to show, correct or delete what we hold about you by emailing us. If your information is in a company's records, ask that company; we'll help them respond. We reply within 30 days.",
      ],
    },
    {
      h: "Children",
      body: ["CoBunk is built for businesses and isn't meant for children. We don't knowingly collect information from children under 13."],
    },
    {
      h: "Changes",
      body: ["If we change this policy, we'll post the new version here with a new date, and tell account owners by email before significant changes take effect."],
    },
    {
      h: "Contact us",
      body: [`${COMPANY} (CoBunk), ${EMAIL}.`],
    },
  ],
};

export const TERMS: LegalDoc = {
  title: "Terms of Service",
  updated: UPDATED,
  intro: `These terms are an agreement between ${COMPANY} ("CoBunk", "we", "us") and the company or person that signs up for CoBunk ("you"). They cover cobunk.com and the CoBunk app, including the team app, the member app, the partner portal and website forms. By creating an account or using CoBunk, you agree to them. If you sign up for a company, you confirm you're allowed to accept these terms for it.`,
  sections: [
    {
      h: "Who can use CoBunk",
      body: [
        "CoBunk is for businesses that rent or manage homes by the room. You must be at least 18 and able to enter a contract. You're responsible for everyone you invite (team members, residents and caseworkers), for what they do in your account, and for keeping sign-ins secure. Tell us right away if you think your account has been misused.",
      ],
    },
    {
      h: "Free trial, plans and billing",
      body: [
        `New companies get a ${TRIAL_DAYS}-day free trial with no card needed. After that, CoBunk is a monthly subscription: ${prices}. Prices are in US dollars and don't include taxes.`,
        [
          "Subscriptions renew each month until you cancel. You can cancel any time; it takes effect at the end of the month you've paid for.",
          "Payments are made through Stripe. We don't give refunds for part of a month, except where the law requires.",
          "If a trial ends or a payment fails, your records stay readable and nothing is deleted, residents can still pay rent and send repair requests, but changes are paused until the subscription is in good standing.",
          "We'll give you at least 30 days' notice by email before a price change affects you.",
        ],
      ],
    },
    {
      h: "Your data",
      body: [
        "You own your customer data. You give us permission to store, copy and process it only as needed to provide, secure and support CoBunk for you. Our Privacy Policy explains how we handle it.",
        "You're responsible for having the right to put information into CoBunk and to contact the people in it. That includes telling residents, applicants and others how you use their information (for example, linking your own privacy policy on any CoBunk website form) and getting any permissions the law requires.",
      ],
    },
    {
      h: "Following the law",
      body: [
        "CoBunk is a tool. You decide how to run your business, and you're responsible for following the laws that apply to it, including:",
        [
          "fair housing laws: no discrimination in advertising, screening, renting or how residents are treated, and reasonable accommodations when asked;",
          "landlord-tenant, local zoning and room-rental rules, licensing and insurance;",
          "the Telephone Consumer Protection Act and carrier rules: text only people who agreed to texts, honor STOP right away, and don't send cold automated texts;",
          "the CAN-SPAM Act and similar rules for email, including honoring unsubscribe requests;",
          "the Fair Credit Reporting Act and similar laws if you screen applicants;",
          "privacy and data-security laws that apply to the information you collect.",
        ],
      ],
    },
    {
      h: "Not legal, financial or real-estate advice",
      body: [
        "Lease and offer templates, launch checklists, deal math, rent estimates and owner lookups are there to help you work faster. They aren't legal, tax, financial or real-estate advice and don't replace a lawyer or accountant. Estimates and public-record data may be incomplete or out of date; check anything important before relying on it. CoBunk isn't a landlord, broker, property manager or consumer reporting agency.",
      ],
    },
    {
      h: "Payments through your Stripe account",
      body: [
        "Rent collected online goes through your own Stripe account and is paid out to you by Stripe. CoBunk never holds your money. Stripe's terms, including the Stripe Connected Account Agreement, apply to those payments, and you're responsible for refunds, disputes and fees on your account.",
      ],
    },
    {
      h: "Electronic signatures",
      body: [
        "CoBunk lets you send documents for electronic signature and keeps a record of who signed and when. You're responsible for deciding whether an electronic signature is appropriate for each document and for the document's contents.",
      ],
    },
    {
      h: "Acceptable use",
      body: [
        "Don't use CoBunk to:",
        [
          "discriminate against anyone or publish discriminatory listings;",
          "send spam, cold automated texts or messages to people who opted out;",
          "upload anything unlawful, infringing or harmful, including malware;",
          "try to get into another company's records, probe or overload our systems, or get around limits;",
          "scrape, copy, resell or rebuild the service, except to export your own data.",
        ],
        "We may remove content or suspend access that breaks these rules, and we'll tell you why unless the law or safety prevents it.",
      ],
    },
    {
      h: "Other services",
      body: [
        "CoBunk connects to services such as Stripe, Resend, RentCast and Twilio. Their terms apply to your use of them. We aren't responsible for those services, and features that depend on them may change if they do.",
      ],
    },
    {
      h: "Changes to CoBunk",
      body: [
        "We improve CoBunk all the time and may add, change or remove features. If we remove something important you pay for, we'll tell you in advance. We work to keep CoBunk available but don't promise it will never be interrupted, for example during maintenance or a provider outage.",
      ],
    },
    {
      h: "Ending your account",
      body: [
        "You can cancel any time. We may end or suspend an account for serious or repeated breaches of these terms, or for non-payment, after notice where reasonable. After an account ends, you can export your records for at least 30 days; then we may delete them as described in the Privacy Policy.",
      ],
    },
    {
      h: "Our property",
      body: [
        "CoBunk, its software, design, name and logo belong to us. These terms give you the right to use CoBunk while your account is in good standing; they don't transfer any ownership. If you send us ideas or feedback, we may use them without owing you anything.",
      ],
    },
    {
      h: "Warranties",
      body: [
        "CoBunk is provided “as is” and “as available”. To the extent the law allows, we make no other warranties, including warranties of merchantability, fitness for a particular purpose and non-infringement.",
      ],
    },
    {
      h: "Limits on liability",
      body: [
        "To the extent the law allows, neither side is liable for indirect, incidental, special or consequential damages, or for lost profits, revenue or data. Our total liability for all claims about CoBunk is limited to what you paid us in the 12 months before the claim.",
      ],
    },
    {
      h: "Indemnity",
      body: [
        "You'll defend and compensate us for claims by others arising from your customer data, your business or your breach of these terms or the law, including fair housing, texting and email rules.",
      ],
    },
    {
      h: "Law and disputes",
      body: [
        "These terms are governed by the laws of the State of North Carolina, without regard to its conflict-of-law rules. We'll try to settle any disagreement by talking first. Any case that goes to court will be heard in the state or federal courts in Mecklenburg County, North Carolina.",
      ],
    },
    {
      h: "Changes to these terms",
      body: [
        "We may update these terms. We'll post the new version here with a new date and email account owners at least 30 days before a significant change takes effect. Using CoBunk after that means you accept the new terms.",
      ],
    },
    {
      h: "Contact us",
      body: [`${COMPANY} (CoBunk), ${EMAIL}.`],
    },
  ],
};
