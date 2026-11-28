import { describe, expect, it } from "vitest";
import { inflateSync } from "node:zlib";
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream } from "pdf-lib";
import { auditLines, fieldRect, fitSize, markFor, pdfPageCount, pdfText, plainText, renderTextPdf, sha256Bytes, signingPdfPath, stampSignedPdf, type StampDoc } from "./esign-pdf";
import { layoutFor, newField } from "./esign";
import type { DocBrand, DocSigner } from "./esign-types";

// A 1×1 PNG, like a tiny drawn signature.
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

async function twoPagePdf() {
  const pdf = await PDFDocument.create();
  pdf.addPage([612, 792]);
  pdf.addPage([612, 792]);
  return pdf.save();
}

const signers: DocSigner[] = [
  { id: "s1", role: "member", name: "Ana Diaz", email: "ana@example.com", order: 1, token: "t1", status: "signed", openedAt: "2026-11-27T16:00:00.000Z", signedAt: "2026-11-27T16:05:00.000Z", signedName: "Ana Diaz", method: "drawn", signature: PNG, values: { name: "Ana Diaz", ok: "yes" } },
  { id: "s2", role: "company", name: "Alex Owner", order: 2, token: "t2", status: "signed", signedAt: "2026-11-27T17:00:00.000Z", signedName: "Alex Owner", method: "typed" },
];

const fields = [
  { ...newField("sig", "signature", "member", 1, 0, 0), x: 10, y: 80 },
  { ...newField("name", "full_name", "member", 1, 0, 0), x: 10, y: 88 },
  { ...newField("ok", "checkbox", "member", 1, 0, 0), x: 60, y: 80 },
  { ...newField("day", "date_signed", "member", 1, 0, 0), x: 60, y: 88 },
  { ...newField("co", "signature", "company", 2, 0, 0), x: 10, y: 20 },
];

const doc = (sha: string): StampDoc => ({
  id: "doc-1", title: "Parking agreement", orgName: "Sunrise Co-Living", fields, signers,
  events: [{ at: "2026-11-27T15:00:00.000Z", what: "Sent for signing" }], sentAt: "2026-11-27T15:00:00.000Z", sha, pdfName: "parking.pdf",
});

describe("field positions on a PDF page", () => {
  it("turn top-left percentages into PDF points from the bottom left", () => {
    const r = fieldRect({ x: 10, y: 20, w: 30, h: 5 }, 612, 792);
    expect(r.x).toBeCloseTo(61.2);
    expect(r.w).toBeCloseTo(183.6);
    expect(r.h).toBeCloseTo(39.6);
    expect(r.y).toBeCloseTo(792 - 158.4 - 39.6);
    const full = fieldRect({ x: 0, y: 0, w: 100, h: 100 }, 600, 800);
    expect(full).toEqual({ x: 0, y: 0, w: 600, h: 800 });
    // A field at the very bottom sits on the page's bottom edge.
    expect(fieldRect({ x: 0, y: 95, w: 10, h: 5 }, 600, 800).y).toBeCloseTo(0);
  });

  it("fit text to its box", () => {
    const w = (t: string) => t.length * 0.5;
    expect(fitSize("Hi", 200, 20, w)).toBe(12);
    expect(fitSize("A much longer name than fits", 100, 20, w)).toBeCloseTo((100 - 4) / 14, 5);
    expect(fitSize("x".repeat(500), 10, 20, w)).toBe(5);
  });

  it("show the right mark for each field", () => {
    expect(markFor(fields[0], signers)).toEqual({ kind: "image", dataUrl: PNG });
    expect(markFor(fields[2], signers)).toEqual({ kind: "check" });
    expect(markFor(fields[3], signers)).toEqual({ kind: "text", text: "November 27, 2026" });
    expect(markFor(fields[4], signers)).toEqual({ kind: "text", text: "Alex Owner", script: true });
    expect(plainText("“Hi” — ✓")).toBe('"Hi" - ?');
    expect(signingPdfPath("org1", "k".repeat(32))).toBe(`signingFiles/org1/${"k".repeat(32)}/document.pdf`);
  });
});

describe("the signed PDF", () => {
  it("stamps the fields onto the original pages and adds the audit certificate", async () => {
    const original = await twoPagePdf();
    const sha = await sha256Bytes(original);
    expect(sha).toMatch(/^[0-9a-f]{64}$/);
    const out = await stampSignedPdf(original, doc(sha));
    const signed = await PDFDocument.load(out);
    expect(signed.getPageCount()).toBe(3);
    expect(await pdfPageCount(out)).toBe(3);
    expect(await sha256Bytes(out)).not.toBe(sha);
    expect(signed.getPage(2).getSize()).toEqual({ width: 612, height: 792 });
  });

  it("lists every signer, time and the original's fingerprint on the audit page", () => {
    const lines = auditLines(doc("f".repeat(64)), "e".repeat(64));
    expect(lines[0]).toBe("# Audit certificate");
    expect(lines).toContain(`SHA-256 of the original PDF: ${"f".repeat(64)}`);
    expect(lines).toContain("1. Ana Diaz (Member) · ana@example.com");
    expect(lines).toContain("   Opened: 2026-11-27 16:00:00 UTC");
    expect(lines).toContain("   Signed: 2026-11-27 16:05:00 UTC · drawn signature as “Ana Diaz”");
    expect(lines).toContain("2. Alex Owner (Your company)");
    expect(lines).toContain("2026-11-27 15:00:00 UTC  Sent for signing");
    expect(lines.at(-1)).toBe(`SHA-256 of this signed copy, before this page: ${"e".repeat(64)}`);
  });
});

// ---------- the letterhead and footers ----------

/** Every piece of text drawn on a page (pdf-lib writes standard-font text as <hex> Tj). */
function pageText(pdf: PDFDocument, i: number): string {
  const page = pdf.getPage(i);
  const contents = page.node.Contents();
  const streams = contents instanceof PDFArray ? contents.asArray().map((r) => pdf.context.lookup(r)) : [contents];
  let ops = "";
  for (const st of streams) {
    if (!(st instanceof PDFRawStream)) continue;
    const raw = st.getContents();
    ops += st.dict.get(PDFName.of("Filter")) ? inflateSync(raw).toString("latin1") : Buffer.from(raw).toString("latin1");
  }
  return Array.from(ops.matchAll(/<([0-9A-Fa-f]*)>\s*Tj/g), (m) => Buffer.from(m[1], "hex").toString("latin1")).join("|");
}
function imagesOn(pdf: PDFDocument, i: number): number {
  const xo = pdf.getPage(i).node.Resources()?.lookup(PDFName.of("XObject"));
  if (!(xo instanceof PDFDict)) return 0;
  return xo.keys().filter((k) => {
    const o = xo.lookup(k);
    return o instanceof PDFRawStream && o.dict.get(PDFName.of("Subtype"))?.toString() === "/Image";
  }).length;
}

const brand: DocBrand = {
  displayName: "Pine Street Homes", legalName: "Pine Street Homes LLC", addressLines: ["9 Birch Ln", "Columbia, SC 29201"],
  phone: "(803) 555-0100", email: "hello@pinestreet.test", website: "pinestreet.test", accent: "#1f4d3a",
  logo: { dataUrl: PNG, width: 120, height: 40 },
};

describe("a written document's signed PDF", () => {
  const body = ["ROOM AGREEMENT", "", "1. The room. You rent the front bedroom at 9 Birch Ln.", "", ...Array.from({ length: 70 }, (_, i) => `${i + 2}. House rule ${i + 2} about quiet hours, guests and the shared kitchen.`)].join("\n\n");
  const roles = ["member", "company"] as const;

  it("draws the company's logo and details on page 1, a header on later pages, and Page X of Y on every page", async () => {
    const layout = layoutFor(body, [...roles], brand.legalName);
    expect(layout.pages.length).toBeGreaterThan(1);
    const drawn = await renderTextPdf(layout, brand, "Room agreement", layout.pages.length);
    const out = await stampSignedPdf(drawn, { ...doc("a".repeat(64)), title: "Room agreement", pdfName: undefined, fields: [], brand, written: true });
    const pdf = await PDFDocument.load(out);
    const n = pdf.getPageCount();
    expect(n).toBeGreaterThan(layout.pages.length); // the audit pages
    expect(imagesOn(pdf, 0)).toBe(1);
    const first = pageText(pdf, 0);
    expect(first).toContain("Pine Street Homes LLC");
    expect(first).toContain("Columbia, SC 29201");
    expect(first).toContain("(803) 555-0100  ·  hello@pinestreet.test  ·  pinestreet.test");
    expect(first).toContain(`Page 1 of ${n}`);
    expect(first).toContain("Room agreement");
    for (let i = 1; i < n; i++) {
      const t = pageText(pdf, i);
      expect(t).toContain(`Page ${i + 1} of ${n}`);
      expect(t).toContain("Pine Street Homes");
      expect(imagesOn(pdf, i)).toBe(1); // the small logo in the running header
    }
    const audit = Array.from({ length: n - layout.pages.length }, (_, i) => pageText(pdf, layout.pages.length + i)).join("|");
    expect(audit).toContain("Audit certificate");
    expect(audit).toMatch(/Fingerprint of the text and fields \(SHA-256\):\|?\s?a{64}/);
  });

  it("keeps an uploaded PDF's own layout unless the letterhead is asked for, and still numbers its pages", async () => {
    const original = await twoPagePdf();
    const sha = await sha256Bytes(original);
    const plain = await PDFDocument.load(await stampSignedPdf(original, { ...doc(sha), brand }));
    expect(imagesOn(plain, 1)).toBe(0);
    expect(pageText(plain, 1)).not.toContain("Pine Street Homes LLC");
    expect(pageText(plain, 0)).toContain("Page 1 of 3");
    const branded = await PDFDocument.load(await stampSignedPdf(original, { ...doc(sha), brand, letterhead: true }));
    expect(pageText(branded, 0)).toContain("Pine Street Homes LLC");
    expect(imagesOn(branded, 0)).toBeGreaterThanOrEqual(2); // the logo and the drawn signature
    expect(pageText(branded, 1)).not.toContain("Pine Street Homes LLC");
  });

  it("draws text the fonts can show, curly quotes and dashes included", () => {
    expect(pdfText("“Hi” — it’s 9–5 ✓")).toBe("“Hi” — it’s 9–5 ?");
  });
});
