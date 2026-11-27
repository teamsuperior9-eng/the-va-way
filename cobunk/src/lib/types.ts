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
  title?: string; // e.g. "VA", "House manager"
  notes?: string;
  createdAt: ISO;
};

export type BedStatus = "filled" | "open" | "turnover";
export type Bed = { id: ID; label: string; price: number; status: BedStatus; memberId?: ID; late?: boolean; matchedId?: ID };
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
export type Activity = { id: ID; orgId: ID; at: ISO; kind: ActivityKind; text: string; personId?: ID; houseId?: ID; dealId?: ID };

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
  fromWorkflow?: string; // which guided step made it
  createdAt: ISO;
};

export type AppState = {
  version: 1;
  org: Org;
  people: Person[];
  houses: House[];
  leads: Lead[];
  deals: Deal[];
  activities: Activity[];
  tasks: Task[];
};
