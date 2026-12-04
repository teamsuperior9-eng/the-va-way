// National organizations that help with furniture, food, clothing and benefits. They are not
// housing-referral agencies, so they live in their own finder source instead of the partner seed.
// The user supplied these names and descriptions; no address, phone or local branch is invented.

import type { FinderCategory } from "@/lib/partner-finder";

export type CommunityOrg = {
  id: string;
  name: string;
  category: FinderCategory;
  type: string;
  askFor: string;
  note: string;
  scope: "nationwide" | "local";
  city?: string;
  state?: string;
};

export const COMMUNITY_ORGS: CommunityOrg[] = [
  {
    id: "furniture-bank-network",
    name: "Furniture Bank Network",
    category: "furniture",
    type: "Furniture bank network",
    askFor: "Furniture bank intake",
    note: "Directory of 184 furniture banks across the U.S. and Canada.",
    scope: "nationwide",
  },
  {
    id: "furniture-bank-metro-atlanta",
    name: "Furniture Bank of Metro Atlanta",
    category: "furniture",
    type: "Local furniture bank",
    askFor: "Furniture bank intake",
    note: "Local furniture bank. Some furniture banks require a referral from a partner agency.",
    scope: "local",
    city: "Atlanta",
    state: "GA",
  },
  {
    id: "dallas-furniture-bank",
    name: "Dallas Furniture Bank",
    category: "furniture",
    type: "Local furniture bank",
    askFor: "Furniture bank intake",
    note: "Local furniture bank. Some furniture banks require a referral from a partner agency.",
    scope: "local",
    city: "Dallas",
    state: "TX",
  },
  {
    id: "the-furniture-bank-houston",
    name: "The Furniture Bank",
    category: "furniture",
    type: "Local furniture bank",
    askFor: "Furniture bank intake",
    note: "Local furniture bank in Houston. Some furniture banks require a referral from a partner agency.",
    scope: "local",
    city: "Houston",
    state: "TX",
  },
  {
    id: "chicago-furniture-bank",
    name: "Chicago Furniture Bank",
    category: "furniture",
    type: "Local furniture bank",
    askFor: "Furniture bank intake",
    note: "Local furniture bank. Clients must be referred by one of its partner nonprofits first.",
    scope: "local",
    city: "Chicago",
    state: "IL",
  },
  {
    id: "habitat-restores",
    name: "Habitat for Humanity ReStores",
    category: "furniture",
    type: "Furniture and household goods",
    askFor: "Store manager",
    note: "Furniture, appliances and building materials at a local ReStore.",
    scope: "nationwide",
  },
  {
    id: "amvets",
    name: "AMVETS",
    category: "furniture",
    type: "Thrift and veteran services",
    askFor: "Store manager",
    note: "Thrift stores and veteran services; local availability varies.",
    scope: "nationwide",
  },
  {
    id: "the-arc",
    name: "The Arc",
    category: "furniture",
    type: "Disability services and thrift",
    askFor: "Intake or donation desk",
    note: "Disability services and thrift; local availability varies.",
    scope: "nationwide",
  },
  {
    id: "housing-works",
    name: "Housing Works",
    category: "furniture",
    type: "Furniture and household goods",
    askFor: "Intake or donation desk",
    note: "Furniture and household goods; local availability varies.",
    scope: "local",
    city: "New York",
    state: "NY",
  },
  {
    id: "second-harvest",
    name: "Second Harvest Food Bank",
    category: "food",
    type: "Regional food bank",
    askFor: "Food pantry",
    note: "Regional food-bank network; find the food bank that serves your area.",
    scope: "nationwide",
  },
  {
    id: "salvation-army",
    name: "The Salvation Army",
    category: "clothing",
    type: "Clothing and general needs",
    askFor: "Intake or donation desk",
    note: "Furniture, clothing and general needs; local branch availability varies.",
    scope: "nationwide",
  },
  {
    id: "goodwill",
    name: "Goodwill",
    category: "clothing",
    type: "Clothing and household goods",
    askFor: "Store manager",
    note: "Clothing, household goods and job services at a local store.",
    scope: "nationwide",
  },
  {
    id: "catholic-charities",
    name: "Catholic Charities",
    category: "clothing",
    type: "Clothing and general needs",
    askFor: "Intake specialist",
    note: "Clothing and general needs through a local agency.",
    scope: "nationwide",
  },
  {
    id: "st-vincent-de-paul",
    name: "St. Vincent de Paul",
    category: "clothing",
    type: "Clothing and household help",
    askFor: "Intake or donation desk",
    note: "Clothing and household help through a local parish or thrift store.",
    scope: "nationwide",
  },
  {
    id: "united-way",
    name: "United Way",
    category: "benefits",
    type: "Benefits and referrals",
    askFor: "Resource navigator",
    note: "Local referrals and crisis assistance; find the local chapter.",
    scope: "nationwide",
  },
  {
    id: "211",
    name: "211",
    category: "benefits",
    type: "Referral line",
    askFor: "Resource navigator",
    note: "Free referral line that points people to local services. Call 211 or visit 211.org.",
    scope: "nationwide",
  },
];
