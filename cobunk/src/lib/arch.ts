// CoBunk information architecture: one source for the sidebar, module tabs and placeholder pages.
// Four business stages. Opening and filling a house is one module in numbered steps (stepAt).

/** Build stages that are live. Modules with a higher buildStage show their plan instead. */
export const LIVE_STAGE = 4;

export type StageKey = "find" | "members" | "fill" | "run";
export type AreaKey = StageKey | "work" | "records" | "grow" | "settings";
export type Role = "Everyone" | "Owner" | "VA" | "House manager" | "Bookkeeper";

export const STAGES: { key: StageKey; n: string; label: string; href: string }[] = [
  { key: "find", n: "1", label: "Find houses", href: "/leads" },
  { key: "members", n: "2", label: "Find members", href: "/partners" },
  { key: "fill", n: "3", label: "Open & fill houses", href: "/launch" },
  { key: "run", n: "4", label: "Run houses", href: "/houses" },
];

export const AREA_LABEL: Partial<Record<AreaKey, string>> = {
  work: "Every day",
  records: "Business",
  grow: "Business",
  settings: "Settings",
};

export type Tab = {
  key: string;
  label: string;
  href: string;
  soon?: boolean;
  /** A stepped module: what this step is for, in a few words. */
  hint?: string;
  /** A stepped module: who runs this step, when it isn't the module's owner. */
  owner?: Role;
};

export type ModuleKey =
  | "home" | "inbox" | "calendar"
  | "leads" | "deal"
  | "partners"
  | "placement"
  | "house" | "money" | "upkeep"
  | "people" | "documents"
  | "automations" | "campaigns" | "scale"
  | "settings";

export type Module = {
  key: ModuleKey;
  area: AreaKey;
  label: string;
  purpose: string;
  owner: Role;
  next?: ModuleKey;
  tabs: Tab[];
  /** Build stage that delivers this module (see LIVE_STAGE). */
  buildStage: 1 | 2 | 3 | 4;
  /** What the module will do, shown on its placeholder page until it's built. */
  /** Where the menu item goes, when that isn't the first tab. */
  home?: string;
  /** Its tabs are numbered steps in order: each page shows where you are and what comes next. */
  steps?: boolean;
};

export const MODULES: Record<ModuleKey, Module> = {
  home: { key: "home", area: "work", label: "Today", purpose: "What needs you now, and every step you left unfinished", owner: "Everyone", buildStage: 1, tabs: [{ key: "today", label: "Today", href: "/today" }, { key: "alerts", label: "Alerts", href: "/today/alerts" }] },
  inbox: { key: "inbox", area: "work", label: "Message center", purpose: "Every conversation, contact, email and template in one place, with the AI and your automations beside them", owner: "VA", buildStage: 3,
    tabs: [{ key: "inbox", label: "Conversations", href: "/inbox" }, { key: "contacts", label: "Contacts", href: "/people" }, { key: "email", label: "Email", href: "/inbox/email" }, { key: "templates", label: "Templates", href: "/inbox/templates" }, { key: "sent", label: "Sent email", href: "/inbox/sent" }] },
  calendar: { key: "calendar", area: "work", label: "Calendar & tasks", purpose: "Tours, move-ins, renewals and every task in one place", owner: "Everyone", buildStage: 2, tabs: [{ key: "cal", label: "Calendar & tasks", href: "/calendar" }] },
  leads: { key: "leads", area: "find", label: "House leads", purpose: "Owners and houses from every source in one list", owner: "VA", next: "deal", buildStage: 1,
    home: "/leads", tabs: [{ key: "search", label: "What to look for", href: "/leads/search" }, { key: "find", label: "Find leads", href: "/leads/find" }, { key: "hunt", label: "Leads", href: "/leads" }, { key: "market", label: "Market check", href: "/leads/market" }] },
  deal: { key: "deal", area: "find", label: "Deals", purpose: "One guided workspace per house, from first call to signed lease", owner: "Owner", next: "placement", buildStage: 1,
    tabs: [{ key: "pipeline", label: "Pipeline", href: "/deals" }, { key: "analyze", label: "Analyze a deal", href: "/deals/analyze" }] },
  // Open & fill houses: one module in five steps, from a signed lease to members living in the house. The
  // key stays "placement" for old links and badges; House launches (/launch) is its first step now.
  placement: { key: "placement", area: "fill", label: "Open & fill houses", purpose: "Launch a house, list its rooms, sign up members, fill the beds and look after life in the house, one step at a time", owner: "Owner", next: "house", buildStage: 2, home: "/launch", steps: true,
    tabs: [
      { key: "launch", label: "Launch the house", href: "/launch", hint: "From the landlord's signed lease (or your purchase) to open beds, one checklist per house", owner: "Owner" },
      { key: "listings", label: "List the rooms", href: "/listings", hint: "Photos and the ad, then Facebook and Craigslist", owner: "VA" },
      { key: "flow", label: "Sign up members", href: "/members", hint: "From the first inquiry to moving in", owner: "VA" },
      { key: "beds", label: "Fill the beds", href: "/members/beds", hint: "Match people to beds and move them in", owner: "VA" },
      { key: "living", label: "Life in the house", href: "/members/living", hint: "Members living here, their first month and notices", owner: "House manager" },
    ] },
  partners: { key: "partners", area: "members", label: "Referral partners", purpose: "Caseworkers and agencies who send residents", owner: "VA", next: "placement", buildStage: 2,
    tabs: [{ key: "partnerlist", label: "Partners", href: "/partners" }, { key: "find", label: "Find partners", href: "/partners/find" }, { key: "calls", label: "Agency calls", href: "/partners/calls" }] },
  house: { key: "house", area: "run", label: "Houses", purpose: "One record per house: rooms, members, money, upkeep, documents", owner: "House manager", next: "money", buildStage: 1,
    tabs: [{ key: "record", label: "All houses", href: "/houses" }] },
  money: { key: "money", area: "run", label: "Rent & bills", purpose: "Rent, rent plans, bills and deposits", owner: "Bookkeeper", next: "upkeep", buildStage: 3,
    tabs: [{ key: "rent", label: "Rent & bills", href: "/money" }, { key: "plans", label: "Rent plans", href: "/money/plans" }] },
  upkeep: { key: "upkeep", area: "run", label: "Repairs & safety", purpose: "Repairs, turnovers, inspections and renewals", owner: "House manager", buildStage: 3,
    tabs: [{ key: "repairs", label: "Repairs & turnover", href: "/upkeep" }, { key: "safety", label: "Safety & renewals", href: "/upkeep/safety" }] },
  // Contacts live in the Message center now (its Contacts tab); this key stays for old links.
  people: { key: "people", area: "records", label: "Contacts", purpose: "Every member, applicant, owner and caseworker, with their conversation and automations", owner: "Everyone", buildStage: 1,
    tabs: [{ key: "person", label: "Contacts", href: "/people" }] },
  documents: { key: "documents", area: "records", label: "Documents", purpose: "Templates, e-signatures and every signed file", owner: "Owner", buildStage: 3,
    tabs: [{ key: "docs", label: "Documents & signatures", href: "/documents" }] },
  // Every workflow, AI draft and campaign in one place, one item in the menu.
  automations: { key: "automations", area: "grow", label: "Automations & AI", purpose: "Workflows that run on their own, AI drafts and the rules they follow. A person sends every message to an owner", owner: "Owner", buildStage: 4,
    tabs: [{ key: "auto", label: "Automations & AI", href: "/automations" }] },
  // Not in the menu: Automations & AI › Campaigns opens it.
  campaigns: { key: "campaigns", area: "grow", label: "Campaigns", purpose: "Email and text sequences to owners, partners and members", owner: "VA", buildStage: 4,
    tabs: [{ key: "camp", label: "Campaigns", href: "/campaigns" }] },
  scale: { key: "scale", area: "grow", label: "Grow plan", purpose: "How many houses to reach your goal, and when", owner: "Owner", buildStage: 4,
    tabs: [{ key: "grow", label: "Grow plan", href: "/grow" }] },
  settings: { key: "settings", area: "settings", label: "Settings", purpose: "Setup guide, business setup, your team, the member app, integrations, the rent ledger import, alerts and your CoBunk plan", owner: "Owner", buildStage: 2,
    tabs: [{ key: "guide", label: "Setup guide", href: "/settings" }, { key: "business", label: "Business setup", href: "/settings/business" }, { key: "team", label: "Team", href: "/settings/team" }, { key: "memberrules", label: "Member rules", href: "/settings/member-rules" }, { key: "memberapp", label: "Member app", href: "/settings/member-app" }, { key: "alerts", label: "Alerts", href: "/settings/alerts" }, { key: "integrations", label: "Integrations", href: "/settings/integrations" }, { key: "import", label: "Import data", href: "/settings/import" }, { key: "helper", label: "CoBunk helper", href: "/settings/helper" }, { key: "billing", label: "Billing", href: "/settings/billing" }] },
};

export const NAV: { label: string; keys: ModuleKey[] }[] = [
  { label: "", keys: ["home", "inbox", "automations", "calendar"] },
  { label: "1 · Find houses", keys: ["leads", "deal"] },
  { label: "2 · Find members", keys: ["partners"] },
  { label: "3 · Open & fill houses", keys: ["placement"] },
  { label: "4 · Run houses", keys: ["house", "money", "upkeep"] },
  { label: "Business", keys: ["documents", "scale"] },
  { label: "", keys: ["settings"] },
];

export function moduleHref(key: ModuleKey) {
  return MODULES[key].home ?? MODULES[key].tabs[0].href;
}

/** Find the module and tab for a pathname. Longest matching tab href wins. */
export function locate(pathname: string): { module: Module; tab?: Tab } {
  let best: { module: Module; tab: Tab; len: number } | undefined;
  for (const m of Object.values(MODULES)) {
    for (const t of m.tabs) {
      const hit = pathname === t.href || pathname.startsWith(t.href + "/");
      if (hit && (!best || t.href.length > best.len)) best = { module: m, tab: t, len: t.href.length };
    }
  }
  if (best) {
    // Deal workspaces (/deals/:id) belong to the pipeline tab; the other deal tabs are their own pages.
    if (best.module.key === "deal" && !best.module.tabs.some((t) => t.href === pathname)) return { module: best.module, tab: best.module.tabs[0] };
    return { module: best.module, tab: best.tab };
  }
  return { module: MODULES.home };
}


export type StepAt = { module: Module; n: number; total: number; tab: Tab; prev?: { n: number; tab: Tab }; next?: { n: number; tab: Tab } | { module: Module } };

/** Where a page sits in a stepped module: its step, the one before and the one after (the next module after the last). */
export function stepAt(pathname: string): StepAt | null {
  const { module: m, tab } = locate(pathname);
  if (!m.steps || !tab) return null;
  const i = m.tabs.findIndex((t) => t.key === tab.key);
  const total = m.tabs.length;
  const prev = i > 0 ? { n: i, tab: m.tabs[i - 1] } : undefined;
  const next = i < total - 1 ? { n: i + 2, tab: m.tabs[i + 1] } : m.next ? { module: MODULES[m.next] } : undefined;
  return { module: m, n: i + 1, total, tab, prev, next };
}
