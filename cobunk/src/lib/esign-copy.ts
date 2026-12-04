// The signed PDF, made the same way by the server (functions/src/esign.ts, as soon as the last
// person signs) and by a team app (DocViewer.tsx: in sample mode, or as a fallback when the server
// hasn't done it). An uploaded PDF is checked against its fingerprint and stamped; a written
// document is checked against its fingerprint and drawn page by page. Both end with the audit page.

import type { AppState, Doc } from "./types";
import { layoutFor, plainBrand, signedText } from "./esign";
import { renderTextPdf, sha256Bytes, stampSignedPdf } from "./esign-pdf";
import { fingerprint } from "./signing";

/** Documents due their signed PDF: everyone signed, not voided, none made yet. */
export const pdfDue = (d: Doc) => !!d.esign && !d.esign.voidedAt && d.status === "signed" && !d.esign.signedFile && (!!d.esign.pdf || !!d.hash);

/** When the last person signed. */
export const completedAt = (d: Doc) => (d.esign?.signers ?? []).map((x) => x.signedAt ?? "").sort().pop() ?? "";

export const signedName = (d: Pick<Doc, "title">) => `${d.title} (signed).pdf`;

/** The signed PDF's bytes and their SHA-256. `original` reads an uploaded PDF from storage. */
export async function signedPdf(state: Pick<AppState, "org">, d: Doc, original: (path: string) => Promise<Uint8Array>): Promise<{ bytes: Uint8Array; sha: string }> {
  const e = d.esign!;
  const brand = e.brand ?? plainBrand(state.org.name);
  const base = {
    id: d.id, title: d.title, orgName: brand.legalName, fields: e.fields, signers: e.signers, events: e.events,
    sentAt: e.events[0]?.at ?? d.createdAt, brand,
  };
  let bytes: Uint8Array;
  if (e.pdf) {
    const buf = await original(e.pdf.path);
    if ((await sha256Bytes(buf)) !== e.pdf.sha) throw new Error("The PDF that was sent no longer matches its fingerprint.");
    bytes = await stampSignedPdf(buf, { ...base, sha: e.pdf.sha, pdfName: e.pdf.name, letterhead: !!e.pdfLetterhead });
  } else {
    const body = d.body ?? "";
    if ((await fingerprint(signedText(body, e.fields, e.pages))) !== d.hash) throw new Error("The document's text no longer matches its fingerprint.");
    const roles = e.roles ?? e.signers.map((x) => x.role);
    const pages = await renderTextPdf(layoutFor(body, roles, brand.legalName), brand, d.title, e.pages, !!e.noLetterhead);
    bytes = await stampSignedPdf(pages, { ...base, sha: d.hash!, written: true });
  }
  return { bytes, sha: await sha256Bytes(bytes) };
}
