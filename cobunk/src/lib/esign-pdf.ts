// Uploaded PDFs as documents with fields. Fields sit at percentages of each page, like text
// documents; here they're turned into PDF points (origin at the bottom left) to stamp the filled
// values, signatures and dates onto the pages with pdf-lib once everyone has signed, followed by
// an audit certificate page. pdf-lib is loaded only when a PDF is stamped (see stampSignedPdf).
// Tests: esign-pdf.test.ts.

import type { DocBrand, DocField, DocSigner, DocEvent } from "./esign-types";
import { ROLE_LABEL, deviceLabel } from "./esign-types";
import type { Layout } from "./doc-layout";
import { CONTENT_W, FOOTER_Y, LETTERHEAD_H, LETTERHEAD_TOP, MARGIN, PAGE_H, PAGE_W, RUNNING_Y } from "./doc-layout";
import type { PDFDocument as PDFDoc, PDFFont, PDFPage, PDFImage } from "pdf-lib";

/** The signers' copy of the PDF: one per sent document, at a long random key, readable with the link. */
export const signingPdfPath = (orgId: string, key: string) => `signingFiles/${orgId}/${key}/document.pdf`;

/** SHA-256 of the file's bytes, as 64 hex characters. */
export async function sha256Bytes(bytes: ArrayBuffer | Uint8Array): Promise<string> {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const buf = await crypto.subtle.digest("SHA-256", data as BufferSource);
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** The text signed for a PDF: what it is and its fingerprint, so the link's hash covers the file. */
export const pdfBody = (title: string, fileName: string, sha: string) =>
  `PDF document “${title.trim()}” (${fileName}). SHA-256 of the PDF file: ${sha}.`;

export type Rect = { x: number; y: number; w: number; h: number };

/** A field's box in PDF points. Fields measure from the top left; PDFs from the bottom left. */
export function fieldRect(f: Pick<DocField, "x" | "y" | "w" | "h">, pageW: number, pageH: number): Rect {
  const w = (f.w / 100) * pageW;
  const h = (f.h / 100) * pageH;
  return { x: (f.x / 100) * pageW, y: pageH - (f.y / 100) * pageH - h, w, h };
}

/** The biggest font size (up to max) at which the text fits the box's width and height. */
export function fitSize(text: string, boxW: number, boxH: number, widthAt1: (t: string) => number, max = 12, min = 5): number {
  const byH = boxH * 0.72;
  const w1 = widthAt1(text) || 1;
  const byW = (boxW - 4) / w1;
  return Math.max(min, Math.min(max, byH, byW));
}

const when = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.toISOString().slice(0, 10)} ${d.toISOString().slice(11, 19)} UTC`;
};

/** The date shown in a "Date signed" field. */
export const signedDay = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
};

export type StampDoc = {
  id: string;
  title: string;
  orgName: string;
  fields: DocField[];
  signers: DocSigner[];
  events: DocEvent[];
  sentAt: string;
  /** SHA-256 of the original PDF, or for a written document the fingerprint of its text and fields. */
  sha: string;
  /** The uploaded PDF's file name; none for a written document. */
  pdfName?: string;
  /** The company's letterhead: a running header on the audit pages, and on page 1 of an uploaded PDF when `letterhead`. */
  brand?: DocBrand;
  letterhead?: boolean;
  /** A written document drawn by renderTextPdf: its pages already carry the letterhead and headers. */
  written?: boolean;
};

/** What goes on one field: text, a tick, or a signature (drawn image or typed name). */
export type Mark =
  | { kind: "text"; text: string; script?: boolean }
  | { kind: "check" }
  | { kind: "image"; dataUrl: string };

/** What each field shows on the signed copy, from who filled it in. Nothing for an empty optional one. */
export function markFor(f: DocField, signers: DocSigner[]): Mark | null {
  const sg = signers.find((x) => x.role === f.role);
  const v = sg?.values?.[f.id] ?? f.value ?? "";
  if (f.type === "signature") {
    if (!sg?.signedAt) return null;
    if (sg.method === "drawn" && sg.signature) return { kind: "image", dataUrl: sg.signature };
    return { kind: "text", text: sg.signedName ?? sg.name, script: true };
  }
  if (f.type === "date_signed") return sg?.signedAt ? { kind: "text", text: signedDay(sg.signedAt) } : null;
  if (f.type === "checkbox") return v === "yes" ? { kind: "check" } : null;
  if (f.type === "initials") return v ? { kind: "text", text: v, script: true } : null;
  return v ? { kind: "text", text: v } : null;
}

/** The audit certificate's lines, in order: a heading line starts with "# ". */
export function auditLines(d: StampDoc, signedSha?: string): string[] {
  const out = [
    "# Audit certificate",
    `Document: ${d.title}`,
    `Sent by: ${d.orgName}`,
    `Document ID: ${d.id}`,
    ...(d.pdfName ? [`Original file: ${d.pdfName}`, `SHA-256 of the original PDF: ${d.sha}`] : [`Fingerprint of the text and fields (SHA-256): ${d.sha}`]),
    `Sent: ${when(d.sentAt)}`,
    "",
    "# Signers",
  ];
  for (const s of [...d.signers].sort((a, b) => a.order - b.order)) {
    out.push(`${s.order}. ${s.name} (${ROLE_LABEL[s.role]})${s.email ? ` · ${s.email}` : ""}`);
    const from = (k: "opened" | "signed" | "declined") => (s.devices?.[k] ? ` · from ${deviceLabel(s.devices[k]!)}` : "");
    if (s.openedAt) out.push(`   Opened: ${when(s.openedAt)}${from("opened")}`);
    if (s.signedAt) out.push(`   Signed: ${when(s.signedAt)} · ${s.method === "drawn" ? "drawn" : "typed"} signature as “${s.signedName ?? s.name}”${from("signed")}`);
    if (s.declinedAt) out.push(`   Declined: ${when(s.declinedAt)}${from("declined")}`);
  }
  out.push("", "# History");
  for (const e of [...d.events].sort((a, b) => a.at.localeCompare(b.at))) out.push(`${when(e.at)}  ${e.what}`);
  out.push("", "Times, browsers and IP addresses are recorded by the signing server. Each signer agreed to sign electronically before signing.");
  if (signedSha) out.push(`SHA-256 of this signed copy, before this page: ${signedSha}`);
  return out;
}

/** Characters the standard PDF fonts can draw; anything else becomes a plain stand-in. */
export function plainText(t: string): string {
  return t
    .replace(/[‘’‚′]/g, "'").replace(/[“”„″]/g, '"')
    .replace(/[–—−]/g, "-").replace(/…/g, "...").replace(/[·•]/g, "·")
    .replace(/[^\x20-\x7E -ÿ]/g, "?");
}

const dataUrlBytes = (u: string) => {
  const b64 = u.slice(u.indexOf(",") + 1);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

/**
 * The signed copy: the original pages with every filled field stamped on, then the audit page.
 * Returns the PDF's bytes.
 */
export async function stampSignedPdf(original: Uint8Array, d: StampDoc): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const pdf = await PDFDocument.load(original, { ignoreEncryption: false });
  const sans = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const script = await pdf.embedFont(StandardFonts.TimesRomanItalic);
  const ink = rgb(0.06, 0.13, 0.2);
  const pages = pdf.getPages();

  for (const f of d.fields) {
    const page = pages[f.page - 1];
    if (!page) continue;
    const mark = markFor(f, d.signers);
    if (!mark) continue;
    const { width, height } = page.getSize();
    const r = fieldRect(f, width, height);
    if (mark.kind === "check") {
      const s = Math.min(r.w, r.h);
      page.drawLine({ start: { x: r.x + s * 0.18, y: r.y + s * 0.5 }, end: { x: r.x + s * 0.42, y: r.y + s * 0.2 }, thickness: Math.max(1, s * 0.12), color: ink });
      page.drawLine({ start: { x: r.x + s * 0.42, y: r.y + s * 0.2 }, end: { x: r.x + s * 0.85, y: r.y + s * 0.85 }, thickness: Math.max(1, s * 0.12), color: ink });
    } else if (mark.kind === "image") {
      const img = await pdf.embedPng(dataUrlBytes(mark.dataUrl));
      const scale = Math.min(r.w / img.width, r.h / img.height);
      const w = img.width * scale;
      const h = img.height * scale;
      page.drawImage(img, { x: r.x, y: r.y + (r.h - h) / 2, width: w, height: h });
    } else {
      const font = mark.script ? script : sans;
      const text = plainText(mark.text).replace(/\s*\n\s*/g, " ");
      const size = fitSize(text, r.w, r.h, (t) => font.widthOfTextAtSize(t, 1), mark.script ? 20 : 11);
      let shown = text;
      if (font.widthOfTextAtSize(shown, size) > r.w - 2) {
        while (shown.length > 1 && font.widthOfTextAtSize(`${shown}...`, size) > r.w - 2) shown = shown.slice(0, -1);
        shown = `${shown.trimEnd()}...`;
      }
      page.drawText(shown, { x: r.x + 2, y: r.y + (r.h - size) / 2 + size * 0.22, size, font, color: ink });
    }
  }

  const fonts: Fonts = { sans, bold, c: await palette(d.brand?.accent ?? "#14252e") };
  const logo = d.brand?.logo ? await embedLogo(pdf, d.brand.logo.dataUrl) : null;
  // An uploaded PDF keeps its own layout; the letterhead goes over the top of page 1 only if asked.
  if (!d.written && d.letterhead && d.brand && pages[0]) {
    const p = pages[0];
    const { width, height } = p.getSize();
    const k = width / PAGE_W;
    p.drawRectangle({ x: 0, y: height - (LETTERHEAD_TOP + LETTERHEAD_H + 6) * k, width, height: (LETTERHEAD_TOP + LETTERHEAD_H + 6) * k, color: rgb(1, 1, 1) });
    drawLetterhead(p, d.brand, fonts, logo, k);
  }

  // The audit certificate, on its own Letter-size pages. Its length doesn't depend on the
  // fingerprint's value, so the page count (for "Page X of Y") is known before it's computed.
  const audit = auditPages(auditLines(d, "0".repeat(64)), fonts);
  const total = pages.length + audit.length;
  pages.forEach((p, i) => drawFooter(p, d.title, i + 1, total, fonts, !d.written));
  const signedSha = await sha256Bytes(await pdf.save());
  const lines = auditPages(auditLines(d, signedSha), fonts);
  lines.forEach((pageLines, i) => {
    const page = pdf.addPage([PAGE_W, PAGE_H]);
    if (d.brand) drawRunningHeader(page, d.brand, fonts, logo);
    for (const l of pageLines) page.drawText(l.text, { x: MARGIN, y: PAGE_H - l.y, size: l.size, font: l.head ? bold : sans, color: ink });
    drawFooter(page, d.title, pages.length + i + 1, total, fonts, false);
  });
  return pdf.save();
}

type Palette = Awaited<ReturnType<typeof palette>>;
type Fonts = { sans: PDFFont; bold: PDFFont; c: Palette };
type AuditLine = { text: string; y: number; size: number; head: boolean };

/** The audit certificate's lines wrapped and placed (y from the top), page by page. */
function auditPages(lines: string[], f: Fonts): AuditLine[][] {
  const out: AuditLine[][] = [[]];
  const top = 92;
  let y = top;
  for (const raw of lines) {
    const head = raw.startsWith("# ");
    const font = head ? f.bold : f.sans;
    const size = head ? 14 : 10;
    const words = pdfText(head ? raw.slice(2) : raw).split(" ");
    const wrapped: string[] = [];
    let cur = "";
    for (const w of words) {
      const next = cur ? `${cur} ${w}` : w;
      if (font.widthOfTextAtSize(next, size) > CONTENT_W && cur) { wrapped.push(cur); cur = w; } else cur = next;
    }
    wrapped.push(cur);
    for (const text of wrapped) {
      if (y > PAGE_H - 92) { out.push([]); y = top; }
      if (head) y += 6;
      out[out.length - 1].push({ text, y: y + size, size, head });
      y += size + (head ? 8 : 5);
    }
  }
  return out;
}

/** Text the standard PDF fonts can draw (their WinAnsi letters, curly quotes and dashes included). */
export function pdfText(t: string): string {
  return t
    .replace(/[′]/g, "'").replace(/[″]/g, '"').replace(/[−]/g, "-").replace(/\t/g, " ")
    .replace(/[^\x20-\x7E\xA0-\xFF€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]/g, "?");
}

/** The colours the pages use (as on screen): the company's accent, ink, greys. */
async function palette(accent: string) {
  const { rgb } = await import("pdf-lib");
  const hex = (h: string) => {
    const n = /^#[0-9a-f]{6}$/i.test(h) ? parseInt(h.slice(1), 16) : 0x14252e;
    return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
  };
  return { accent: hex(accent), ink: hex("#111b1f"), grey: hex("#5d6c70"), dark: hex("#14252e"), sub: hex("#3e4f54") };
}

/** Embeds the company's logo (a PNG or JPEG data URL). A logo that won't load is left out. */
export async function embedLogo(pdf: PDFDoc, dataUrl: string): Promise<PDFImage | null> {
  try {
    const bytes = dataUrlBytes(dataUrl);
    return dataUrl.startsWith("data:image/png") ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
  } catch {
    return null;
  }
}

/** The letterhead at the top of page 1, as Letterhead.tsx draws it: logo (or name) left, details right, a rule in the brand colour. `k` scales it to the page's width. */
function drawLetterhead(page: PDFPage, b: DocBrand, f: Fonts, logo: PDFImage | null, k = 1) {
  const c = f.c;
  const accent = c.accent;
  const H = page.getSize().height;
  const top = LETTERHEAD_TOP * k;
  const bottom = (LETTERHEAD_TOP + LETTERHEAD_H) * k;
  const mid = (top + bottom - 12 * k) / 2;
  const left = MARGIN * k;
  const right = (MARGIN + CONTENT_W) * k;
  if (logo) {
    const s = Math.min((170 * k) / logo.width, (44 * k) / logo.height);
    const h = logo.height * s;
    page.drawImage(logo, { x: left, y: H - mid - h / 2, width: logo.width * s, height: h });
  } else {
    const size = 17 * k;
    page.drawText(pdfText(b.displayName), { x: left, y: H - mid - size * 0.35, size, font: f.bold, color: accent });
  }
  const rows: { text: string; size: number; bold: boolean }[] = [];
  if (logo || b.legalName !== b.displayName) rows.push({ text: b.legalName, size: (logo ? 9.5 : 8.5) * k, bold: true });
  for (const l of b.addressLines) rows.push({ text: l, size: 8.5 * k, bold: false });
  const contact = [b.phone, b.email, b.website.replace(/^https?:\/\//, "")].filter(Boolean).join("  ·  ");
  if (contact) rows.push({ text: contact, size: 8.5 * k, bold: false });
  const lh = 8.5 * 1.45 * k;
  let y = mid - (rows.length * lh) / 2 + lh * 0.75;
  for (const r of rows) {
    const font = r.bold ? f.bold : f.sans;
    const t = pdfText(r.text);
    page.drawText(t, { x: right - font.widthOfTextAtSize(t, r.size), y: H - y, size: r.size, font, color: r.bold ? c.dark : c.sub });
    y += lh;
  }
  page.drawRectangle({ x: left, y: H - bottom, width: CONTENT_W * k, height: 1.5 * k, color: accent });
}

/** Pages 2 and on: a small logo (or the name) and a thin rule. */
function drawRunningHeader(page: PDFPage, b: DocBrand, f: Fonts, logo: PDFImage | null) {
  const c = f.c;
  const accent = c.accent;
  let x = MARGIN;
  if (logo) {
    const s = Math.min(90 / logo.width, 13 / logo.height);
    page.drawImage(logo, { x, y: PAGE_H - RUNNING_Y + 1, width: logo.width * s, height: logo.height * s });
    x += logo.width * s + 6;
  }
  page.drawText(pdfText(b.displayName), { x, y: PAGE_H - RUNNING_Y + 3, size: 8.5, font: f.bold, color: accent });
  page.drawRectangle({ x: MARGIN, y: PAGE_H - RUNNING_Y - 4, width: CONTENT_W, height: 0.6, color: accent, opacity: 0.35 });
}

/** "Title · Page X of Y" at the foot of a page. An uploaded PDF's own pages get it small, in the bottom edge. */
function drawFooter(page: PDFPage, title: string, n: number, total: number, f: Fonts, edge: boolean) {
  const sans = f.sans;
  const c = f.c;
  const { width } = page.getSize();
  const size = edge ? 7 : 7.5;
  const y = edge ? 14 : PAGE_H - FOOTER_Y;
  const left = edge ? 36 : MARGIN;
  const right = edge ? width - 36 : MARGIN + CONTENT_W;
  const label = `Page ${n} of ${total}`;
  let t = pdfText(title);
  const room = right - left - sans.widthOfTextAtSize(label, size) - 24;
  while (t.length > 1 && sans.widthOfTextAtSize(t, size) > room) t = `${t.slice(0, -2).trimEnd()}…`;
  page.drawText(t, { x: left, y, size, font: sans, color: c.grey });
  page.drawText(label, { x: right - sans.widthOfTextAtSize(label, size), y, size, font: sans, color: c.grey });
}

/**
 * A written document as a PDF, drawn from its layout exactly as the page shows it: the letterhead
 * on page 1, a running header on later pages, the text, blanks and signature lines. Blank pages
 * are added up to `pages`. Footers are added by stampSignedPdf (they count the audit pages too).
 */
export async function renderTextPdf(layout: Layout, brand: DocBrand, title: string, pages: number, noLetterhead = false): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts } = await import("pdf-lib");
  const pdf = await PDFDocument.create();

  const c = await palette(brand.accent);
  const accent = c.accent;
  const fonts: Fonts = { sans: await pdf.embedFont(StandardFonts.Helvetica), bold: await pdf.embedFont(StandardFonts.HelveticaBold), c };
  const logo = brand.logo ? await embedLogo(pdf, brand.logo.dataUrl) : null;
  pdf.setTitle(title);
  for (let i = 0; i < Math.max(pages, layout.pages.length, 1); i++) {
    const page = pdf.addPage([PAGE_W, PAGE_H]);
    if (i === 0) { if (!noLetterhead) drawLetterhead(page, brand, fonts, logo); }
    else drawRunningHeader(page, brand, fonts, logo);
    const lp = layout.pages[i];
    if (!lp) continue;
    for (const r of lp.rules) {
      if (r.kind === "box") {
        page.drawRectangle({ x: r.x, y: PAGE_H - r.y - r.w, width: r.w, height: r.w, borderColor: c.dark, borderWidth: 0.7 });
        continue;
      }
      const h = r.kind === "accent" ? 1.5 : 0.7;
      page.drawRectangle({ x: r.x, y: PAGE_H - r.y - h, width: r.w, height: h, color: r.kind === "accent" ? accent : r.kind === "table" ? c.grey : c.dark, opacity: r.kind === "table" ? 0.45 : 1 });
    }
    for (const r of lp.runs) {
      const font = r.bold ? fonts.bold : fonts.sans;
      const color = r.accent ? accent : r.grey ? c.grey : c.ink;
      const text = pdfText(r.text);
      if (r.tracking) {
        // Letter-spaced (the title): one letter at a time, as the page spaces them.
        let x = r.x;
        for (const ch of text) {
          page.drawText(ch, { x, y: PAGE_H - r.y, size: r.size, font, color });
          x += font.widthOfTextAtSize(ch, r.size) + r.tracking;
        }
      } else page.drawText(text, { x: r.x, y: PAGE_H - r.y, size: r.size, font, color });
    }
  }
  return pdf.save();
}

/** How many pages a PDF has, read with pdf-lib (used when one is uploaded). */
export async function pdfPageCount(bytes: Uint8Array): Promise<number> {
  const { PDFDocument } = await import("pdf-lib");
  const pdf = await PDFDocument.load(bytes, { ignoreEncryption: true });
  return pdf.getPageCount();
}
