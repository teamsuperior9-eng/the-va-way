// Documents with fields: pages, field placement, readiness, sending, signing and the audit trail.
// Pure functions with tests (esign.test.ts). The signing links themselves are signing/{token}
// requests (signing.ts, firestore.rules): one per signer, each carrying the whole document's text
// and fields, fingerprinted together so neither can change after it's sent. When signers sign in
// order, each request names the one before it (`after`) and the rules won't take a signature until
// that one is signed.

import type { AppState, Doc, House, Person } from "./types";
import type { SignRequest } from "./signing";
import {
  DEFAULT_DOC_SETTINGS, FIELD_META, ROLE_LABEL, deviceLabel,
  type Binding, type DocBrand, type DocEsign, type DocEvent, type DocField, type DocSettings, type DocSigner, type DocSource, type FieldType, type SignerRole,
} from "./esign-types";
import { addDays, dayString } from "../../functions/src/rent";
import { firstName } from "./names";
import { layoutDoc, textBoxes, toPctX, toPctY, PAGE_H, PAGE_W, type Layout, type SlotKind } from "./doc-layout";
import { companyBinding, companyValues, profileOf } from "./company-profile";

const fmtMoney = (n: number) => `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

// ---------- pages ----------
// Written documents are laid out by doc-layout.ts (the house style), with a signature block for
// each signer at the end. The layout only depends on the text and the signers, so a field placed
// in the editor sits on the same line on the signing page, in print and in the signed PDF.

/** The signature-block headings for the signers, in signing order. */
export function partiesFor(roles: SignerRole[], companyName = "the company") {
  return roles.map((r) => ({ heading: r === "company" ? `For ${companyName}` : ROLE_LABEL[r], company: r === "company" }));
}

const layouts = new Map<string, Layout>();
/** The laid-out pages of a text (cached: it's asked for on every render). */
export function layoutFor(body: string, roles: SignerRole[] = [], companyName?: string): Layout {
  const key = `${roles.join(",")}|${companyName ?? ""}|${body}`;
  let l = layouts.get(key);
  if (!l) {
    l = layoutDoc(body, { roles: partiesFor(roles, companyName) });
    if (layouts.size > 40) layouts.delete(layouts.keys().next().value!);
    layouts.set(key, l);
  }
  return l;
}

/** Pages of a text with its signature blocks, plus any blank pages added after it. */
export const pageCount = (body: string, extraPages: number, roles: SignerRole[] = []) => layoutFor(body, roles).pages.length + Math.max(0, extraPages);

/** How many pages a source document has: its PDF's, or its text's plus any blank ones. */
export const sourcePages = (src: Pick<DocSource, "body" | "extraPages" | "pdf" | "roles" | "fields">) => (src.pdf ? src.pdf.pages : pageCount(src.body, src.extraPages, rolesOf(src)));

/** The letterhead details of the company, as they are now (copied onto a document when it's sent). */
export function brandOf(s: Pick<AppState, "org" | "settings">): DocBrand {
  const p = profileOf(s);
  const b: DocBrand = {
    displayName: p.displayName, legalName: p.legalName, addressLines: p.addressLines.slice(0, 3),
    phone: p.phone, email: p.email, website: p.website, accent: p.accent,
  };
  if (p.logo && p.logo.dataUrl.length <= MAX_LOGO_CHARS) b.logo = { dataUrl: p.logo.dataUrl, width: p.logo.width, height: p.logo.height };
  return b;
}
/** The biggest logo copied onto a signing link (the rules allow up to 220,000 characters). */
export const MAX_LOGO_CHARS = 215_000;

/** A brand for older documents sent before letterheads: just the company's name. */
export const plainBrand = (name: string): DocBrand => ({ displayName: name, legalName: name, addressLines: [], phone: "", email: "", website: "", accent: "#14252e" });

// ---------- fields ----------

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const round = (n: number) => Math.round(n * 10) / 10;

/** A new field of this type centred on a spot on the page, kept inside it. */
export function newField(id: string, type: FieldType, role: SignerRole, page: number, x: number, y: number): DocField {
  const m = FIELD_META[type];
  return {
    id, type, page, role,
    x: round(clamp(x - m.w / 2, 0, 100 - m.w)), y: round(clamp(y - m.h / 2, 0, 100 - m.h)), w: m.w, h: m.h,
    label: m.label, required: type !== "checkbox" && type !== "long_text", binding: m.binding, prefill: "editable",
    ...(type === "dropdown" ? { options: ["Yes", "No"] } : {}),
  };
}

/** Where an initials box goes on each page: in the right margin, just above the footer. */
export const INITIALS_X = 88.6;
export const INITIALS_Y = 86.4;

/** Keeps a moved or resized field on its page. */
export function placeField(f: DocField, at: Partial<Pick<DocField, "x" | "y" | "w" | "h" | "page">>, pages: number): DocField {
  const w = round(clamp(at.w ?? f.w, 2, 100));
  const h = round(clamp(at.h ?? f.h, 1.5, 60));
  return { ...f, w, h, page: clamp(Math.round(at.page ?? f.page), 1, Math.max(1, pages)), x: round(clamp(at.x ?? f.x, 0, 100 - w)), y: round(clamp(at.y ?? f.y, 0, 100 - h)) };
}

/** Fields in the order a signer moves through them: page, then top to bottom, then left to right. */
export function tabOrder<T extends Pick<DocField, "page" | "x" | "y">>(fields: T[]): T[] {
  return [...fields].sort((a, b) => a.page - b.page || Math.round(a.y) - Math.round(b.y) || a.x - b.x);
}

/** The roles a source uses: its signing order, plus any role a field is for. */
export function rolesOf(src: Pick<DocSource, "roles" | "fields">): SignerRole[] {
  const out = [...src.roles];
  for (const f of src.fields) if (!out.includes(f.role)) out.push(f.role);
  return out;
}

// ---------- readiness ----------

/** What has to change before a source can be sent. Empty when it's ready. */
export function readiness(src: DocSource): string[] {
  const out: string[] = [];
  if (!src.title.trim()) out.push("Give it a name.");
  if (!src.pdf && src.body.trim().length < 20) out.push("Add the document's text.");
  if (src.body.length > 60000) out.push("Keep the text under 60,000 characters.");
  if (src.pdf && !src.fields.length) out.push("Place the fields on the PDF.");
  const roles = rolesOf(src);
  if (!roles.length) out.push("Add who signs it.");
  for (const r of roles) {
    if (!src.fields.some((f) => f.role === r && f.type === "signature")) out.push(`Add a signature field for ${ROLE_LABEL[r].toLowerCase()}.`);
  }
  const pages = sourcePages(src);
  if (src.fields.some((f) => f.page > pages)) out.push("A field is on a page that no longer exists. Move it or remove it.");
  if (src.fields.some((f) => !f.label.trim())) out.push("Every field needs a label.");
  if (src.fields.some((f) => f.type === "dropdown" && (f.options ?? []).filter((o) => o.trim()).length < 2)) out.push("Give each dropdown at least 2 choices.");
  if (src.fields.length > 150) out.push("Keep it to 150 fields.");
  // A Launch Pack document: her [Placeholders] that CoBunk can't fill in need replacing first.
  const left = !src.pdf && src.template?.startsWith("lp-") ? bracketsLeft(src.body) : [];
  if (left.length) out.push(`Replace ${left.slice(0, 3).join(", ")}${left.length > 3 ? ` and ${left.length - 3} more` : ""} in the text before you send it.`);
  return out;
}

/** The [Placeholders] still in a text, once each ("[ ]" tick boxes aren't placeholders). */
export const bracketsLeft = (body: string) => [...new Set(Array.from(body.matchAll(/\[([A-Za-z][^[\]\n]{0,59})\]/g), (m) => m[0]))];

/** Things worth a second look that don't stop sending: fields sitting on top of the text. */
export function readinessWarnings(src: DocSource): string[] {
  if (src.pdf) return [];
  const l = layoutFor(src.body, rolesOf(src));
  const out: string[] = [];
  for (const f of src.fields) {
    const pg = l.pages[f.page - 1];
    if (!pg) continue;
    const fx = (f.x / 100) * PAGE_W, fy = (f.y / 100) * PAGE_H, fw = (f.w / 100) * PAGE_W, fh = (f.h / 100) * PAGE_H;
    const hit = textBoxes(pg).some((b) => Math.min(fx + fw, b.x + b.w) - Math.max(fx, b.x) > 6 && Math.min(fy + fh, b.y + b.h) - Math.max(fy, b.y) > 3);
    if (hit) out.push(`“${f.label}” on page ${f.page} covers some of the text. Move it onto a blank line or into the margin.`);
  }
  return out.slice(0, 5);
}

// ---------- what the links carry ----------

/** The exact text fingerprinted: the body, plus the page count and fields when there are any. */
export function signedText(body: string, fields: DocField[], pages: number): string {
  if (!fields.length) return body;
  const layout = tabOrder(fields).map((f) => [f.id, f.type, f.page, f.x, f.y, f.w, f.h, f.label, f.required, f.role, f.prefill, f.options ?? [], f.value ?? ""]);
  return `${body}\n\n--- ${pages} pages · fields ---\n${JSON.stringify(layout)}`;
}

export type Recipient = { role: SignerRole; personId?: string; name: string; email?: string };

export type SendContext = { recipients: Recipient[]; houseId?: string };

function bedLabel(s: AppState, h: House | undefined, personId?: string) {
  if (!h || !personId) return "";
  for (const r of h.rooms) for (const b of r.beds) if (b.memberId === personId) return `${r.name} · ${b.label}`;
  return "";
}

function longDay(day?: string) {
  if (!day) return "";
  const d = new Date(`${day}T12:00:00`);
  return Number.isNaN(d.getTime()) ? day : d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
}

/** A field's starting value from the records, or "" when the records don't have it. */
export function bindingValue(s: AppState, binding: Binding, role: SignerRole, ctx: SendContext, today: string): string {
  const rec = (r: SignerRole) => ctx.recipients.find((x) => x.role === r);
  const person = (r: SignerRole): Person | undefined => s.people.find((p) => p.id === rec(r)?.personId);
  const house = s.houses.find((h) => h.id === ctx.houseId);
  const memberId = rec("member")?.personId;
  const acct = s.accounts.filter((a) => a.personId === memberId).sort((a, b) => b.startOn.localeCompare(a.startOn))[0];
  switch (binding) {
    case "none": return "";
    case "signer.name": return rec(role)?.name ?? "";
    case "signer.email": return rec(role)?.email ?? person(role)?.email ?? "";
    case "signer.phone": return person(role)?.phone ?? "";
    case "signer.first": return rec(role)?.name ? firstName(rec(role)!.name) : "";
    case "house.price": {
      const beds = house?.rooms.flatMap((r) => r.beds) ?? [];
      const bed = beds.find((b) => b.memberId === memberId) ?? beds.filter((b) => b.price > 0).sort((a, b) => a.price - b.price)[0];
      return bed?.price ? `${fmtMoney(bed.price)} a month` : "";
    }
    case "member.name": return rec("member")?.name ?? "";
    case "member.email": return rec("member")?.email ?? person("member")?.email ?? "";
    case "member.phone": return person("member")?.phone ?? "";
    case "member.fee": return acct ? `${fmtMoney(acct.amount)} ${acct.plan === "monthly" ? "a month" : acct.plan === "weekly" ? "a week" : "every two weeks"}` : "";
    case "member.start": return longDay(acct?.startOn);
    case "landlord.name": return rec("landlord")?.name ?? "";
    case "landlord.email": return rec("landlord")?.email ?? person("landlord")?.email ?? "";
    case "landlord.phone": return person("landlord")?.phone ?? "";
    case "house.address": return house?.address ?? "";
    case "house.city": return house?.city ?? "";
    case "house.bed": return bedLabel(s, house, memberId);
    case "today": return longDay(today);
    default: return binding.startsWith("company.") ? companyBinding(s, binding) ?? "" : "";
  }
}

/** The source's fields with their starting values filled in from the records. */
export function prefill(s: AppState, fields: DocField[], ctx: SendContext, today: string): DocField[] {
  return fields.map((f) => {
    const { value: _old, ...rest } = f;
    void _old;
    const v = f.binding === "none" ? "" : bindingValue(s, f.binding, f.role, ctx, today);
    return v ? { ...rest, value: v.slice(0, 2000) } : rest;
  });
}

export const docSettings = (s: AppState): DocSettings => ({ ...DEFAULT_DOC_SETTINGS, senderName: s.org.ownerName, ...s.settings.docs });

/** Why these recipients can't be sent to yet, or null. */
export function recipientProblem(roles: SignerRole[], recipients: Recipient[]): string | null {
  for (const r of roles) {
    const x = recipients.find((y) => y.role === r);
    if (!x || x.name.trim().length < 2) return `Choose who signs as ${ROLE_LABEL[r].toLowerCase()}.`;
    if (x.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x.email)) return `Check the email for ${x.name}.`;
  }
  return null;
}

export type PlannedSend = { doc: Doc; requests: SignRequest[] };

// ---------- merge fields in the text: {company}, {house_address} ----------

/** Merge fields (starter-library.ts) and the record each one is filled from when the document is sent. */
export const TOKEN_BINDING: Record<string, Binding> = {
  company: "company.name", company_legal_name: "company.legalName", company_address: "company.address", company_email: "company.email",
  company_website: "company.website", phone: "company.phone", signer_name: "company.signer", signer_title: "company.signerTitle", sender_name: "company.signer",
  house_address: "house.address", house_area: "house.city", room_price: "house.price", move_in_date: "member.start", first_name: "signer.first", rent_amount: "member.fee",
  member_name: "member.name",
  // The same names messages use (workflows.ts TOKENS), so one {field} style works everywhere.
  address: "house.address", house_city: "house.city", bed: "house.bed", room: "house.bed", fee: "member.fee", start_date: "member.start",
  move_in: "member.start", owner_name: "signer.name", full_name: "signer.name", signer_email: "signer.email", signer_phone: "signer.phone",
  member_email: "member.email", member_phone: "member.phone", landlord_name: "landlord.name", landlord_email: "landlord.email",
  landlord_phone: "landlord.phone", company_phone: "company.phone", today: "today", date_sent: "today",
};

export const BLANK = "__________";

/** Swaps {merge_field}s for values. With `blankRest`, any left over becomes a blank line to fill in. */
export function fillTokens(text: string, values: Record<string, string | undefined>, blankRest = false): string {
  return text.replace(/\{([a-z_]+)\}/g, (all, k: string) => values[k] || (blankRest ? BLANK : all));
}

/** The merge fields still in a text, once each. */
export const tokensIn = (text: string) => [...new Set(Array.from(text.matchAll(/\{([a-z_]+)\}/g), (m) => m[1]))];

/**
 * What each merge field in the text becomes for this send: the company's own details (Settings ›
 * Business setup), then what the records say about these signers and this house, then anything
 * the sender typed in (`extra`) for a field CoBunk couldn't fill. Only fields with a value.
 */
export function mergeValues(s: AppState, src: Pick<DocSource, "body" | "roles" | "fields">, ctx: SendContext, today: string, extra: Record<string, string> = {}): Record<string, string> {
  const role = rolesOf(src)[0] ?? "member";
  const values: Record<string, string> = { ...companyValues(s) };
  const fee = s.settings.money?.lateFee;
  if (fee) values.late_fee = fmtMoney(fee);
  for (const k of tokensIn(src.body)) {
    const b = TOKEN_BINDING[k];
    if (b) values[k] = bindingValue(s, b, role, ctx, today) || values[k] || "";
  }
  for (const [k, v] of Object.entries(extra)) if (v.trim()) values[k] = v.trim().slice(0, 300);
  return Object.fromEntries(Object.entries(values).filter(([, v]) => !!v));
}

/** The text as sent: merge fields filled in from the records (and `extra`), anything unknown left as a blank. */
export function sendBody(s: AppState, src: Pick<DocSource, "body" | "pdf" | "roles" | "fields">, ctx: SendContext, today: string, extra: Record<string, string> = {}): string {
  if (src.pdf) return src.body;
  return fillTokens(src.body, mergeValues(s, src, ctx, today, extra), true);
}

/** Pages of the text as sent (never fewer than the source has, so no field loses its page). */
export const sendPages = (src: Pick<DocSource, "body" | "extraPages" | "pdf" | "roles" | "fields">, body: string) =>
  src.pdf ? src.pdf.pages : Math.max(sourcePages(src), pageCount(body, src.extraPages, rolesOf(src)));

export type SendPlan = {
  docId: string;
  source: DocSource;
  ctx: SendContext;
  /** One per role, in signing order. */
  tokens: string[];
  /** fingerprint(signedText(...)) of the prefilled fields. */
  hash: string;
  fields: DocField[];
  settings: DocSettings;
  /** An uploaded PDF: where the signers' copy was saved. */
  pdfPath?: string;
};

/** The sent document and one signing request per signer. */
export function planSend(s: AppState, p: SendPlan, now: string): PlannedSend {
  const today = dayString(new Date(now));
  const roles = rolesOf(p.source);
  const body = sendBody(s, p.source, p.ctx, today);
  const pages = sendPages(p.source, body);
  const signers: DocSigner[] = roles.map((role, i) => {
    const r = p.ctx.recipients.find((x) => x.role === role)!;
    const sg: DocSigner = { id: `${p.docId}-s${i + 1}`, role, name: r.name.trim(), order: i + 1, token: p.tokens[i], status: "sent" };
    if (r.personId) sg.personId = r.personId;
    if (r.email) sg.email = r.email.trim();
    return sg;
  });
  const expiresOn = p.settings.expireDays > 0 ? addDays(today, p.settings.expireDays) : undefined;
  const main = signers.find((x) => x.role !== "company" && x.personId) ?? signers.find((x) => x.personId);
  const brand = brandOf(s);
  const esign: DocEsign = {
    sourceId: p.source.id, fields: p.fields, pages, inOrder: p.source.inOrder, signers, brand, roles,
    ...(p.source.pdf && p.source.letterheadOnPdf ? { pdfLetterhead: true } : {}),
    ...(!p.source.pdf && p.source.noLetterhead ? { noLetterhead: true } : {}),
    events: [{ at: now, what: "Sent for signing" }],
    ...(expiresOn ? { expiresOn } : {}),
    ...(p.source.pdf && p.pdfPath ? { pdf: { path: p.pdfPath, sha: p.source.pdf.sha, name: p.source.pdf.name, pages } } : {}),
  };
  const doc: Doc = {
    id: p.docId, orgId: s.org.id, template: p.source.template ?? "custom", title: p.source.title.trim(),
    status: "sent", sentOn: today, body, hash: p.hash, esign, createdAt: now,
  };
  if (main?.personId) doc.personId = main.personId;
  if (p.ctx.houseId) doc.houseId = p.ctx.houseId;
  const sigTypes = [p.settings.typed ? "typed" : null, p.settings.drawn ? "drawn" : null].filter(Boolean) as ("typed" | "drawn")[];
  const requests: SignRequest[] = signers.map((sg, i) => {
    const r: SignRequest = {
      token: sg.token, orgId: s.org.id, docId: doc.id, title: doc.title, orgName: s.org.name, signerName: sg.name,
      body, hash: p.hash, both: false, createdAt: now,
      fields: p.fields, pages, role: sg.role, step: sg.order, of: signers.length,
      consent: p.settings.consent, sigTypes: sigTypes.length ? sigTypes : ["typed"],
      brand, roles,
    };
    if (esign.pdfLetterhead) r.pdfLetterhead = true;
    if (esign.noLetterhead) r.noLetterhead = true;
    if (p.source.inOrder && i > 0) r.after = signers[i - 1].token;
    if (expiresOn) r.expiresAt = `${expiresOn}T23:59:59.000Z`;
    if (esign.pdf) { r.pdfPath = esign.pdf.path; r.pdfHash = esign.pdf.sha; }
    return r;
  });
  return { doc, requests };
}

// ---------- signing ----------

/** The fields this signer fills in, in tab order. */
export const myFields = (fields: DocField[], role?: SignerRole) => tabOrder(fields.filter((f) => f.role === role));

/** A field filled in automatically: the date it's signed. */
export const autoFilled = (f: DocField) => f.type === "date_signed";

/** Why one value isn't right for its field, or null. */
export function valueProblem(f: DocField, v: string | undefined): string | null {
  const t = (v ?? "").trim();
  if (autoFilled(f) || f.type === "signature" || f.type === "initials") return null;
  if (!t) {
    if (!f.required) return null;
    return f.type === "dropdown" ? `Choose one for “${f.label}”.` : f.type === "checkbox" ? `Tick “${f.label}”.` : f.type === "date" ? `Pick a date for “${f.label}”.` : `Fill in “${f.label}”.`;
  }
  if (t.length > 2000) return `“${f.label}” is too long.`;
  if (f.type === "checkbox") return t === "yes" || !f.required ? null : `Tick “${f.label}”.`;
  if (f.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t)) return `Check the email in “${f.label}”.`;
  if (f.type === "phone" && t.replace(/\D/g, "").length < 7) return `Check the phone number in “${f.label}”.`;
  if (f.type === "date" && Number.isNaN(new Date(t).getTime())) return `Pick a date for “${f.label}”.`;
  if (f.type === "dropdown" && !(f.options ?? []).includes(t)) return `Choose one for “${f.label}”.`;
  return null;
}

export type Signing = { name: string; values: Record<string, string>; method: "typed" | "drawn"; signature?: string; initials?: string; agreed: boolean };

/** Everything wrong with a signer's answers, in tab order. Empty when they can sign. */
export function signingProblems(fields: DocField[], role: SignerRole | undefined, a: Signing, consent: boolean): string[] {
  const out: string[] = [];
  const mine = myFields(fields, role);
  const n = a.name.trim();
  if (n.length < 2 || n.length > 100 || !/[A-Za-z]/.test(n)) out.push("Type your full name.");
  if (mine.some((f) => f.type === "signature") && a.method === "drawn" && !a.signature) out.push("Draw your signature.");
  if (mine.some((f) => f.type === "initials" && f.required) && a.method === "typed" && !(a.initials ?? "").trim()) out.push("Add your initials.");
  for (const f of mine) {
    const p = valueProblem(f, a.values[f.id]);
    if (p) out.push(p);
  }
  if (consent && !a.agreed) out.push("Tick the box to agree to sign electronically.");
  return out;
}

/** Initials from a name: "Ana María López" → "AML". */
export const initialsOf = (name: string) => name.trim().split(/\s+/).filter(Boolean).map((w) => w[0]!.toUpperCase()).join("").slice(0, 4);

/** The values saved with a signature: what they typed, plus initials (a typed signature). */
export function valuesToSave(fields: DocField[], role: SignerRole | undefined, a: Signing): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of myFields(fields, role)) {
    if (autoFilled(f) || f.type === "signature") continue;
    if (f.type === "initials") {
      if (a.method === "typed") out[f.id] = (a.initials || initialsOf(a.name)).slice(0, 6);
      continue;
    }
    const v = (f.prefill === "locked" && f.value ? f.value : a.values[f.id] ?? f.value ?? "").trim();
    if (v) out[f.id] = v.slice(0, 2000);
  }
  return out;
}

// ---------- the team's copy ----------

const sameSigner = (a: DocSigner, b: DocSigner) =>
  a.status === b.status && a.openedAt === b.openedAt && a.signedAt === b.signedAt && a.declinedAt === b.declinedAt
  && JSON.stringify(a.devices ?? {}) === JSON.stringify(b.devices ?? {});

/** Copies opens, signatures and declines from the requests onto one sent document. Same object if nothing's new. */
export function mergeSigners(d: Doc, reqs: SignRequest[]): Doc {
  const e = d.esign;
  if (!e) return d;
  let changed = false;
  const signers = e.signers.map((sg) => {
    const r = reqs.find((x) => x.token === sg.token && x.docId === d.id);
    if (!r) return sg;
    const next: DocSigner = { ...sg };
    if (r.openedAt && !next.openedAt) next.openedAt = r.openedAt;
    if (r.signedAt && r.signedName && !next.signedAt) {
      Object.assign(next, { signedAt: r.signedAt, signedName: r.signedName, method: r.method ?? "typed", values: r.values ?? {} });
      if (r.signature) next.signature = r.signature;
    }
    if (r.declinedAt && !next.declinedAt && !next.signedAt) {
      next.declinedAt = r.declinedAt;
      if (r.declineReason) next.declineReason = r.declineReason;
    }
    next.status = next.signedAt ? "signed" : next.declinedAt ? "declined" : next.openedAt ? "opened" : "sent";
    if (r.devices && Object.keys(r.devices).length) next.devices = { ...sg.devices, ...r.devices };
    if (sameSigner(next, sg)) return sg;
    changed = true;
    return next;
  });
  return changed ? { ...d, esign: { ...e, signers } } : d;
}

/** The document's status from its signers. */
export function statusFromSigners(e: DocEsign): Doc["status"] {
  if (e.voidedAt) return "voided";
  if (e.signers.some((x) => x.status === "declined")) return "declined";
  if (e.signers.every((x) => x.status === "signed")) return "signed";
  if (e.signers.some((x) => x.status === "opened" || x.status === "signed")) return "opened";
  return "sent";
}

/** Where a sent document stands, as the Documents page shows it. */
export type Stage = "draft" | "sent" | "opened" | "waiting_for_others" | "completed" | "declined" | "expired" | "voided";

export function stageOf(d: Doc, today: string): Stage {
  const e = d.esign;
  if (d.status === "voided") return "voided";
  if (d.status === "declined") return "declined";
  if (d.status === "signed" || d.status === "signed_both") return "completed";
  if (d.status === "draft") return "draft";
  if (e?.expiresOn && today > e.expiresOn) return "expired";
  if (e && e.signers.some((x) => x.status === "signed")) return "waiting_for_others";
  return d.status === "opened" ? "opened" : "sent";
}

export const STAGE_LABEL: Record<Stage, { text: string; tone: string }> = {
  draft: { text: "Not sent", tone: "" },
  sent: { text: "Sent", tone: "b" },
  opened: { text: "Opened", tone: "y" },
  waiting_for_others: { text: "Waiting for others", tone: "y" },
  completed: { text: "Completed", tone: "g" },
  declined: { text: "Declined", tone: "r" },
  expired: { text: "Expired", tone: "r" },
  voided: { text: "Voided", tone: "" },
};

/** Who's up next: the first signer who hasn't signed (everyone, in any order). */
export function waitingOn(d: Doc): DocSigner[] {
  const e = d.esign;
  if (!e) return [];
  const left = e.signers.filter((x) => x.status !== "signed" && x.status !== "declined");
  return e.inOrder ? left.slice(0, 1) : left;
}

/** Whether a reminder is due today, by Documents › Settings. */
export function reminderDue(d: Doc, cfg: DocSettings, today: string): boolean {
  const st = stageOf(d, today);
  if (st !== "sent" && st !== "opened" && st !== "waiting_for_others") return false;
  const sent = d.remindedOn ?? d.sentOn;
  if (!sent) return false;
  const count = d.esign?.reminders ?? (d.remindedOn ? 1 : 0);
  if (count >= cfg.maxReminders) return false;
  const wait = d.remindedOn ? cfg.reminderEveryDays : cfg.firstReminderDays;
  return addDays(sent, wait) <= today;
}

export type AuditEntry = { at: string; what: string; who?: string; from?: string };

/** Everything that happened to a sent document, oldest first. Times are the server's for the signers. */
export function auditTrail(d: Doc): AuditEntry[] {
  const out: AuditEntry[] = [{ at: d.createdAt, what: "Created" }];
  const e = d.esign;
  if (!e) {
    if (d.sentOn) out.push({ at: `${d.sentOn}T12:00:00.000Z`, what: "Sent" });
    if (d.signedAt) out.push({ at: d.signedAt, what: "Signed", who: d.signedName });
    if (d.teamSignedAt) out.push({ at: d.teamSignedAt, what: "Countersigned", who: d.teamName });
    return out;
  }
  for (const ev of e.events) out.push({ at: ev.at, what: ev.what });
  for (const sg of e.signers) {
    const role = ROLE_LABEL[sg.role].toLowerCase();
    const from = (k: keyof NonNullable<DocSigner["devices"]>) => (sg.devices?.[k] ? { from: deviceLabel(sg.devices[k]!) } : {});
    if (sg.openedAt) out.push({ at: sg.openedAt, what: `Opened (${role})`, who: sg.name, ...from("opened") });
    if (sg.signedAt) out.push({ at: sg.signedAt, what: `Signed (${role}, ${sg.method === "drawn" ? "drawn" : "typed"} signature)`, who: sg.signedName ?? sg.name, ...from("signed") });
    if (sg.declinedAt) out.push({ at: sg.declinedAt, what: `Declined (${role})${sg.declineReason ? `: “${sg.declineReason}”` : ""}`, who: sg.name, ...from("declined") });
  }
  if (d.status === "signed" && e.signers.every((x) => x.signedAt)) {
    const last = e.signers.map((x) => x.signedAt!).sort().pop()!;
    out.push({ at: last, what: "Completed: everyone signed" });
  }
  return out.sort((a, b) => a.at.localeCompare(b.at));
}

/** One step of the team's, added to the trail. */
export const withEvent = (e: DocEsign, ev: DocEvent): DocEsign => ({ ...e, events: [...e.events, ev] });

// ---------- starting points ----------

/** One line of a signer's signature block, as a spot for a field (percent of the page). */
export type BlockSlot = { role: SignerRole; kind: SlotKind; type: FieldType; page: number; x: number; y: number; w: number; h: number };

/** The field that goes on each line of a signature block: Signature, Printed name, Title, Date. */
const SLOT_TYPE: Record<SlotKind, FieldType> = { signature: "signature", name: "full_name", title: "text", date: "date_signed" };
/** Fields that count as filling a line already (someone may have put a Date on the Date line). */
const SLOT_FITS: Record<SlotKind, FieldType[]> = { signature: ["signature"], name: ["full_name", "text"], title: ["text"], date: ["date_signed", "date"] };

function slotsOf(body: string, roles: SignerRole[]): BlockSlot[] {
  const l = layoutFor(body, roles);
  const out: BlockSlot[] = [];
  for (const slot of l.slots) {
    const party = l.parties[slot.party];
    const role = party?.role !== undefined ? roles[party.role] : undefined;
    if (!role) continue;
    out.push({ role, kind: slot.kind, type: SLOT_TYPE[slot.kind], page: slot.page, x: round(toPctX(slot.x)), y: round(toPctY(slot.y)), w: round(toPctX(slot.w)), h: round(toPctY(slot.h)) });
  }
  return out;
}

/** The lines of every signer's signature block on a written document (none on an uploaded PDF). */
export const blockSlots = (src: Pick<DocSource, "body" | "pdf" | "roles" | "fields">): BlockSlot[] => (src.pdf ? [] : slotsOf(src.body, rolesOf(src)));

/** The field for one line of a signature block. */
export function slotField(sl: BlockSlot, id: string): DocField {
  const base = newField(id, sl.type, sl.role, sl.page, 0, 0);
  return {
    ...base,
    x: sl.x, y: sl.y, w: sl.w, h: sl.h,
    label: sl.kind === "signature" ? `${ROLE_LABEL[sl.role]} signature` : sl.kind === "name" ? `${ROLE_LABEL[sl.role]} name` : sl.kind === "title" ? "Title" : "Date signed",
    ...(sl.kind === "title" ? { binding: "company.signerTitle" as Binding, required: true } : {}),
  };
}

/** A field sitting on a block's line: the same signer, a field that fits the line, overlapping it. */
export function sitsOn(f: Pick<DocField, "role" | "type" | "page" | "x" | "y" | "w" | "h">, sl: BlockSlot): boolean {
  if (f.role !== sl.role || f.page !== sl.page || !SLOT_FITS[sl.kind].includes(f.type)) return false;
  const padX = 1.5, padY = 0.9;
  return f.x < sl.x + sl.w + padX && f.x + f.w > sl.x - padX && f.y < sl.y + sl.h + padY && f.y + f.h > sl.y - padY;
}

/** The fields a template starts with: a name, signature and date for each signer, below the text. */
export function starterFields(body: string, roles: SignerRole[], _extraPages: number, id: (i: number) => string): DocField[] {
  void _extraPages;
  return slotsOf(body, roles).map((sl, i) => slotField(sl, id(i)));
}

/**
 * Fields for signature blocks that have none yet (a block printed on the page with nothing placed
 * on it), for `only` these signers or all of them. A signer who already has a signature somewhere
 * else doesn't get a second one, and a block with any of its fields placed is left as it is.
 */
export function missingBlockFields(src: Pick<DocSource, "body" | "pdf" | "roles" | "fields">, id: () => string, only?: SignerRole[]): DocField[] {
  const slots = blockSlots(src);
  const out: DocField[] = [];
  for (const role of [...new Set(slots.map((sl) => sl.role))]) {
    if (only && !only.includes(role)) continue;
    const mine = slots.filter((sl) => sl.role === role);
    if (mine.some((sl) => src.fields.some((f) => sitsOn(f, sl)))) continue;
    const signs = src.fields.some((f) => f.role === role && f.type === "signature");
    for (const sl of mine) if (!(sl.kind === "signature" && signs)) out.push(slotField(sl, id()));
  }
  return out;
}

/** The signers whose signature block is only printed on the page, with no fields on it. */
export const emptyBlocks = (src: Pick<DocSource, "body" | "pdf" | "roles" | "fields">): SignerRole[] =>
  [...new Set(missingBlockFields(src, () => "").map((f) => f.role))];

/**
 * When the text or the signers change, the signature blocks move (a longer text pushes them down,
 * a new signing order swaps them). Fields that sat on a block's line go with it, keeping any nudge
 * they had; every other field stays where it was put.
 */
export function followBlocks(prev: Pick<DocSource, "body" | "pdf" | "roles" | "fields">, next: Pick<DocSource, "body" | "pdf" | "roles" | "fields">): DocField[] {
  if (prev.pdf || next.pdf) return next.fields;
  const from = blockSlots(prev);
  const to = blockSlots(next);
  return next.fields.map((f) => {
    const a = from.find((sl) => sitsOn(f, sl));
    const b = a && to.find((sl) => sl.role === a.role && sl.kind === a.kind);
    if (!a || !b || (a.page === b.page && a.x === b.x && a.y === b.y)) return f;
    return { ...f, page: b.page, x: round(clamp(f.x + b.x - a.x, 0, 100 - f.w)), y: round(clamp(f.y + b.y - a.y, 0, 100 - f.h)) };
  });
}

/** The fields a sample of a field type shows in the editor before anyone fills it in. */
export function placeholderFor(f: DocField): string {
  if (f.type === "date_signed") return "Date signed";
  if (f.type === "checkbox") return "";
  return f.label;
}

// ---------- the company's own templates ----------

export const IMPORT_TYPES = ".txt,.md,.markdown,.html,.htm,text/plain,text/markdown,text/html";
export const MAX_IMPORT_BYTES = 2_000_000;
export const MAX_TEXT = 60000;

export type ImportKind = "txt" | "md" | "html";

export function importKind(fileName: string): ImportKind | null {
  const ext = fileName.toLowerCase().match(/\.([a-z]+)$/)?.[1];
  if (ext === "txt") return "txt";
  if (ext === "md" || ext === "markdown") return "md";
  if (ext === "html" || ext === "htm") return "html";
  return null;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", bull: "•", copy: "©", reg: "®", sect: "§" };

function decodeEntities(t: string) {
  return t.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : "";
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

function fromHtml(html: string) {
  let t = html.replace(/<!--[\s\S]*?-->/g, "").replace(/<(script|style|head|noscript|svg|iframe)[\s\S]*?<\/\1\s*>/gi, "");
  t = t.replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, (_, x: string) => `\n\n# ${x.replace(/<[^>]+>/g, "").trim()}\n\n`);
  t = t.replace(/<h[2-6][^>]*>([\s\S]*?)<\/h[2-6]>/gi, (_, x: string) => `\n\n## ${x.replace(/<[^>]+>/g, "").trim()}\n\n`);
  t = t.replace(/<br\s*\/?>/gi, "\n").replace(/<li[^>]*>/gi, "\n• ").replace(/<\/(p|div|li|tr|table|ul|ol|blockquote|section|article)>/gi, "\n\n").replace(/<\/t[dh]>/gi, "  ");
  t = t.replace(/<[^>]+>/g, "");
  return decodeEntities(t).replace(/[ \t]*\n[ \t]*/g, "\n");
}

function fromMarkdown(md: string) {
  const out: string[] = [];
  let fence = false;
  for (const raw of md.split("\n")) {
    let line = raw;
    if (/^\s*(```|~~~)/.test(line)) { fence = !fence; continue; }
    if (!fence) {
      // A rule made of dashes or stars. Underscores stay: they're blanks to fill in.
      if (/^\s*([-*])(\s*\1){2,}\s*$/.test(line)) line = "";
      if (/^\s{0,3}#{1,6}\s/.test(line)) line = line.replace(/^\s{0,3}#\s+/, "# ").replace(/^\s{0,3}#{2,6}\s+/, "## ").replace(/\s+#+\s*$/, "");
      line = line.replace(/^\s{0,3}>\s?/, "").replace(/^\s*[-*+]\s+/, "• ");
      line = line.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1 ($2)");
      // Bold and italics, but never the blanks to fill in (__________).
      line = line.replace(/\*\*([^*]+)\*\*/g, "$1").replace(/(^|[^\w_])__([^_\s][^_]*?)__(?=[^\w_]|$)/g, "$1$2").replace(/(^|[^\w*])\*([^*\s][^*]*?)\*(?=[^\w*]|$)/g, "$1$2").replace(/`([^`]+)`/g, "$1");
    }
    out.push(line);
  }
  return out.join("\n");
}

/** A file or pasted text as plain document text: headings kept as # lines, blanks (_____) kept. */
export function cleanImport(text: string, kind: ImportKind = "txt"): { text: string; cut: boolean } {
  let t = text.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  if (kind === "html") t = fromHtml(t);
  else if (kind === "md") t = fromMarkdown(t);
  t = t.replace(/\t/g, "    ").replace(/[​-‍⁠­]/g, "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").replace(/ /g, " ");
  t = t.split("\n").map((l) => l.replace(/\s+$/, "")).join("\n").replace(/\n{3,}/g, "\n\n").trim();
  if (t.length <= MAX_TEXT) return { text: t, cut: false };
  const at = t.lastIndexOf("\n\n", MAX_TEXT);
  return { text: t.slice(0, at > MAX_TEXT * 0.8 ? at : MAX_TEXT).trimEnd(), cut: true };
}

export type WordFlag = { text: string; why: string; fix: string };

/** Wording worth a second look in a document: the fair housing check plus claims CoBunk never makes. Warns only. */
export function wordingFlags(text: string, check: (t: string) => WordFlag[]): WordFlag[] {
  const out = check(text);
  const more: [RegExp, string, string][] = [
    [/\bno (felons?|felonies|criminal (record|history|background)s?|convictions?|ex[- ]?offenders?)\b/i, "A blanket ban on criminal history can be illegal.", "Use your written screening rules, looked at case by case."],
    [/\bguarantee(d|s)?\b/i, "Don't promise results, approvals or rent.", "Take it out."],
    [/\bVA[- ]approved\b/i, "Don't claim an approval you don't have.", "Take it out."],
    [/\b(24\/7 )?(supervision|supervised|personal care|care services)\b/i, "CoBunk homes don't offer care or supervision.", "Take it out."],
    [/\b(adults|seniors|women|men|veterans|singles) only\b/i, "Names who can live there.", "Describe the home, not the people."],
  ];
  for (const [re, why, fix] of more) {
    const m = text.match(re);
    if (m && !out.some((o) => o.text.toLowerCase() === m[0].toLowerCase())) out.push({ text: m[0], why, fix });
  }
  return out;
}
