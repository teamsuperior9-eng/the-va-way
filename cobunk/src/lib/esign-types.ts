// Documents with fields (e-signing). A source document is the text plus the fields placed on its
// pages; sending one makes a Doc (types.ts) with a signing link per signer. See esign.ts.

import { COMPANY_BINDINGS } from "./company-profile";

/** What goes in a field. Positions and sizes are percentages of the page, so they hold at any width. */
export type FieldType =
  | "signature" | "initials" | "date_signed" | "full_name" | "text" | "long_text"
  | "date" | "checkbox" | "email" | "phone" | "dropdown";

/** Who fills a field in. Signers sign in this order unless the document says any order. */
export type SignerRole = "member" | "landlord" | "company" | "witness";

/** Where a field's starting value comes from when the document is sent. */
export type Binding =
  | "none"
  | "signer.name" | "signer.first" | "signer.email" | "signer.phone"
  | "member.name" | "member.email" | "member.phone" | "member.fee" | "member.start"
  | "landlord.name" | "landlord.email" | "landlord.phone"
  | "house.address" | "house.city" | "house.bed" | "house.price"
  | "company.name" | "company.legalName" | "company.address" | "company.phone" | "company.email" | "company.website"
  | "company.signer" | "company.signerTitle"
  /** Older documents: the owner's name (now "company.signer"). */
  | "company.owner"
  | "today";

/** Editable: the signer can change the value filled in. Locked: they see it but can't. */
export type PrefillMode = "editable" | "locked";

export type DocField = {
  id: string;
  type: FieldType;
  /** 1 is the first page. */
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  required: boolean;
  role: SignerRole;
  binding: Binding;
  prefill: PrefillMode;
  /** Dropdown choices. */
  options?: string[];
  /** Filled in when the document is sent (from its binding), and sent with the link. */
  value?: string;
};

export type DocCategory = "members" | "landlords" | "other";

/** A document you build once and send many times (Cycle Leads calls these source documents). */
export type DocSource = {
  id: string;
  orgId: string;
  title: string;
  category: DocCategory;
  /** The DOC_TEMPLATES key it started from, if any. */
  template?: string;
  /** The company's own template, brought in from a file or pasted text ("Your templates"). */
  imported?: boolean;
  /** An uploaded PDF: its pages are the document, and the body only describes it. */
  pdf?: SourcePdf;
  /** A template brought in from a file: its name and size (to spot a second copy) and the number its name starts with. */
  file?: { name: string; size: number; order?: number };
  /** PDFs: what the fair housing word check found in its text when it was brought in (up to 20). */
  wordingFlags?: { text: string; why: string; fix: string }[];
  /** When someone marked its wording reviewed, which clears "Check wording". */
  reviewedAt?: string;
  body: string;
  fields: DocField[];
  /** Blank pages added after the text, for signatures. */
  extraPages: number;
  /** Who signs, in signing order. */
  roles: SignerRole[];
  inOrder: boolean;
  /** Uploaded PDFs: draw the company's letterhead over the top of page 1 (off unless turned on). */
  letterheadOnPdf?: boolean;
  /** Written documents: leave the company's letterhead off page 1 (it's on unless turned off). */
  noLetterhead?: boolean;
  /** Which of CoBunk's documents this is, edited by the company: it takes that one's place in the library (library.ts). */
  builtIn?: string;
  createdAt: string;
  updatedAt: string;
};

/** An uploaded PDF, saved with the company's files. `sha` is the SHA-256 of its bytes. */
export type SourcePdf = { fileId: string; path: string; name: string; size: number; pages: number; sha: string };

export type SignerStatus = "sent" | "opened" | "signed" | "declined";

/** Where a signer was when they opened, signed or declined, as the signing server saw it. */
export type SignerDevice = { ip: string; ua: string };
export type SignerStep = "opened" | "signed" | "declined";
export type SignerDevices = Partial<Record<SignerStep, SignerDevice>>;

/** "Safari on iPhone, IP 203.0.113.7": the browser and device from its user agent, then the address. */
export function deviceLabel(d: SignerDevice): string {
  const ua = d.ua;
  const browser = /Edg(e|A|iOS)?\//.test(ua) ? "Edge" : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /CriOS|Chrome\//.test(ua) ? "Chrome"
    : /FxiOS|Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "";
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows"
    : /CrOS/.test(ua) ? "Chromebook" : /Mac OS X|Macintosh/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "";
  const what = browser && os ? `${browser} on ${os}` : browser || os || "Unknown browser";
  return d.ip ? `${what}, IP ${d.ip}` : what;
}

/** One person signing a sent document, with their own private link. */
export type DocSigner = {
  id: string;
  role: SignerRole;
  personId?: string;
  name: string;
  email?: string;
  order: number;
  token: string;
  status: SignerStatus;
  openedAt?: string;
  signedAt?: string;
  signedName?: string;
  method?: "typed" | "drawn";
  /** A drawn signature, as a PNG data URL. */
  signature?: string;
  values?: Record<string, string>;
  declinedAt?: string;
  declineReason?: string;
  /** The browser and IP address each step came from. */
  devices?: SignerDevices;
};

/** The company details printed on a document's letterhead, copied when it's sent. */
export type DocBrand = {
  displayName: string;
  legalName: string;
  addressLines: string[];
  phone: string;
  email: string;
  website: string;
  accent: string;
  logo?: { dataUrl: string; width: number; height: number };
};

export type DocEvent = { at: string; what: string };

/** Kept on a Doc sent with fields. */
export type DocEsign = {
  sourceId?: string;
  fields: DocField[];
  pages: number;
  inOrder: boolean;
  signers: DocSigner[];
  /** The last day the links work. */
  expiresOn?: string;
  reminders?: number;
  voidedAt?: string;
  /** An uploaded PDF: the signers' copy (signingFiles/…), its SHA-256 and name. */
  pdf?: { path: string; sha: string; name: string; pages: number };
  /** The company's letterhead as it was when sent, so every copy shows the same one. */
  brand?: DocBrand;
  /** Who signs, in order (the signature blocks are laid out from these). */
  roles?: SignerRole[];
  pdfLetterhead?: boolean;
  /** A written document sent without the letterhead on page 1. */
  noLetterhead?: boolean;
  /** The signed PDF with the audit page, once everyone has signed (saved with the company's files).
   *  `copyKey`: the signers' copy of it, at signingFiles/{orgId}/{copyKey}/document.pdf (their link + ?copy=). */
  signedFile?: { fileId: string; path: string; sha: string; copyKey?: string };
  /** The team's own steps (created, sent, reminded, voided), for the audit trail. */
  events: DocEvent[];
  /** Which version of the template went out (doc-flow.ts templateVersion). */
  version?: TemplateVersion;
  /** Sent with other documents as one packet: one email and one link per signer, signed in order. */
  packet?: PacketInfo;
  /** When the signed copies were emailed to the signers, and to whom. */
  copies?: { at: string; to: string[] };
};

/** A template's version: the same text and fields sent again keep their number; a change makes the next one. */
export type TemplateVersion = { n: number; sha: string; updatedAt: string };

/** One document's place in a packet. `docIds` are all of the packet's documents, in signing order. */
export type PacketInfo = { id: string; title: string; n: number; of: number; docIds: string[] };

export type DocSettings = {
  expireDays: number;
  firstReminderDays: number;
  reminderEveryDays: number;
  maxReminders: number;
  typed: boolean;
  drawn: boolean;
  consent: boolean;
  senderName: string;
  /** CoBunk's documents this company deleted from its library (library.ts). */
  hiddenBuiltIns?: string[];
};

export const DEFAULT_DOC_SETTINGS: DocSettings = {
  expireDays: 30, firstReminderDays: 2, reminderEveryDays: 3, maxReminders: 3, typed: true, drawn: true, consent: true, senderName: "",
};

export const ROLE_LABEL: Record<SignerRole, string> = { member: "Member", landlord: "Landlord / owner", company: "Your company", witness: "Witness" };
export const ROLE_COLOR: Record<SignerRole, string> = { member: "#119a6c", landlord: "#2f6fd6", company: "#b7791f", witness: "#8a4fc7" };
export const ROLES: SignerRole[] = ["member", "landlord", "company", "witness"];

export const CATEGORY_LABEL: Record<DocCategory, string> = { members: "Members", landlords: "Landlords & sellers", other: "Other" };

/** Where a document sits in the library: by who it's for, except that anything nobody signs has its own shelf. */
export type DocShelf = DocCategory | "unsigned";
export const SHELF_LABEL: Record<DocShelf, string> = { members: "Members", landlords: "Landlords & sellers", unsigned: "No signature needed", other: "Other" };
export const SHELVES: DocShelf[] = ["members", "landlords", "unsigned", "other"];
export const shelfOf = (category: DocCategory, roles: readonly SignerRole[]): DocShelf => (roles.length ? category : "unsigned");

export type FieldMeta = { label: string; glyph: string; w: number; h: number; binding: Binding; hint: string };

export const FIELD_META: Record<FieldType, FieldMeta> = {
  signature: { label: "Signature", glyph: "✍", w: 30, h: 6, binding: "none", hint: "Typed or drawn." },
  // Sized to sit in the right margin (see esign.ts initialsEveryPage).
  initials: { label: "Initials", glyph: "AB", w: 7.5, h: 3.4, binding: "none", hint: "Typed or drawn. In the margin of each page." },
  date_signed: { label: "Date signed", glyph: "📅", w: 20, h: 3.6, binding: "none", hint: "Filled in when they sign." },
  full_name: { label: "Full name", glyph: "Aa", w: 30, h: 3.6, binding: "signer.name", hint: "Their name, filled in." },
  text: { label: "Text", glyph: "T", w: 30, h: 3.6, binding: "none", hint: "One line." },
  long_text: { label: "Long text", glyph: "¶", w: 60, h: 10, binding: "none", hint: "A few lines." },
  date: { label: "Date", glyph: "▦", w: 20, h: 3.6, binding: "none", hint: "Any date they pick." },
  // A 13 pt square: the same size everywhere, centred on its line.
  checkbox: { label: "Checkbox", glyph: "☑", w: 2.12, h: 1.64, binding: "none", hint: "Tick to agree." },
  email: { label: "Email", glyph: "@", w: 30, h: 3.6, binding: "signer.email", hint: "An email address." },
  phone: { label: "Phone", glyph: "☎", w: 24, h: 3.6, binding: "signer.phone", hint: "A phone number." },
  dropdown: { label: "Dropdown", glyph: "▾", w: 26, h: 3.6, binding: "none", hint: "One of your choices." },
};

export const FIELD_ORDER: FieldType[] = ["signature", "initials", "date_signed", "full_name", "text", "long_text", "date", "checkbox", "email", "phone", "dropdown"];

export const BINDINGS: { value: Binding; label: string; group: string }[] = [
  { value: "none", label: "Nothing (they fill it in)", group: "" },
  { value: "signer.name", label: "Signer's name", group: "Whoever fills this in" },
  { value: "signer.first", label: "Signer's first name", group: "Whoever fills this in" },
  { value: "signer.email", label: "Signer's email", group: "Whoever fills this in" },
  { value: "signer.phone", label: "Signer's phone", group: "Whoever fills this in" },
  { value: "member.name", label: "Member's name", group: "Member" },
  { value: "member.email", label: "Member's email", group: "Member" },
  { value: "member.phone", label: "Member's phone", group: "Member" },
  { value: "member.fee", label: "Membership fee", group: "Member" },
  { value: "member.start", label: "Start date", group: "Member" },
  { value: "landlord.name", label: "Landlord's name", group: "Landlord" },
  { value: "landlord.email", label: "Landlord's email", group: "Landlord" },
  { value: "landlord.phone", label: "Landlord's phone", group: "Landlord" },
  { value: "house.address", label: "House address", group: "House" },
  { value: "house.city", label: "House city", group: "House" },
  { value: "house.bed", label: "Room and bed", group: "House" },
  { value: "house.price", label: "Room price", group: "House" },
  // From Settings › Business setup (company-profile.ts).
  ...COMPANY_BINDINGS.map((b) => ({ value: b.value as Binding, label: b.label, group: "Your company" })),
  { value: "today", label: "Date sent", group: "Other" },
];
