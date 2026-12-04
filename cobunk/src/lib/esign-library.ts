// CoBunk's built-in templates for Documents › Create new document: the original documents
// (launch-pack-docs.ts), word for word. The company's own templates are its source documents.

import type { AppState } from "./types";
import type { DocCategory, SignerRole } from "./esign-types";
import { fillTokens } from "./esign";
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
  from: "pack";
  /** A note on how to use it, whether its wording needs a check, the original PDF. */
  note?: string;
  checkWording?: boolean;
  pdf?: string;
  /** Only a PDF: it's added as an uploaded PDF, not as text. */
  pdfOnly?: boolean;
  kind?: "document" | "guide";
};

export const BUILT_INS: BuiltIn[] = [
  ...lpTemplates().map((t): BuiltIn => ({
    key: t.key, title: t.title, what: t.note ?? (t.roles.length ? "Ready to fill in and send for signatures." : "To print, share or keep for your records."),
    category: t.category, status: t.roles.length ? "lawyer" : "ready", roles: t.roles, from: "pack", kind: t.file.kind === "guide" ? "guide" : "document",
    ...(t.note ? { note: t.note } : {}), ...(t.checkWording ? { checkWording: true } : {}), ...(t.file.pdf ? { pdf: t.file.pdf } : {}), ...(t.pdfOnly ? { pdfOnly: true } : {}),
  })),
];

export type CompanyValues = { applicationLink?: string };

/** The text a built-in template starts with: the original words, with the company's details filled in. */
export function builtInBody(s: AppState, key: string, _c: CompanyValues = {}, ..._rest: unknown[]): string {
  const co = companyValues(s);
  const pack = lpTemplates().find((t) => t.key === key);
  if (!pack || pack.pdfOnly) return "";
  return fillTokens(lpMarkup(pack.file), { ...co, company: co.company ?? s.org.name });
}
