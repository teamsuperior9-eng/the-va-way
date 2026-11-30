// CoBunk information architecture: one source for the sidebar, module tabs and placeholder pages.
// Mirrors the approved mockups (System map): 5 business stages, 17 modules.

/** Build stages that are live. Modules with a higher buildStage show their plan instead. */
export const LIVE_STAGE = 4;

export type StageKey = "find" | "members" | "applicants" | "fill" | "run";
export type AreaKey = StageKey | "work" | "records" | "grow" | "settings";
export type Role = "Everyone" | "Owner" | "VA" | "House manager" | "Bookkeeper";

export const STAGES: { key: StageKey; n: string; label: string; href: string }[] = [
  { key: "find", n: "1", label: "Find houses", href: "/leads" },
  { key: "members", n: "2", label: "Find members", href: "/partners" },
  { key: "applicants", n: "3", label: "Sign up members", href: "/members" },
  { key: "fill", n: "4", label: "Open a house", href: "/launch" },
  { key: "run", n: "5", label: "Run houses", href: "/houses" },
];

export const AREA_LABEL: Partial<Record<AreaKey, string>> = {
  work: "Every day",
  records: "Business",
  grow: "Business",
  settings: "Settings",
};

export type Tab = { key: string; label: string; href: string; soon?: boolean };

export type ModuleKey =
  | "home" | "inbox" | "calendar"
  | "leads" | "deal"
  | "partners"
  | "placement"
  | "rooms"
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
  plan?: string[];
  /** Where the menu item goes, when that isn't the first tab. */
  home?: string;
};

export const MODULES: Record<ModuleKey, Module> = {
  home: { key: "home", area: "work", label: "Today", purpose: "What needs you now, and every step you left unfinished", owner: "Everyone", buildStage: 1, tabs: [{ key: "today", label: "Today", href: "/today" }, { key: "alerts", label: "Alerts", href: "/today/alerts" }] },
  inbox: { key: "inbox", area: "work", label: "Message center", purpose: "Every conversation, contact, email and template in one place, with the AI and your automations beside them", owner: "VA", buildStage: 3,
    tabs: [{ key: "inbox", label: "Conversations", href: "/inbox" }, { key: "contacts", label: "Contacts", href: "/people" }, { key: "email", label: "Email", href: "/inbox/email" }, { key: "templates", label: "Templates", href: "/inbox/templates" }, { key: "sent", label: "Sent email", href: "/inbox/sent" }],
    plan: ["Email, texts and call logs in one list", "Each message attached to the person, house and deal it's about", "Replies from owners move their lead forward"] },
  calendar: { key: "calendar", area: "work", label: "Calendar & tasks", purpose: "Tours, move-ins, renewals and every task in one place", owner: "Everyone", buildStage: 2, tabs: [{ key: "cal", label: "Calendar & tasks", href: "/calendar" }],
    plan: ["Every task the guided steps create, by date", "Tours, move-ins, inspections and renewals", "Filter by person: owner, VA, house manager"] },
  leads: { key: "leads", area: "find", label: "House leads", purpose: "Owners and houses from every source in one list", owner: "VA", next: "deal", buildStage: 1,
    home: "/leads", tabs: [{ key: "search", label: "What to look for", href: "/leads/search" }, { key: "find", label: "Find leads", href: "/leads/find" }, { key: "hunt", label: "Leads", href: "/leads" }, { key: "market", label: "Market check", href: "/leads/market" }, { key: "auto", label: "Automations & AI", href: "/leads/automations" }] },
  deal: { key: "deal", area: "find", label: "Deals", purpose: "One guided workspace per house, from first call to signed lease", owner: "Owner", next: "rooms", buildStage: 1,
    tabs: [{ key: "pipeline", label: "Pipeline", href: "/deals" }, { key: "analyze", label: "Analyze a deal", href: "/deals/analyze" }] },
  // Launching a house, from signed lease to open beds. Its beds are filled from Members › Beds (one flow).
  rooms: { key: "rooms", area: "fill", label: "House launches", purpose: "Launch each house from signed lease to open beds", owner: "Owner", next: "placement", buildStage: 2, home: "/launch",
    tabs: [{ key: "launchflow", label: "Launch steps", href: "/launch" }],
    plan: ["8 guided launch steps: lease, city rules & insurance, utilities, furnishing, safety, house rules poster, photos & listing, open beds", "Beds show on Members › Beds as they open"] },
  // Members: everyone from the first inquiry to moving out (lifecycle.ts). The key stays "placement" for old links and badges.
  placement: { key: "placement", area: "applicants", label: "Members", purpose: "Everyone from the first inquiry to moving out, and the beds they fill, with the same rules for everyone", owner: "VA", next: "house", buildStage: 2,
    tabs: [{ key: "flow", label: "Flow", href: "/members" }, { key: "beds", label: "Beds", href: "/members/beds" }, { key: "listings", label: "Listings", href: "/members/listings" }, { key: "auto", label: "Automations & AI", href: "/members/automations" }],
    plan: ["6 guided steps: inquiry, application, documents, screening, agreement & deposit, move-in", "Same written screening rules for every applicant", "Move-in starts the rent plan and tells the caseworker"] },
  partners: { key: "partners", area: "members", label: "Referral partners", purpose: "Caseworkers and agencies who send residents", owner: "VA", next: "placement", buildStage: 2,
    tabs: [{ key: "partnerlist", label: "Partners", href: "/partners" }, { key: "find", label: "Find partners", href: "/partners/find" }, { key: "calls", label: "Agency calls", href: "/partners/calls" }, { key: "auto", label: "Automations & AI", href: "/partners/automations" }],
    plan: ["Agencies and caseworkers with their referrals", "Agency call sessions", "Caseworker portal with your open beds"] },
  house: { key: "house", area: "run", label: "Houses", purpose: "One record per house: rooms, members, money, upkeep, documents", owner: "House manager", next: "money", buildStage: 1,
    tabs: [{ key: "record", label: "All houses", href: "/houses" }] },
  money: { key: "money", area: "run", label: "Rent & bills", purpose: "Rent, rent plans, bills, deposits and seller-finance loans", owner: "Bookkeeper", next: "upkeep", buildStage: 3,
    tabs: [{ key: "rent", label: "Rent & bills", href: "/money" }, { key: "plans", label: "Rent plans", href: "/money/plans" }, { key: "loans", label: "Seller-finance loans", href: "/money/loans" }, { key: "funding", label: "Funding & goals", href: "/money/funding" }, { key: "ledger", label: "Import rent ledger", href: "/money/ledger" }, { key: "import", label: "Import PadSplit", href: "/money/import" }],
    plan: ["Rent schedules, payments and late rent, with rent paid online into your own Stripe account", "Weekly and every-two-weeks rent plans", "Profit by house, deposits held apart, seller-finance loans", "PadSplit payouts and rooms imported from a CSV"] },
  upkeep: { key: "upkeep", area: "run", label: "Repairs & safety", purpose: "Repairs, turnovers, inspections and renewals", owner: "House manager", buildStage: 3,
    tabs: [{ key: "repairs", label: "Repairs & turnover", href: "/upkeep" }, { key: "safety", label: "Safety & renewals", href: "/upkeep/safety" }],
    plan: ["Repair requests from the member app", "Turnover checklists between members", "Safety checks, insurance and renewal reminders"] },
  // Contacts live in the Message center now (its Contacts tab); this key stays for old links.
  people: { key: "people", area: "records", label: "Contacts", purpose: "Every member, applicant, owner and caseworker, with their conversation and automations", owner: "Everyone", buildStage: 1,
    tabs: [{ key: "person", label: "Contacts", href: "/people" }] },
  documents: { key: "documents", area: "records", label: "Documents", purpose: "Templates, e-signatures and every signed file", owner: "Owner", buildStage: 3,
    tabs: [{ key: "docs", label: "Documents & signatures", href: "/documents" }],
    plan: ["Company lease, room-rental permission and member agreement templates", "E-signatures", "Every signed file on the records it belongs to"] },
  // Every workflow in one place. Not in the menu any more: Leads, Referral network and Applicants each have an Automations & AI tab (lib/auto-scope.ts).
  automations: { key: "automations", area: "grow", label: "Automations & AI", purpose: "Workflows that run on their own, AI drafts and the rules they follow. A person sends every message to an owner", owner: "Owner", buildStage: 4,
    tabs: [{ key: "auto", label: "Automations & AI", href: "/automations" }] },
  // Not in the menu: Automations & AI › Campaigns (in Leads, Referral network and Applicants) opens it.
  campaigns: { key: "campaigns", area: "grow", label: "Campaigns", purpose: "Email and text sequences to owners, partners and members", owner: "VA", buildStage: 4,
    tabs: [{ key: "camp", label: "Campaigns", href: "/campaigns" }],
    plan: ["Owner and caseworker email sequences with unsubscribe", "No cold auto-texts", "Replies land in the Inbox on the right record"] },
  scale: { key: "scale", area: "grow", label: "Grow plan", purpose: "How many houses to reach your goal, and when", owner: "Owner", buildStage: 4,
    tabs: [{ key: "grow", label: "Grow plan", href: "/grow" }],
    plan: ["Your income goal turned into houses and beds", "Startup cash needed per house", "A month-by-month plan from your real numbers"] },
  settings: { key: "settings", area: "settings", label: "Settings", purpose: "Setup guide, business setup, your team, the member app, integrations, alerts and your CoBunk plan", owner: "Owner", buildStage: 2,
    tabs: [{ key: "guide", label: "Setup guide", href: "/settings" }, { key: "business", label: "Business setup", href: "/settings/business" }, { key: "team", label: "Team", href: "/settings/team" }, { key: "memberrules", label: "Member rules", href: "/settings/member-rules" }, { key: "memberapp", label: "Member app", href: "/settings/member-app" }, { key: "alerts", label: "Alerts", href: "/settings/alerts" }, { key: "integrations", label: "Integrations", href: "/settings/integrations" }, { key: "helper", label: "CoBunk helper", href: "/settings/helper" }, { key: "billing", label: "Billing", href: "/settings/billing" }],
    plan: ["Setup guide for new operators", "Business setup checklist", "Stripe, Twilio and email connections", "Alerts and reminders"] },
};

export const NAV: { label: string; keys: ModuleKey[] }[] = [
  { label: "", keys: ["home", "inbox", "placement", "calendar"] },
  { label: "1 · Find houses", keys: ["leads", "deal"] },
  { label: "2 · Find members", keys: ["partners"] },
  { label: "4 · Open a house", keys: ["rooms"] },
  { label: "5 · Run houses", keys: ["house", "money", "upkeep"] },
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

/** Slug used in URLs for modules that are not built yet. */
export const SOON_SLUG: Record<string, ModuleKey> = Object.fromEntries(
  Object.values(MODULES)
    .filter((m) => m.buildStage > LIVE_STAGE)
    .map((m) => [m.tabs[0].href.slice(1), m.key]),
);
