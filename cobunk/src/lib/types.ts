// Shared records. Every record carries orgId so the same shapes work multi-tenant
// (Firestore: orgs/{orgId}/{collection}/{id}).

import type { BuyInputs, LeaseInputs } from "./deal-math";
import type { CompanyProfile } from "./company-profile";
import type { FbPosting } from "./fb-posting";
import type { AutomationSettings, ToSend, Workflow, WorkflowRun } from "./workflow-types";
import type { DocEsign, DocSettings, DocSource } from "./esign-types";
import type { TemplateLibrary } from "./template-library";

export type ID = string;
export type ISO = string; // ISO date-time

export type Org = { id: ID; name: string; city: string; ownerName: string };

export type PersonRole = "owner_lead" | "landlord" | "member" | "applicant" | "caseworker" | "team";

/** The answers a resident gave on the website application, in its sections and order. */
export type PersonApplication = {
  /** When it arrived: the website message's createdAt. */
  at: ISO;
  sections: { title: string; answers: { q: string; a: string }[] }[];
};

export type Person = {
  id: ID;
  orgId: ID;
  name: string;
  phone?: string;
  email?: string;
  textOk: boolean; // consent to receive texts
  roles: PersonRole[];
  company?: string; // agency or employer
  agencyId?: ID; // caseworkers: the referral partner they work for
  /** Caseworkers: when they first signed in to the partner portal. Only the server sets it (automations.ts). */
  portalSince?: ISO;
  title?: string; // e.g. "VA", "House manager"
  /** Caseworkers: their LinkedIn profile, saved with the CoBunk helper (linkedin-helper.ts). */
  linkedin?: string;
  notes?: string;
  /**
   * A resident's own application from the website form, kept as the questions and answers they gave, so
   * the team can read and filter the answers after the website message itself is gone.
   */
  application?: PersonApplication;
  rentersInsurance?: boolean; // members: optional, never required
  unsubscribed?: boolean; // asked for no more campaign email
  /** Texted STOP to the company's Twilio number. Only the server sets it; CoBunk won't text them. */
  textOptOut?: boolean;
  /** Owners: where they get mail, from public records (Leads › Find leads, Look up the owner). */
  mailingAddress?: string;
  /**
   * What automations may do for this person. on (default): Send steps and AI answers go by
   * themselves. drafts: nothing goes by itself, everything waits in To send. no_texts: texts wait,
   * emails go. off: automations skip them (no messages, no drafts); the team writes to them by hand.
   */
  autoMode?: AutoMode;
  /** Members: written notice that their membership ends, newest last (membership-end.ts). */
  notices?: EndNotice[];
  /** Referral partners: how they want bed alerts (alerts.ts; email and the partner portal unless they change it). */
  partnerAlerts?: Partial<import("./alerts").PartnerAlerts>;
  createdAt: ISO;
};

export type AutoMode = "on" | "drafts" | "no_texts" | "off";

/** setup = the house is still launching, so the bed isn't open yet. */
export type BedStatus = "filled" | "open" | "turnover" | "setup";
export type Bed = { id: ID; label: string; price: number; status: BedStatus; memberId?: ID; late?: boolean; matchedId?: ID; readyOn?: string };
export type Room = { id: ID; name: string; beds: Bed[] };

export type HouseStatus = "lead" | "deal" | "launching" | "open" | "full";
export type LeadSource = "listing" | "facebook" | "mailer" | "records" | "referral" | "other";

export type House = {
  id: ID;
  orgId: ID;
  address: string;
  city: string;
  ownerId?: ID; // Person (owner lead / landlord)
  bedrooms: number;
  bathrooms?: number;
  askingRent?: number;
  askingPrice?: number;
  status: HouseStatus;
  source: LeadSource;
  listingUrl?: string;
  /** The listing's main photo (https, from Zillow or Craigslist only: lib/listing-photo.ts). */
  photo?: string;
  /** The year the house was built, from its Zillow listing (lib/area-class.ts tells its area's class from it). */
  yearBuilt?: number;
  rooms: Room[];
  dealId?: ID;
  managerId?: ID;
  monthlyProfit?: number; // from the deal check
  launchId?: ID;
  /** The company lease with the landlord (leased houses). Owned houses have a mortgage instead. */
  lease?: { start: string; end: string; rent: number; increase?: string };
  /** Rent plan new members at this house start on, from Money › Rent plans. */
  defaultPlan?: { plan: RentPlanKind; dueDay: number };
  state?: string; // two letters
  zip?: string;
  /** The rental listing it came from (leads added by an earlier listing search). */
  listing?: { rentcastId: string; listedOn?: string; daysOnMarket?: number; contactKind?: "agent" | "office"; office?: string; sample?: boolean; /** No agent, office or broker was named on the listing and it isn't on the MLS. */ noAgent?: boolean };
  /** Run homes: each month's rhythm (book-checks.ts RHYTHM), by yyyy-mm: what's done, and what was skipped and why. */
  rhythm?: Record<string, { done?: Record<string, ISO>; skipped?: Record<string, { at: ISO; reason: string }> }>;
  /** Cleaning (Chapter 6.3): the chore chart, supply fee, house lead and monthly list (cleaning.ts). */
  cleaning?: import("./cleaning").HouseCleaning;
  /** Who owns it, from public records (saved by an earlier owner lookup). */
  ownerRecord?: { names: string[]; type?: "Individual" | "Organization"; mailing?: string; occupied?: boolean; checkedOn: string; sample?: boolean; /** The person record for the owner, when it isn't the lead's contact (an agent listed it). */ personId?: ID };
  /** Plan & fund (house-plan.ts): market research, the tour video, furnishing, add-ons and funding. */
  plan?: import("./house-plan").HousePlan;
  createdAt: ISO;
};

export type LeadStatus = "new" | "no_answer" | "voicemail" | "call_back" | "interested" | "not_interested" | "deal";

export type Lead = {
  id: ID;
  orgId: ID;
  houseId: ID;
  personId: ID;
  status: LeadStatus;
  attempts: number;
  lastCallAt?: ISO;
  /** A house the owner of another lead said is coming free: it waits in Leads › Standby until then. */
  standby?: { fromLeadId: ID; freeOn?: string; notes?: string };
  createdAt: ISO;
};

export type DealMode = "lease" | "buy";
export type DealStatus = "active" | "signed" | "lost";

export type OfferTerms = {
  monthlyRent: number;
  termMonths: number;
  startDate: string;
  permissionToRentRooms: boolean;
  sentAt?: ISO;
  response?: "waiting" | "accepted" | "countered" | "declined";
};

export type Deal = {
  id: ID;
  orgId: ID;
  houseId: ID;
  ownerId: ID;
  mode: DealMode;
  step: number; // index of the step in progress
  completed: number[]; // indexes of finished steps
  fields: Record<string, string>; // step answers that don't live on a record
  lease: LeaseInputs;
  buy: BuyInputs;
  tour: Record<string, boolean>;
  offer: OfferTerms;
  status: DealStatus;
  createdAt: ISO;
  savedAt: ISO;
  signedAt?: ISO;
  /** The operating manual's checks for each step (book-checks.ts), ticked as they're done. */
  checks?: Record<string, boolean>;
  /** Steps moved past with items unfinished, and why. */
  skips?: StepSkip[];
};

/** A step someone moved past with items still unfinished: which step, when, why, and what was left. */
export type StepSkip = { step: number; at: ISO; reason: string; missing: string[] };

/** text, email: sent from CoBunk or logged. listing-message: a message copied to paste into a listing site. */
export type ActivityKind = "call" | "note" | "step" | "system" | "text" | "email" | "listing-message";
export type Activity = { id: ID; orgId: ID; at: ISO; kind: ActivityKind; text: string; personId?: ID; houseId?: ID; dealId?: ID; launchId?: ID; placementId?: ID; agencyId?: ID; /** A logged agency call's outcome, so the calls stats read the data rather than the wording. */ outcome?: Exclude<AgencyCall, "not_called">; /** One of the book's daily moves, ticked by hand on Today (command-center.ts). */ routine?: string };

export type TaskOwner = "Owner" | "VA" | "House manager" | "Bookkeeper";
export type Task = {
  id: ID;
  orgId: ID;
  title: string;
  owner: TaskOwner;
  due?: string; // yyyy-mm-dd
  done: boolean;
  houseId?: ID;
  dealId?: ID;
  personId?: ID;
  launchId?: ID;
  placementId?: ID;
  fromWorkflow?: string; // which guided step made it
  cal?: CalKind; // how it shows on the calendar
  /** A referral partner it's about (Find partners' visit days). */
  agencyId?: ID;
  /** A nudge to an owner who hasn't answered a first message (lib/follow-ups.ts). */
  followUp?: FollowUpTask;
  createdAt: ISO;
};

/** How a first message to an owner went: CoBunk's text or email, a call, a message pasted on the listing site, or Facebook. */
export type FollowVia = "text" | "email" | "call" | "listing-message" | "facebook";
/** Why a nudge closed without you sending it. "sent": you sent it. */
export type FollowUpClosed = "sent" | "replied" | "answered" | "opted_out" | "gone";
export type FollowUpTask = {
  /** The lead, or the Facebook post when it isn't a lead yet. */
  leadId?: ID;
  postId?: ID;
  /** 1 or 2: which nudge (FOLLOW_UP_DAYS). */
  n: number;
  /** How the first message went, and when. */
  via: FollowVia;
  sentAt: ISO;
  /** The nudge drafted for it (AI, or the sample draft in sample mode), saved so it's ready to copy or send. */
  draft?: string;
  subject?: string;
  closed?: FollowUpClosed;
  closedAt?: ISO;
};

// ---------- Stage 2: launch houses, fill rooms ----------

/** Guided launch: from a signed lease to open beds. */
export type Launch = {
  id: ID;
  orgId: ID;
  houseId: ID;
  dealId?: ID;
  step: number;
  completed: number[];
  checks: Record<string, boolean>;
  fields: Record<string, string>;
  shots: Record<string, boolean>; // listing photo shot list
  status: "active" | "open";
  createdAt: ISO;
  savedAt: ISO;
  openedAt?: ISO;
  /** Steps moved past with items unfinished, and why. */
  skips?: StepSkip[];
};

export type ApplicantSource = "referral" | "facebook" | "website" | "walk_in" | "other";
export type ScreenResult = "pass" | "fail" | "waiting";
export type PlacementStatus = "active" | "moved_in" | "declined" | "withdrawn";

/** Guided placement: one applicant from inquiry to move-in. */
export type Placement = {
  id: ID;
  orgId: ID;
  personId: ID;
  source: ApplicantSource;
  caseworkerId?: ID;
  agencyId?: ID;
  houseId?: ID;
  bedId?: ID;
  step: number;
  completed: number[];
  checks: Record<string, boolean>;
  fields: Record<string, string>;
  screen: Record<string, ScreenResult>; // screening rule id -> result set by hand (screening.ts works out the rest)
  /** The reason given with a result set by hand. */
  screenWhy?: Record<string, string>;
  /** The rules and results the decision was made on, saved when it's made. */
  screenedWith?: import("./screening").ScreenedWith;
  decision?: "approved" | "declined";
  declineRule?: string; // the written rule a "no" was based on
  status: PlacementStatus;
  createdAt: ISO;
  savedAt: ISO;
  movedInAt?: ISO;
  /** The Member Application, as filled in through the company's link (member-application.ts). */
  application?: PlacementApplication;
  /** Steps moved past with items unfinished, and why. */
  skips?: StepSkip[];
  /** Interested: the book's two quick questions, serious or just asking, and the tour (joining.ts). */
  prescreen?: import("./joining").Prescreen;
  /** The payment that holds the bed. It counts toward the first payment at move-in. */
  hold?: { amount: number; paidOn: string; method: PayMethod; paymentId?: ID };
  /** The Room Inventory Form, item by item, and the move-out inspection against it. */
  inventory?: import("./joining").Inventory;
  /** The applicant's written OK to update their caseworker. Until then the caseworker sees only that they're on the waitlist. */
  release?: { at: ISO; how: import("./joining").ReleaseHow };
};

/** A Member Application that came in through the link. Filler: a caseworker who filled it in for their client. */
export type PlacementApplication = { id: ID; at: ISO; answers: import("../../functions/src/member-application").ApplicationAnswers; propertyName: string; propertyAddress: string; caseworker: import("../../functions/src/member-application").Filler | null };

/** Written notice that a membership ends (membership-end.ts). by: who gave it. */
/** Written notice a member sends from the member app: the move-out date and, if they like, why. */
export type AppNotice = {
  moveOutOn: string;
  reason: string;
  /** Saved as this notice. */
  noticeId?: ID;
  /** Or why it couldn't be saved; the team has a task to write back. */
  problem?: string;
};

export type EndNotice = {
  id: ID;
  houseId: ID;
  bedId?: ID;
  by: "member" | "company";
  reason: string;
  /** The day the notice was given. */
  givenOn: string;
  /** Days of notice it gave. */
  days: number;
  moveOutOn: string;
  createdAt: ISO;
  /** Sent from the member app, as this message. */
  messageId?: ID;
  /** The move-out was started (the bed's turnover, the end of rent, the deposit deadline). */
  movedOutAt?: ISO;
  /** Taken back before the move-out. */
  cancelledAt?: ISO;
};

export type AgencyKind ="government" | "nonprofit" | "health" | "faith" | "jobs";
export type AgencyCall = "not_called" | "call_back" | "voicemail" | "talked" | "meeting" | "partner" | "not_now";

/** A referral partner: an agency whose caseworkers send residents. */
export type Agency = {
  id: ID;
  orgId: ID;
  name: string;
  area?: string;
  kind: AgencyKind;
  contactRole: string; // who you talk to there
  phone?: string;
  providerList: "approved" | "applied" | "not_asked";
  call: AgencyCall;
  lastCallAt?: ISO;
  notes?: string;
  /** Street address and website, from Find partners or typed in. */
  address?: string;
  website?: string;
  /** Added from Find partners (partner-finder.ts): the public directory it came from, when, and what the place is. */
  found?: { source: "SAMHSA" | "CMS" | "VA" | "NPI" | "IRS" | "OSM" | "PDF" | "COMMUNITY"; checkedOn: string; type: string };
  /** The people to talk to there, saved from a contact lookup (Hunter, Apollo) in Find partners. */
  contacts?: PartnerContact[];
  createdAt: ISO;
};

export type PartnerContact = { name: string; title?: string; email?: string; phone?: string; linkedin?: string; source: "Hunter" | "Apollo"; foundOn: string };

export type CalKind = "money" | "tour" | "move" | "safe" | "care";
export type CalEvent = { id: ID; orgId: ID; date: string; time?: string; title: string; kind: CalKind; houseId?: ID; personId?: ID };

export type HouseRule = { id: ID; t: string; d: string; on: boolean };

export type Settings = {
  setup: Record<string, boolean>; // setup guide steps ticked by hand
  business: Record<string, boolean>; // business setup checklist
  /** Written screening rules, each a kind of check (screening.ts). Older ones are plain sentences. */
  screeningRules: import("./screening").ScreeningRule[];
  /** Settings › Member rules: days with no change before someone shows as stuck at a stage (stages.ts has the defaults). */
  stageDays?: Partial<Record<import("./stages").StageKey, number>>;
  houseRules: HouseRule[];
  deposit: number;
  /** What holds a bed once someone is approved. None: their first payment on their rent plan (the book: the first month's rent). */
  holdAmount?: number;
  /** Settings › Alerts: your changes to who gets each alert and how (alerts.ts ALERT_DEFS has the defaults). */
  alertRules?: Partial<Record<import("./alerts").AlertKey, import("./alerts").AlertChoice>>;
  /** When alerts were first switched on: nothing from before then becomes an alert. */
  alertsSince?: ISO;
  /** The time zone quiet hours are in. Unset: America/New_York. */
  alertsTimeZone?: string;
  quietFrom: string;
  quietTo: string;
  money: MoneySettings;
  /** Non-medical assessment for a licensed care or support program. Off unless they are one. */
  supportServices: boolean;
  /** Campaign sending rules. The mailing address goes in every email footer. */
  outreach: OutreachSettings;
  /** What the Facebook finder looks for. */
  finder: FinderSearch[];
  /** Find leads › Course search links: the areas and filters for one-click Zillow, Facebook and Craigslist searches. */
  siteSearch?: SiteSearch;
  /** Find leads: owners to reach each day. 0 or unset means no limit (leads.ts dailyGoalOf). */
  leadGoal?: number;
  /** Leads › Market check: rooms for rent you found nearby. Until you run houses of your own, the deal check prices a room from them. */
  marketRooms?: MarketRoom[];
  /** What members see in the member app. */
  memberApp: MemberAppSettings;
  /** Ending a membership: days of notice from the Member Agreement. */
  notice?: NoticeSettings;
  /** Automations & AI: pause everything, and how the AI writes drafts. */
  automations?: AutomationSettings;
  /** Message center: the company's edits, hidden built-ins and own email/text templates. */
  templates?: TemplateLibrary;
  /** Documents › Settings: link expiry, reminders and how people sign (defaults in esign-types.ts). */
  docs?: DocSettings;
  /** Settings › Business setup: logo, names, address and contact details every document and message pulls from (company-profile.ts). */
  profile?: CompanyProfile;
  /** Fill rooms › Post on Facebook: the company's groups, the posts and listings that went up, the pace (fb-posting.ts). */
  fbPosting?: FbPosting;
  /** Listing templates per platform (listing-templates.ts). Post on Facebook reads the Marketplace and groups ones. */
  listingTemplates?: Partial<Record<import("./listing-templates").TemplateKey, import("./listing-templates").ListingTemplate>>;
  /** Fill rooms › Post on Facebook: the book's Marketplace form, the parts that are the company's (listing-templates.ts). */
  marketplaceForm?: import("./listing-templates").MarketplaceForm;
};

export type MemberAppSettings = { payHow: string };
/** Ending a membership: the days of written notice your Member Agreement gives. Unset until you fill it in. */
export type NoticeSettings = { days?: number };

// ---------- Stage 3: run homes ----------

export type RentPlanKind = "weekly" | "biweekly" | "monthly";
export type Payer = "member" | "agency" | "payee";
export type PayMethod = "card" | "bank" | "autopay" | "cash" | "square" | "cashapp" | "venmo" | "zelle" | "paypal" | "money_order" | "check" | "agency" | "other";

/**
 * Who pays rent for a bed and on what schedule. Weekly and every-two-weeks plans fall on a
 * weekday (dueDay 0-6, Sunday = 0); monthly plans on a day of the month (dueDay 1-28).
 * An account with no personId covers the whole house.
 */
export type RentAccount = {
  id: ID;
  orgId: ID;
  personId?: ID;
  houseId: ID;
  bedId?: ID;
  plan: RentPlanKind;
  amount: number; // each payment
  dueDay: number;
  startOn: string; // first due date counts from here
  first?: { due: string; amount: number }; // pro-rated first payment at move-in
  endOn?: string; // moved out
  payer: Payer;
  agencyId?: ID;
  autopay: boolean;
  /** How this member likes to pay (filled into rent emails), and a note for you, e.g. "Pays cash: meet at the ATM on the 1st". */
  payBy?: PayMethod;
  payNote?: string;
  /** Late fees and one-time fees (admin, move-in, returned payment), owed like rent. */
  charges?: RentCharge[];
  createdAt: ISO;
};

/** A one-time charge on a rent account (functions/src/rent.ts › Charge). */
export type RentCharge = { id: ID; kind: "late" | "fee"; label: string; amount: number; due: string; forDue?: string; waived?: ISO; addedAt: ISO };

export type Payment = {
  id: ID;
  orgId: ID;
  accountId?: ID;
  personId?: ID;
  houseId: ID;
  amount: number;
  on: string; // yyyy-mm-dd it arrived
  forDue: string; // the due date it pays toward
  /** Pays this charge on the account (RentAccount.charges), not the rent due that day. */
  charge?: ID;
  method: PayMethod;
  label?: string; // e.g. "First payment, pro-rated"
  createdAt: ISO;
  /** Paid online with Stripe: the checkout it came from. Settled once the team's app has logged it. */
  online?: { session: string; test?: true; settled?: true };
};

export type BillKind = "rent" | "mortgage" | "utilities" | "internet" | "insurance" | "taxes" | "repairs" | "supplies" | "other";
export type Bill = {
  id: ID;
  orgId: ID;
  houseId?: ID; // none = all houses
  payee: string;
  kind: BillKind;
  amount: number;
  dueDay: number; // day of the month
  repeat: "monthly" | "once";
  month?: string; // yyyy-mm, for one-time bills
  from?: string; // yyyy-mm, the first month a monthly bill is due
  estimated: boolean; // amount changes month to month
  paid: Record<string, string>; // yyyy-mm -> date paid
  createdAt: ISO;
};

export type DepositStatus = "held" | "returned" | "kept_part" | "kept_all";
export type Deposit = {
  id: ID;
  orgId: ID;
  personId: ID;
  houseId: ID;
  amount: number;
  heldOn: string;
  status: DepositStatus;
  charges: { what: string; amount: number }[];
  returnBy?: string; // set when the member moves out
  closedOn?: string;
  createdAt: ISO;
};

export type RepairStatus = "new" | "scheduled" | "done";
export type Repair = {
  id: ID;
  orgId: ID;
  houseId: ID;
  where?: string; // "Room 2", "Kitchen"
  title: string;
  from: "member" | "manager" | "inspection" | "you";
  whose: "landlord" | "ours";
  status: RepairStatus;
  vendorId?: ID;
  when?: string; // scheduled date
  quote?: number;
  cost?: number;
  doneOn?: string;
  billId?: ID;
  /** What the member wrote, from the member app. */
  note?: string;
  /** The member who asked for it (member app). */
  memberId?: ID;
  /** Their sign-in account, when they sent it from the member app with accounts on. */
  reportedBy?: string;
  /** Photos the member added (stored file paths). */
  photos?: string[];
  createdAt: ISO;
};

export type Vendor = { id: ID; orgId: ID; name: string; trade: string; phone?: string; createdAt: ISO };

export type TurnoverCheck = "inspection" | "keys" | "deposit" | "clean" | "linens" | "reopen";
export type Turnover = {
  id: ID;
  orgId: ID;
  houseId: ID;
  bedId: ID;
  fromPersonId?: ID;
  startedOn: string;
  readyOn: string;
  checks: Partial<Record<TurnoverCheck, boolean>>;
  photos: number;
  status: "active" | "done";
  doneOn?: string;
  createdAt: ISO;
};

export type SafetyItem = "smoke" | "co" | "extinguisher" | "exits";
/** The last time each safety item was checked at a house, and when extinguishers expire. */
export type SafetyLog = { houseId: ID; checked: Partial<Record<SafetyItem, string>>; extinguisherExpires?: string };

export type Policy = { id: ID; orgId: ID; kind: "liability" | "property"; name: string; houseId?: ID; renews: string; note?: string };

export type Incident = { id: ID; orgId: ID; houseId: ID; on: string; kind: string; summary: string; status: "open" | "closed"; createdAt: ISO };

export type DocStatus = "draft" | "sent" | "opened" | "signed" | "signed_both" | "declined" | "voided";
export type Doc = {
  id: ID;
  orgId: ID;
  template: string; // key in DOC_TEMPLATES
  title: string;
  personId?: ID;
  houseId?: ID;
  dealId?: ID;
  placementId?: ID;
  status: DocStatus;
  sentOn?: string;
  signedOn?: string;
  remindedOn?: string;
  /** E-signing (signing.ts): the exact text sent, its SHA-256 fingerprint and the private link's key. */
  body?: string;
  hash?: string;
  token?: string;
  /** The name the signer typed, and when they signed (the server's clock). */
  signedName?: string;
  signedAt?: ISO;
  /** For documents both sides sign: who on the team countersigned, and when. */
  teamName?: string;
  teamSignedAt?: ISO;
  /** Sent with fields from a source document: its signers, fields and audit trail (esign.ts). */
  esign?: DocEsign;
  createdAt: ISO;
};

/** Who on the team can open an uploaded file. */
export type FileAccess = "team" | "office" | "owners";

/**
 * A file: a link to where it's saved, or an upload (with `path`). Uploads can be attached to the
 * record they belong to: a repair, a turnover, a listing shot, a launch check or a placement check.
 */
export type FileRecord = {
  id: ID;
  orgId: ID;
  houseId?: ID;
  personId?: ID;
  name: string;
  kind: string;
  link?: string;
  addedOn: string;
  createdAt: ISO;
  /** Uploaded file: where it's stored, its type and size. */
  path?: string;
  type?: string;
  size?: number;
  access?: FileAccess;
  repairId?: ID;
  turnoverId?: ID;
  launchId?: ID;
  placementId?: ID;
  /** The shot (listing) or check (launch, placement) this file is proof of. */
  shot?: string;
  check?: string;
};

/** app: sent by the member from the member app. */
export type Channel = "email" | "text" | "call" | "voicemail" | "app";
export type Message = {
  id: ID;
  orgId: ID;
  personId: ID;
  channel: Channel;
  dir: "in" | "out";
  at: ISO;
  subject?: string;
  body: string;
  houseId?: ID;
  dealId?: ID;
  placementId?: ID;
  /** Sent from a template (a starter or Launch Pack message): its key, so an automation won't send the same one again. */
  template?: string;
  read: boolean;
  /** Outbound: CoBunk sent it ("sent"), or you sent it yourself after CoBunk copied it. Inbound: you logged it, or it came in to the company's Twilio number ("received"). */
  via: "copied" | "logged" | "sent" | "received";
  /** Texts through the company's Twilio account. */
  twilioSid?: string;
  /** Sample mode or Twilio test mode: recorded, but nothing was sent. */
  simulated?: true;
  /** Sent from To send (an automation's message): its id. A message without one is a person's own, which pauses their automations. */
  toSendId?: ID;
  /** Sent by CoBunk: its email in orgs/{orgId}/outbox, which says whether it went. */
  mailId?: ID;
  /** A member's written notice, sent from the member app. The team's app saves it as their notice (membership-end.ts › noticesFromApp). */
  notice?: AppNotice;
  seconds?: number; // calls and voicemails
  campaignId?: ID; // sent as a campaign step or announcement
  /** Emails forwarded to the company's CoBunk address: who sent it (a listing site's relay address, say). */
  fromEmail?: string;
};

/** remindDays: how many days before rent is due the reminder goes out (5 when unset). landlordDays: the same for your rent to the landlord. */
/**
 * `autoLateFrom`: the day the team turned on adding the late fee by itself; rent late after that
 * gets the fee. `fees`: one-time fees every new member owes with their first payment.
 */
export type MoneySettings = { graceDays: number; lateFee: number; returnedFee: number; remindDays?: number; landlordDays?: number; autoLateFrom?: string; fees?: MoveInFee[] };
export type MoveInFee = { label: string; amount: number };

export type AppState = {
  version: 4;
  org: Org;
  people: Person[];
  houses: House[];
  leads: Lead[];
  deals: Deal[];
  activities: Activity[];
  tasks: Task[];
  launches: Launch[];
  placements: Placement[];
  agencies: Agency[];
  events: CalEvent[];
  settings: Settings;
  // Stage 3
  accounts: RentAccount[];
  payments: Payment[];
  bills: Bill[];
  deposits: Deposit[];
  repairs: Repair[];
  vendors: Vendor[];
  turnovers: Turnover[];
  safety: SafetyLog[];
  policies: Policy[];
  incidents: Incident[];
  docs: Doc[];
  /** Documents you build once and send many times (esign-types.ts). */
  docSources: DocSource[];
  files: FileRecord[];
  messages: Message[];
  // Stage 4
  campaigns: Campaign[];
  enrollments: Enrollment[];
  posts: FbPost[];
  // Automations & AI (workflow-types.ts)
  workflows: Workflow[];
  workflowRuns: WorkflowRun[];
  toSend: ToSend[];
  /** Alerts for the team and referral partners (alerts.ts). */
  alerts: import("./alerts").Alert[];
};

// ---------- Stage 4: grow ----------

export type Audience = "landlords" | "caseworkers" | "applicants" | "members";
export type StepKind = "email" | "text" | "task";
/** One step of a sequence. `day` counts from the day someone is added (0 = right away). */
export type CampaignStep = { id: ID; day: number; kind: StepKind; subject?: string; body: string };
export type Campaign = {
  id: ID;
  orgId: ID;
  name: string;
  audience: Audience;
  status: "draft" | "running" | "paused";
  /** Due emails and texts go out by themselves (through To send) instead of being copied and sent by hand. */
  autoSend?: boolean;
  steps: CampaignStep[];
  /** The plan it became (campaign-plans.ts). A moved campaign stays paused and never sends again. */
  movedTo?: ID;
  createdAt: ISO;
};
/** One person going through one sequence. Stops when they reply or unsubscribe. */
export type Enrollment = {
  id: ID;
  orgId: ID;
  campaignId: ID;
  personId: ID;
  startedOn: string;
  step: number; // index of the next step
  nextOn?: string;
  status: "active" | "replied" | "done" | "stopped" | "unsubscribed";
  sent: number;
  createdAt: ISO;
};
export type OutreachSettings = { mailingAddress: string; dailyLimit: number; sendFrom: string; windowFrom: string; windowTo: string; weekdaysOnly: boolean };


export type FinderSearch = { id: ID; words: string; where: "marketplace" | "groups"; area: string; on: boolean };
/** Course search links: filters as typed (numbers stay text), and where to search. exactBeds: exactly minBeds bedrooms, not "or more". */
export type SiteFilters = { minBeds: string; minSqft: string; maxRent: string; housesOnly: boolean; ownersOnly: boolean; exactBeds?: boolean };
/** One area: a city and state, or a ZIP. craigslist: the site's subdomain (inlandempire); facebook: the Marketplace place in its links (sanantonio). */
export type SearchArea = { id: ID; city: string; state: string; zip: string; craigslist?: string; facebook?: string };
/** done: the steps of Leads › What to look for the person ticked ("ring", "house", "helpers", "hunt"). */
export type SiteSearch = { filters: SiteFilters; areas: SearchArea[]; done?: string[] };
/** A room for rent seen nearby (Leads › Market check). utilities: the price includes the bills. */
export type MarketRoom = { id: ID; where: string; price: number; utilities: boolean };
export type FbPost = {
  id: ID;
  orgId: ID;
  url?: string;
  where: string; // group or "Marketplace"
  area?: string;
  foundOn: string;
  title: string;
  text: string;
  author: string;
  who: "owner" | "agent" | "not_house";
  bedrooms?: number;
  bathrooms?: number;
  rent?: number;
  phone?: string;
  email?: string;
  status: "new" | "messaged" | "saved" | "skipped";
  leadId?: ID;
  draft?: string;
  sample?: boolean; // sample posts link nowhere
  /** The listing's main photo (https, from Zillow or Craigslist only: lib/listing-photo.ts). */
  photo?: string;
  /** The year the house was built, from its Zillow listing (lib/area-class.ts). */
  yearBuilt?: number;
  /** A listing pasted from any site (Add a listing). url above is the listing's link. No site: a Facebook post. */
  site?: "zillow" | "craigslist" | "facebook" | "hotpads" | "apartments" | "trulia" | "realtor" | "other";
  address?: string;
  city?: string;
  state?: string;
  zip?: string;
  sqft?: number;
  propertyType?: string;
  /** The listing's own words about who listed it ("Listed by property owner"). Empty: it didn't say. */
  whoFrom?: string;
  /** Filed from a Zillow saved-search alert forwarded to the company's CoBunk address (its email's id). */
  alertId?: ID;
};
