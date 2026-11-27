// Shared records. Every record carries orgId so the same shapes work multi-tenant
// (Firestore: orgs/{orgId}/{collection}/{id}).

import type { BuyInputs, LeaseInputs } from "./deal-math";

export type ID = string;
export type ISO = string; // ISO date-time

export type Org = { id: ID; name: string; city: string; ownerName: string };

export type PersonRole = "owner_lead" | "landlord" | "member" | "applicant" | "caseworker" | "team";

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
  title?: string; // e.g. "VA", "House manager"
  notes?: string;
  createdAt: ISO;
};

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
  rooms: Room[];
  dealId?: ID;
  managerId?: ID;
  monthlyProfit?: number; // from the deal check
  channel?: "direct" | "padsplit"; // who fills the rooms
  launchId?: ID;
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
};

export type ActivityKind = "call" | "note" | "step" | "system";
export type Activity = { id: ID; orgId: ID; at: ISO; kind: ActivityKind; text: string; personId?: ID; houseId?: ID; dealId?: ID; launchId?: ID; placementId?: ID; agencyId?: ID };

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
  createdAt: ISO;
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
  screen: Record<string, ScreenResult>; // screening rule id -> result
  decision?: "approved" | "declined";
  declineRule?: string; // the written rule a "no" was based on
  status: PlacementStatus;
  createdAt: ISO;
  savedAt: ISO;
  movedInAt?: ISO;
};

export type AgencyKind = "government" | "nonprofit" | "health" | "faith" | "jobs";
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
  createdAt: ISO;
};

export type CalKind = "money" | "tour" | "move" | "safe" | "care";
export type CalEvent = { id: ID; orgId: ID; date: string; time?: string; title: string; kind: CalKind; houseId?: ID; personId?: ID };

export type HouseRule = { id: ID; t: string; d: string; on: boolean };
export type AlertRule = { id: ID; label: string; when: string; who: string; app: boolean; email: boolean; text: boolean };

export type Settings = {
  setup: Record<string, boolean>; // setup guide steps ticked by hand
  business: Record<string, boolean>; // business setup checklist
  screeningRules: { id: ID; text: string }[];
  houseRules: HouseRule[];
  deposit: number;
  alerts: AlertRule[];
  quietFrom: string;
  quietTo: string;
  digest: boolean;
};

export type AppState = {
  version: 2;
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
};
