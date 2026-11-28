// The company profile: one place for the details every document, email and message pulls from.
// Each company on CoBunk fills in its own: logo, names, address, phone, email, website, who signs
// for the company, and the links CoBunk's messages use. Settings → Business setup edits it.
//
// Older companies kept some of these elsewhere (the mailing address in Campaigns, the phone and
// links in Automations › Content). profileOf reads those as fallbacks, and setProfile writes the
// mailing address and links back there too, so every older screen keeps working.

import type { AppState, Settings } from "./types";

export type CompanyLogo = {
  /** A small PNG or JPEG as a data URL (resized in the browser, so it fits in the settings record). */
  dataUrl: string;
  width: number;
  height: number;
};

export type CompanyProfile = {
  /** The name on letterheads and messages. Defaults to the company's name in CoBunk. */
  displayName?: string;
  /** The legal name for agreements, such as "Fortwell Living LLC". */
  legalName?: string;
  street?: string;
  unit?: string;
  city?: string;
  state?: string;
  zip?: string;
  phone?: string;
  email?: string;
  website?: string;
  /** The person who signs for the company, and their title. */
  signerName?: string;
  signerTitle?: string;
  logo?: CompanyLogo;
  /** The brand colour used for letterhead rules and headings (hex). */
  accent?: string;
  applicationLink?: string;
  payLink?: string;
  tourLink?: string;
};

/** Everything filled in, with fallbacks from older settings and the company record. */
export type Profile = Required<Omit<CompanyProfile, "logo" | "unit">> & { unit: string; logo?: CompanyLogo; address: string; addressLines: string[] };

export const DEFAULT_ACCENT = "#14252e";
export const LOGO_MAX_BYTES = 150_000;
export const okHex = (v: string) => /^#[0-9a-f]{6}$/i.test(v);

const t = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** One-line address and letterhead lines. */
export function addressOf(p: Pick<CompanyProfile, "street" | "unit" | "city" | "state" | "zip">) {
  const line1 = [t(p.street), t(p.unit)].filter(Boolean).join(", ");
  const cityLine = [t(p.city), [t(p.state), t(p.zip)].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  const lines = [line1, cityLine].filter(Boolean);
  return { lines, one: lines.join(", ") };
}

export function profileOf(s: Pick<AppState, "org" | "settings">): Profile {
  const p: CompanyProfile = s.settings.profile ?? {};
  const details = s.settings.automations?.details ?? {};
  const legacyAddress = t(s.settings.outreach?.mailingAddress);
  const own = addressOf(p);
  const lines = own.lines.length ? own.lines : legacyAddress ? [legacyAddress] : [];
  const name = t(p.displayName) || t(s.org.name);
  return {
    displayName: name,
    legalName: t(p.legalName) || name,
    street: t(p.street),
    unit: t(p.unit),
    city: t(p.city) || t(s.org.city),
    state: t(p.state),
    zip: t(p.zip),
    address: own.one || legacyAddress,
    addressLines: lines,
    phone: t(p.phone) || t(details.phone),
    email: t(p.email),
    website: t(p.website),
    signerName: t(p.signerName) || t(s.org.ownerName),
    signerTitle: t(p.signerTitle) || "Owner",
    accent: p.accent && okHex(p.accent) ? p.accent : DEFAULT_ACCENT,
    applicationLink: t(p.applicationLink) || t(details.application_link),
    payLink: t(p.payLink) || t(details.pay_link),
    tourLink: t(p.tourLink) || t(details.tour_link),
    logo: p.logo?.dataUrl?.startsWith("data:image/") ? p.logo : undefined,
  };
}

/** Values for {merge_fields} in CoBunk's messages and documents. Empty ones are left out. */
export function companyValues(s: Pick<AppState, "org" | "settings">): Record<string, string> {
  const p = profileOf(s);
  const v: Record<string, string> = {
    company: p.displayName,
    company_legal_name: p.legalName,
    company_address: p.address,
    company_email: p.email,
    company_website: p.website,
    signer_name: p.signerName,
    signer_title: p.signerTitle,
    sender_name: p.signerName,
    phone: p.phone,
    application_link: p.applicationLink,
    pay_link: p.payLink,
    tour_link: p.tourLink,
  };
  return Object.fromEntries(Object.entries(v).filter(([, x]) => !!x));
}

/** The company fields a document field can be bound to, for the Documents editor. */
export const COMPANY_BINDINGS: { value: string; label: string }[] = [
  { value: "company.name", label: "Company name" },
  { value: "company.legalName", label: "Company legal name" },
  { value: "company.address", label: "Company address" },
  { value: "company.phone", label: "Company phone" },
  { value: "company.email", label: "Company email" },
  { value: "company.website", label: "Company website" },
  { value: "company.signer", label: "Signs for the company" },
  { value: "company.signerTitle", label: "Their title" },
];

export function companyBinding(s: Pick<AppState, "org" | "settings">, key: string): string | undefined {
  const p = profileOf(s);
  switch (key) {
    case "company.name": return p.displayName;
    case "company.legalName": return p.legalName;
    case "company.address": return p.address;
    case "company.phone": return p.phone;
    case "company.email": return p.email;
    case "company.website": return p.website;
    case "company.signer": case "company.owner": return p.signerName;
    case "company.signerTitle": return p.signerTitle;
  }
  return undefined;
}

/** Why the profile can't be saved as typed, or null. */
export function profileProblem(p: CompanyProfile): string | null {
  if (p.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(p.email.trim())) return "Type the whole email address, like hello@yourcompany.com.";
  if (p.website && !/^(https?:\/\/)?[^\s.]+\.[^\s]{2,}$/i.test(p.website.trim())) return "Type the website, like yourcompany.com.";
  if (p.state && !/^[A-Za-z]{2}$/.test(p.state.trim())) return "Use the two-letter state, like SC.";
  if (p.zip && !/^\d{5}(-\d{4})?$/.test(p.zip.trim())) return "Type a 5-digit ZIP code.";
  if (p.phone && p.phone.replace(/\D/g, "").length < 10) return "Type the phone number with its area code.";
  if (p.accent && !okHex(p.accent)) return "Pick a colour like #1f4d3a.";
  for (const k of ["applicationLink", "payLink", "tourLink"] as const) {
    const v = p[k]?.trim();
    if (v && !/^https:\/\/[^\s]+\.[^\s]+/.test(v)) return "Links start with https://.";
  }
  if (p.logo && (!/^data:image\/(png|jpeg);base64,/.test(p.logo.dataUrl) || p.logo.dataUrl.length > LOGO_MAX_BYTES * 1.4)) return "That logo didn't load. Try a PNG or JPG.";
  return null;
}

const clean = (p: CompanyProfile): CompanyProfile => {
  const out: CompanyProfile = {};
  for (const [k, v] of Object.entries(p) as [keyof CompanyProfile, unknown][]) {
    if (k === "logo") { if (p.logo) out.logo = p.logo; continue; }
    const x = typeof v === "string" ? v.trim().slice(0, 300) : "";
    if (x) (out as Record<string, string>)[k] = k === "state" ? x.toUpperCase() : x;
  }
  return out;
};

/** Saves the profile, and mirrors the mailing address and message links into the older settings. */
export function setProfile(s: AppState, p: CompanyProfile): AppState {
  const profile = clean(p);
  const addr = addressOf(profile).one;
  const settings: Settings = {
    ...s.settings,
    profile,
    outreach: { ...s.settings.outreach, mailingAddress: addr || s.settings.outreach.mailingAddress },
    ...(s.settings.automations
      ? { automations: { ...s.settings.automations, details: { ...s.settings.automations.details, phone: profile.phone ?? "", application_link: profile.applicationLink ?? "", pay_link: profile.payLink ?? "", tour_link: profile.tourLink ?? "" } } }
      : {}),
  };
  return { ...s, settings };
}

/** How complete the profile is, for the setup checklist. */
export function profileMissing(s: Pick<AppState, "org" | "settings">): string[] {
  const p = profileOf(s);
  const out: string[] = [];
  if (!p.logo) out.push("logo");
  if (!p.street || !p.city || !p.state || !p.zip) out.push("address");
  if (!p.phone) out.push("phone");
  if (!p.email) out.push("email");
  if (!t(s.settings.profile?.signerName)) out.push("who signs");
  return out;
}
