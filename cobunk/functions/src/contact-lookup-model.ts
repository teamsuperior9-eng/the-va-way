// Contact lookup: who to talk to at a partner, from the company's own Apollo, Hunter or Clay account.
// The pure parts of functions/src/contact-lookup.ts, with tests.
//
// Each company brings its own account. An owner pastes the key in Settings › Integrations; it is
// checked with the service, then sealed (AES-256-GCM, TWILIO_CRED_KEY) in contactLookupAccounts/{orgId},
// which no rule allows. The app reads only orgs/{orgId}/lookup/status. Lookups use the company's own
// credits, so a person presses the button each time, and there's a daily cap.
//
//   Hunter   Domain Search: the people at the place's website, with their work emails (1 search credit).
//            Without a website, Hunter looks the place up by its name.
//   Apollo   People API Search: who works there with the titles we ask for (no credits). "Get email"
//            asks People Enrichment for one person (1 credit when Apollo finds an email). Without a
//            website, Organization Search finds the place first (1 credit).
//   Clay     Clay works in its own tables: "Send to Clay" adds the place as a row to the company's
//            Clay table (its webhook address), and Clay's own enrichment fills in the people there.
// What's sent: the place's public name, website, address and the job titles. Nothing about the
// company's members, leads or houses.
//
// API references: https://hunter.io/api-documentation/v2, https://docs.apollo.io/reference

export type LookupProvider = "hunter" | "apollo" | "clay";
export const LOOKUP_PROVIDERS: LookupProvider[] = ["hunter", "apollo", "clay"];

export const PROVIDER_INFO: Record<LookupProvider, { name: string; where: string; keyHelp: string; cost: string }> = {
  hunter: {
    name: "Hunter",
    where: "https://hunter.io/api-keys",
    keyHelp: "In Hunter: your name (top right) › API › copy the key.",
    cost: "1 search credit per lookup. The same lookup again in the same month is free.",
  },
  apollo: {
    name: "Apollo",
    where: "https://app.apollo.io/#/settings/integrations/api",
    keyHelp: "In Apollo: Settings › Integrations › API › Connect › API keys › Create new key. Turn on People Search, People Enrichment and Organization Search for the key.",
    cost: "Finding who works there is free. Each email you get costs 1 credit, and a place with no website costs 1 credit to find.",
  },
  clay: {
    name: "Clay",
    where: "https://app.clay.com",
    keyHelp: "In Clay: make a table, add a source › Webhook, and copy its webhook address. If you set an auth token on the webhook, paste it too.",
    cost: "Each place you send is one row in your Clay table. Clay's own enrichment uses your Clay credits.",
  },
};

/** Lookups, Get email presses and Clay sends together, per company per day. */
export const LOOKUP_DAY_LIMIT = 100;
export const LOOKUP_MAX = 8;
export const TITLES_MAX = 20;

export const HUNTER = "https://api.hunter.io/v2";
export const APOLLO = "https://api.apollo.io/api/v1";

export type LookupContact = {
  /** Apollo's person id, or the email for Hunter. */
  id: string;
  name: string;
  title?: string;
  email?: string;
  /** "verified", "valid", "accept_all", "unknown"… in the service's words. */
  emailStatus?: string;
  phone?: string;
  linkedin?: string;
  /** Hunter's 0–100 confidence in the email. */
  confidence?: number;
  /** Apollo has an email it can give for a credit. */
  canReveal?: boolean;
  provider: LookupProvider;
};

export type LookupPlace = { name: string; website?: string; address?: string; city?: string; state?: string; zip?: string; phone?: string; kind?: string; askFor?: string };
export type LookupResult = { contacts: LookupContact[]; domain?: string; note?: string };

type Rec = Record<string, unknown>;
const str = (x: unknown, n = 200): string | undefined => (typeof x === "string" && x.trim() ? x.trim().slice(0, n) : undefined);
const rec = (x: unknown): Rec => (x && typeof x === "object" && !Array.isArray(x) ? (x as Rec) : {});
const arr = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);

// ---------- what an owner pastes ----------

/** Why this key can't be right, before asking the service. */
export function keyProblem(provider: LookupProvider, key: string): string | null {
  const k = key.trim();
  if (provider === "hunter") return /^[0-9a-f]{40}$/i.test(k) ? null : "A Hunter API key is 40 letters and numbers. Copy it again from Hunter › API.";
  if (provider === "apollo") return /^[A-Za-z0-9_-]{16,80}$/.test(k) ? null : "Paste the Apollo API key you made in Settings › Integrations › API.";
  return clayUrlProblem(k);
}

/** Clay's table webhook: https, on clay.com. */
export function clayUrlProblem(url: string): string | null {
  try {
    const u = new URL(url.trim());
    if (u.protocol !== "https:" || !(u.hostname === "clay.com" || u.hostname.endsWith(".clay.com"))) return "Paste the webhook address from your Clay table. It starts with https:// and is on clay.com.";
    if (url.length > 500) return "That address is too long. Copy it again from the Clay table's webhook source.";
    return null;
  } catch {
    return "Paste the webhook address from your Clay table. It starts with https:// and is on clay.com.";
  }
}

/** The last 4 of a key, or the Clay table's id end, to show which one is connected. */
export function keyEnd(provider: LookupProvider, key: string): string {
  const k = key.trim().replace(/\/+$/, "");
  return `…${k.slice(-4)}`;
}

// ---------- what the app asks for ----------

/** The website's domain, without www, or undefined. */
export function domainOf(website?: string): string | undefined {
  if (!website) return undefined;
  try {
    const u = new URL(/^https?:\/\//i.test(website.trim()) ? website.trim() : `https://${website.trim()}`);
    const h = u.hostname.toLowerCase().replace(/^www\./, "");
    // Shared hosts say nothing about who works at the place.
    if (!h.includes(".") || /(^|\.)(facebook|google|linktr|wixsite|squarespace|godaddysites|weebly|blogspot|wordpress|sites\.google|instagram|yelp)\.(com|ee|site)$/.test(h)) return undefined;
    return h;
  } catch {
    return undefined;
  }
}

/** The place and the titles, cleaned, or why the lookup can't run. */
export function readLookup(x: unknown): { place: LookupPlace; titles: string[] } | { problem: string } {
  const b = rec(x);
  const p = rec(b.place);
  const name = str(p.name, 160);
  if (!name) return { problem: "Which place?" };
  const site = str(p.website, 300);
  const place: LookupPlace = { name, website: site && /^https?:\/\//i.test(site) ? site : site ? `https://${site}` : undefined, address: str(p.address), city: str(p.city, 80), state: str(p.state, 2)?.toUpperCase(), zip: str(p.zip, 10), phone: str(p.phone, 40), kind: str(p.kind, 80), askFor: str(p.askFor, 80) };
  const titles = Array.from(new Set(arr(b.titles).map((t) => str(t, 60)).filter((t): t is string => !!t))).slice(0, TITLES_MAX);
  return { place, titles };
}

/** How well a job title matches what we ask for: higher is closer. */
export function titleScore(title: string | undefined, wanted: string[]): number {
  if (!title) return 0;
  const t = title.toLowerCase();
  let best = 0;
  for (const [i, w] of wanted.entries()) {
    const words = w.toLowerCase().split(/[^a-z0-9-]+/).filter((x) => x.length > 2);
    const hit = words.filter((x) => t.includes(x)).length;
    if (hit) best = Math.max(best, (hit / words.length) * 10 + (wanted.length - i) * 0.1);
  }
  // Someone who runs the place can always point you to the right person.
  if (!best && /\b(director|manager|coordinator|supervisor|administrator|chief|ceo|president)\b/.test(t)) best = 1;
  return best;
}

/** Best match first, then the ones with an email, then by name. */
export function rank(list: LookupContact[], wanted: string[]): LookupContact[] {
  const seen = new Set<string>();
  return list
    .filter((c) => c.name && !seen.has(c.id) && seen.add(c.id))
    .map((c) => ({ c, s: titleScore(c.title, wanted) + (c.email ? 0.5 : 0) + (c.confidence ?? 0) / 1000 }))
    .sort((a, b) => b.s - a.s || a.c.name.localeCompare(b.c.name))
    .slice(0, LOOKUP_MAX)
    .map((x) => x.c);
}

const nameOf = (first?: string, last?: string) => [first, last].filter(Boolean).join(" ").trim();
const linkedinOf = (x: unknown): string | undefined => {
  const s = str(x, 300);
  if (!s) return undefined;
  const u = /^https?:\/\//.test(s) ? s : `https://${s.replace(/^\/+/, "")}`;
  return /linkedin\.com\//i.test(u) ? u : undefined;
};

// ---------- Hunter ----------

export function hunterSearchUrl(place: LookupPlace): string {
  const q = new URLSearchParams({ limit: "20", type: "personal" });
  const d = domainOf(place.website);
  if (d) q.set("domain", d);
  else q.set("company", place.name);
  return `${HUNTER}/domain-search?${q.toString()}`;
}

/** Hunter's Domain Search answer as contacts. */
export function readHunter(j: unknown): { contacts: LookupContact[]; domain?: string } {
  const d = rec(rec(j).data);
  const contacts = arr(d.emails).map((x): LookupContact | null => {
    const e = rec(x);
    const email = str(e.value, 200);
    const name = nameOf(str(e.first_name, 60), str(e.last_name, 60));
    if (!email || !name) return null;
    return {
      id: email.toLowerCase(), name, title: str(e.position, 120), email, provider: "hunter",
      emailStatus: str(rec(e.verification).status, 30), phone: str(e.phone_number, 40), linkedin: linkedinOf(e.linkedin),
      confidence: typeof e.confidence === "number" ? Math.max(0, Math.min(100, Math.round(e.confidence))) : undefined,
    };
  }).filter((c): c is LookupContact => !!c);
  return { contacts, domain: str(d.domain, 200) };
}

/** What Hunter's account says, for the status card. */
export function readHunterAccount(j: unknown): { plan?: string; left?: number } {
  const d = rec(rec(j).data);
  const req = rec(d.requests);
  const credits = rec(req.credits);
  const searches = rec(req.searches);
  const left = typeof credits.remaining === "number" ? credits.remaining
    : typeof searches.available === "number" && typeof searches.used === "number" ? Math.max(0, searches.available - searches.used) : undefined;
  return { plan: str(d.plan_name, 60), left };
}

// ---------- Apollo ----------

/** Apollo takes its search filters as query parameters, arrays as name[]. */
export function apolloQuery(params: Record<string, string | number | boolean | string[] | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined) continue;
    if (Array.isArray(v)) for (const x of v) q.append(`${k}[]`, x);
    else q.set(k, String(v));
  }
  return q.toString();
}

export function apolloPeopleUrl(by: { domain?: string; orgId?: string }, titles: string[]): string {
  return `${APOLLO}/mixed_people/api_search?${apolloQuery({
    q_organization_domains_list: by.domain ? [by.domain] : undefined,
    organization_ids: by.orgId ? [by.orgId] : undefined,
    person_titles: titles.length ? titles : undefined,
    include_similar_titles: true,
    page: 1,
    per_page: 25,
  })}`;
}

export function apolloOrgUrl(place: LookupPlace): string {
  const where = [place.city, place.state].filter(Boolean).join(", ");
  return `${APOLLO}/mixed_companies/search?${apolloQuery({ q_organization_name: place.name, organization_locations: where ? [where] : undefined, page: 1, per_page: 3 })}`;
}

/** The place Apollo found by name: its id and domain. */
export function readApolloOrg(j: unknown): { id?: string; domain?: string; name?: string } {
  const o = rec(arr(rec(j).organizations)[0] ?? arr(rec(j).accounts)[0]);
  return { id: str(o.id, 60), domain: str(o.primary_domain, 200) ?? domainOf(str(o.website_url, 300)), name: str(o.name, 160) };
}

/** Apollo's People API Search: names and titles, the email kept back until someone asks for it. */
export function readApolloPeople(j: unknown): LookupContact[] {
  return arr(rec(j).people).map((x): LookupContact | null => {
    const p = rec(x);
    const id = str(p.id, 60);
    const name = str(p.name, 120) ?? nameOf(str(p.first_name, 60), str(p.last_name, 60) ?? str(p.last_name_obfuscated, 60));
    if (!id || !name) return null;
    return { id, name, title: str(p.title, 120), linkedin: linkedinOf(p.linkedin_url), canReveal: p.has_email !== false, provider: "apollo" };
  }).filter((c): c is LookupContact => !!c);
}

export const apolloMatchUrl = (personId: string) => `${APOLLO}/people/match?${apolloQuery({ id: personId, reveal_personal_emails: false })}`;

/** People Enrichment for one person: the full name, the work email and any phone Apollo already has. */
export function readApolloMatch(j: unknown): LookupContact | null {
  const p = rec(rec(j).person);
  const id = str(p.id, 60);
  const name = str(p.name, 120) ?? nameOf(str(p.first_name, 60), str(p.last_name, 60));
  if (!id || !name) return null;
  const phones = [...arr(rec(p.contact).phone_numbers), ...arr(p.phone_numbers)].map(rec);
  const phone = phones.map((x) => str(x.sanitized_number, 40) ?? str(x.raw_number, 40)).find(Boolean);
  const email = str(p.email, 200);
  return {
    id, name, title: str(p.title, 120), email: email && !/^email_not_unlocked/i.test(email) ? email : undefined,
    emailStatus: str(p.email_status, 30), phone, linkedin: linkedinOf(p.linkedin_url), provider: "apollo", canReveal: false,
  };
}

// ---------- Clay ----------

/** One row for the company's Clay table. */
export function clayRow(place: LookupPlace, titles: string[], sentOn: string): Rec {
  return {
    name: place.name,
    website: place.website ?? "",
    domain: domainOf(place.website) ?? "",
    address: place.address ?? "",
    city: place.city ?? "",
    state: place.state ?? "",
    zip: place.zip ?? "",
    phone: place.phone ?? "",
    kind: place.kind ?? "",
    ask_for: place.askFor ?? "",
    titles: titles.join(", "),
    sent_on: sentOn,
    sent_from: "CoBunk Find partners",
  };
}

// ---------- the services' errors, in plain words ----------

export function lookupError(provider: LookupProvider, status: number, body?: unknown): string {
  const name = PROVIDER_INFO[provider].name;
  const detail = str(rec(arr(rec(body).errors)[0]).details, 200) ?? str(rec(body).error, 200) ?? str(rec(body).message, 200);
  if (status === 401) return `${name} didn't accept the saved key. An owner can connect it again in Settings › Integrations.`;
  if (status === 403 && provider === "apollo") return `Apollo said this key can't do that. In Apollo, turn on People Search, People Enrichment and Organization Search for the key${detail ? ` (${detail})` : ""}.`;
  if (status === 402 || status === 429 || (status === 403 && provider === "hunter")) return `${name} says the account is out of credits or asked too fast. Check your ${name} plan, or try again in a minute.`;
  if (status === 404 && provider === "clay") return "Clay didn't find that table's webhook. Copy its address again from the Clay table.";
  if (status >= 500) return `${name} didn't answer right now. Try again in a minute.`;
  return detail ? `${name}: ${detail}` : `${name} didn't take that lookup. Try again.`;
}
