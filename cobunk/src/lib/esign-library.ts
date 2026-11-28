// CoBunk's built-in templates for Documents › Create new document: the original DOC_TEMPLATES
// (drafted from the records by doc-drafts.ts) and the starter documents (starter-library.ts, with
// {merge_field}s). The company's own templates are its source documents marked `imported`.

import type { AppState, House, Person } from "./types";
import type { DocCategory, SignerRole } from "./esign-types";
import { DOC_TEMPLATES } from "./run-data";
import { STARTER_DOCS } from "./starter-library";
import { docDraft } from "./doc-drafts";
import { BLANK, fillTokens } from "./esign";
import { companyValues } from "./company-profile";
import { lpMarkup, lpTemplates } from "./launch-pack-docs";

export type BuiltIn = {
  key: string;
  title: string;
  what: string;
  category: DocCategory;
  /** "lawyer": shows "Have a lawyer review". */
  status: "ready" | "lawyer";
  /** Who signs, in order. Empty: a document to print or hand out, not to sign. */
  roles: SignerRole[];
  from: "draft" | "starter" | "pack";
  /** Launch Pack templates: her note on it, whether its wording needs a check, the original PDF. */
  note?: string;
  checkWording?: boolean;
  pdf?: string;
  /** Only a PDF: it's added as an uploaded PDF, not as text. */
  pdfOnly?: boolean;
  kind?: "document" | "guide";
};

const rolesFor = (group: "members" | "landlords", signs: "one" | "both" | "none"): SignerRole[] =>
  signs === "none" ? [] : group === "landlords" ? (signs === "both" ? ["landlord", "company"] : ["landlord"]) : signs === "both" ? ["member", "company"] : ["member"];

export const BUILT_INS: BuiltIn[] = [
  ...DOC_TEMPLATES.filter((t) => t.signs !== "none" && (t.status !== "tool" || t.key === "rules")).map((t): BuiltIn => ({
    key: t.key, title: t.title, what: t.what, category: t.group, status: t.status === "lawyer" ? "lawyer" : "ready", roles: rolesFor(t.group, t.signs), from: "draft",
  })),
  ...STARTER_DOCS.map((t): BuiltIn => ({
    key: t.key, title: t.title, what: t.what, category: t.group, status: t.status, roles: rolesFor(t.group, t.signs), from: "starter",
  })),
  // The Everything Done-for-You Launch Pack, in course order (launch-pack-docs.ts).
  ...lpTemplates().map((t): BuiltIn => ({
    key: t.key, title: t.title, what: t.note ?? (t.file.kind === "guide" ? "A guide to print or share." : "A document from the course."),
    category: t.category, status: t.roles.length ? "lawyer" : "ready", roles: t.roles, from: "pack", kind: t.file.kind === "guide" ? "guide" : "document",
    ...(t.note ? { note: t.note } : {}), ...(t.checkWording ? { checkWording: true } : {}), ...(t.file.pdf ? { pdf: t.file.pdf } : {}), ...(t.pdfOnly ? { pdfOnly: true } : {}),
  })),
];

export type CompanyValues = { applicationLink?: string };

/**
 * The text a built-in template starts with. Drafts fill in what the records know about the person
 * and house. Starter documents fill in the company's own details now; the house and person merge
 * fields ({house_address}, {room_price}, {first_name}…) stay, and are filled in when it's sent.
 * The company's details come from its profile (Settings › Business setup).
 */
export function builtInBody(s: AppState, key: string, c: CompanyValues = {}, person?: Person, house?: House): string {
  const co = companyValues(s);
  const pack = lpTemplates().find((t) => t.key === key);
  // Her words as written; the company's details fill in now, the rest when it's sent.
  if (pack) return pack.pdfOnly ? "" : fillTokens(lpMarkup(pack.file), { ...co, company: co.company ?? s.org.name });
  const starter = STARTER_DOCS.find((t) => t.key === key);
  if (!starter) return docDraft(s, key, person, house);
  return fillTokens(starter.body, {
    ...co,
    company: co.company ?? s.org.name,
    sender_name: co.sender_name ?? s.org.ownerName,
    application_link: co.application_link ?? c.applicationLink,
    // No company phone in the profile yet: a blank the editor fills in once.
    phone: co.phone ?? BLANK,
    house_address: house ? `${house.address}, ${house.city}` : undefined,
    house_area: house?.city,
  });
}
