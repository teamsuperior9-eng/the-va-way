import { describe, expect, it } from "vitest";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { BOTTOM, FIRST_TOP, MARGIN, CONTENT_W, isSignoffLine, layoutDoc, textWidth } from "./doc-layout";

const B = "__________";
const runsText = (l: ReturnType<typeof layoutDoc>) => l.pages.flatMap((p) => p.runs.map((r) => r.text)).join(" ");

describe("measuring", () => {
  it("matches Helvetica's own letter widths (unkerned, as pdf-lib draws), so screen, print and PDF wrap alike", async () => {
    const pdf = await PDFDocument.create();
    const reg = await pdf.embedFont(StandardFonts.Helvetica);
    const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
    const each = (f: typeof reg, s: string, size: number) => [...s].reduce((w, ch) => w + f.widthOfTextAtSize(ch, size), 0);
    for (const s of ["The quick brown fox jumps over the lazy dog.", "Membership fee: $650 (a month) — 30 days’ notice!", "WQ@#%&*{}|~^` “quoted” • …"]) {
      expect(textWidth(s, 10.5)).toBeCloseTo(each(reg, s, 10.5), 3);
      expect(textWidth(s, 11, true)).toBeCloseTo(each(bold, s, 11), 3);
    }
  });
});

describe("the house style", () => {
  const body = [
    "PARKING OR STORAGE SPACE AGREEMENT",
    "",
    `Between Acme ("we") and ${B} ("you").`,
    "",
    `1. The space. You may use ${B} (describe the spot or storage area) at 9 Birch Ln. This sentence keeps going so that the paragraph wraps onto a second line under the text, not under the number.`,
    "",
    `Your signature: ${B}   Date: ${B}`,
    `For Acme LLC: ${B}   Date: ${B}`,
  ].join("\n");
  const l = layoutDoc(body, { roles: [{ heading: "Member", company: false }, { heading: "For Acme LLC", company: true }] });

  it("centres the title in capitals", () => {
    const t = l.pages[0].runs[0];
    expect(t.text).toBe("PARKING OR STORAGE SPACE AGREEMENT");
    expect(t.center).toBe(true);
    expect(t.x + t.w / 2).toBeCloseTo(MARGIN + CONTENT_W / 2, 1);
    expect(l.pages[0].rules.some((r) => r.kind === "accent")).toBe(true);
  });
  it("hangs numbered paragraphs and turns blanks into underlines", () => {
    const runs = l.pages[0].runs.filter((r) => r.y > FIRST_TOP + 40 && r.y < FIRST_TOP + 120 && !r.bold);
    const num = runs.find((r) => r.text === "1.")!;
    const wrapped = runs.filter((r) => r.y > num.y && r.x > MARGIN);
    expect(num.x).toBe(MARGIN);
    expect(wrapped.length).toBeGreaterThan(0);
    for (const r of wrapped.filter((x) => x.x < MARGIN + 30)) expect(r.x).toBe(MARGIN + 20);
    expect(runsText(l)).not.toMatch(/____/);
    expect(l.pages[0].rules.filter((r) => r.kind === "blank").every((r) => r.w === 96)).toBe(true);
  });
  it("makes the closing signature lines into side-by-side blocks for each party", () => {
    expect(l.parties.map((p) => [p.heading, p.company, p.title])).toEqual([["Member", false, false], ["For Acme LLC", true, true]]);
    const sig = l.slots.filter((s) => s.kind === "signature");
    expect(sig).toHaveLength(2);
    expect(sig[0].y).toBe(sig[1].y);
    expect(sig[1].x).toBeGreaterThan(sig[0].x + 200);
    expect(l.slots.filter((s) => s.party === 1).map((s) => s.kind)).toEqual(["signature", "name", "title", "date"]);
    expect(runsText(l)).not.toMatch(/Your signature/);
  });
});

describe("pages", () => {
  it("lines up Label: value rows, even with blank lines between them", () => {
    const l = layoutDoc(["ROOM INSPECTION", "", "Member: Ben L.", "", "Walls and ceiling: " + B, "", "Smoke and carbon monoxide alarms: " + B].join("\n"));
    const values = l.pages[0].runs.filter((r) => r.text === "Ben" || r.text.startsWith("Ben"));
    const blanks = l.pages[0].rules.filter((r) => r.kind === "blank");
    expect(blanks).toHaveLength(2);
    expect(blanks[0].x).toBe(blanks[1].x);
    expect(values[0].x).toBe(blanks[0].x);
  });
  it("never splits a signature block or leaves a heading at the bottom of a page", () => {
    for (let n = 20; n < 70; n += 3) {
      const paras = Array.from({ length: n }, (_, i) => (i % 9 === 8 ? "HOUSE RULES" : `${i + 1}. Rule number ${i + 1} about quiet hours, guests and chores in the shared kitchen and living room.`));
      const l = layoutDoc(paras.join("\n\n"), { roles: [{ heading: "Member", company: false }, { heading: "For Acme", company: true }] });
      const byParty = new Map<number, Set<number>>();
      for (const s of l.slots) byParty.set(s.party, (byParty.get(s.party) ?? new Set()).add(s.page));
      for (const pages of byParty.values()) expect(pages.size).toBe(1);
      for (const s of l.slots) expect(s.y + s.h).toBeLessThanOrEqual(BOTTOM);
      l.pages.forEach((pg) => {
        const last = [...pg.runs].sort((a, b) => b.y - a.y)[0];
        if (last) expect(last.accent && last.bold && pg !== l.pages[l.pages.length - 1] ? "heading last" : "ok").toBe("ok");
        for (const r of pg.runs) expect(r.y).toBeLessThanOrEqual(BOTTOM + 1);
      });
    }
  });
  it("keeps a table's header with its first row", () => {
    const rows = Array.from({ length: 44 }, (_, i) => `Line ${i + 1} of the notes before the table.`).join("\n");
    const l = layoutDoc(`NOTES\n\n${rows}\n\n| Item | Amount |\n|---|---|\n| Deposit | $500 |\n| Fee | $650 |`);
    const head = l.pages.findIndex((p) => p.runs.some((r) => r.text === "Item"));
    const first = l.pages.findIndex((p) => p.runs.some((r) => r.text === "Deposit"));
    expect(head).toBeGreaterThanOrEqual(0);
    expect(head).toBe(first);
  });
  it("adds signature blocks for each signer when the text has no signature lines", () => {
    const l = layoutDoc("HOUSE RULES\n\n1. Quiet hours.", { roles: [{ heading: "Member", company: false }] });
    expect(l.slots.map((s) => s.kind)).toEqual(["signature", "name", "date"]);
  });
  it("knows a signature line from other lines", () => {
    expect(isSignoffLine(`Signature: ${B}   Date: ${B}`)).toBe(true);
    expect(isSignoffLine(`For Acme: ${B}   Title: ${B}`)).toBe(true);
    expect(isSignoffLine(`Keys given: ${B}`)).toBe(false);
    expect(isSignoffLine("Signature required before move-in.")).toBe(false);
  });
});
