import { describe, expect, it } from "vitest";
import { LAUNCH_PACK } from "./launch-pack";
import { LP_SOURCE_LINE, comparable, isCsv, lpFields, lpMarkup, lpTemplates, markupWords, placeholdersLeft, sourceWords } from "./launch-pack-docs";
import { BUILT_INS, builtInBody } from "./esign-library";
import { layoutFor, readiness } from "./esign";
import { addSource } from "./ops-docs";
import { seed } from "./seed";

const texts = lpTemplates().filter((t) => !t.pdfOnly);
const now = "2026-11-28T15:00:00.000Z";

/** Every character of `want` in order in `have`, and what's left over in `have`. */
function leftOver(have: string, want: string): { all: boolean; extra: string } {
  let at = 0;
  let extra = "";
  for (const ch of have) {
    if (at < want.length && ch === want[at]) at++;
    else extra += ch;
  }
  return { all: at === want.length, extra };
}

describe("the Launch Pack in Documents", () => {
  it("has every document and guide from the pack, in course order, apart from the pages that only link to another file", () => {
    const want = LAUNCH_PACK.filter((f) => f.kind === "document" || f.kind === "guide").map((f) => f.id).filter((id) => !["33", "34", "39"].includes(id));
    expect(lpTemplates().map((t) => t.file.id).sort()).toEqual([...want].sort());
    const orders = lpTemplates().map((t) => t.file.order);
    expect(orders).toEqual([...orders].sort((a, b) => a - b));
    const pack = BUILT_INS.filter((t) => t.from === "pack");
    expect(pack.map((t) => t.key)).toEqual(lpTemplates().map((t) => t.key));
    expect(pack.every((t) => t.pdf?.startsWith("/launch-pack/"))).toBe(true);
    expect(LP_SOURCE_LINE).toBe("From the Everything Done-for-You Launch Pack by Brandi Jones");
  });

  it.each(texts.map((t) => [t.file.id, t] as const))("keeps her words exactly in %s", (_id, t) => {
    const m = lpMarkup(t.file);
    expect(markupWords(m, isCsv(t.file.id))).toBe(sourceWords(t.file));
    expect(sourceWords(t.file).length).toBeGreaterThan(5);
  });

  it.each(texts.map((t) => [t.file.id, t] as const))("lays out every one of her words in %s, adding only the signature block captions", (_id, t) => {
    const m = lpMarkup(t.file);
    const runs = layoutFor(m, t.roles).pages.flatMap((p) => p.runs.map((r) => r.text)).join(" ");
    // Headings are set in capitals; blanks and tick boxes are drawn as lines and boxes.
    const plain = (s: string) => s.toLowerCase().replace(/[▁☐]/g, "");
    const r = leftOver(plain(comparable(runs)), plain(markupWords(m, isCsv(t.file.id))));
    expect(r.all).toBe(true);
    expect(r.extra).toMatch(/^(forthecompany|member|signature|printedname|title|date)*$/);
  });

  it("takes out only the Google Docs instructions and links", () => {
    for (const t of texts) {
      const m = lpMarkup(t.file);
      expect(m).not.toMatch(/make a copy/i);
      expect(m).not.toMatch(/keep scrolling/i);
      expect(m).not.toMatch(/docs\.google\.com|drive\.google\.com/);
    }
  });

  it("shows the spreadsheets as tables", () => {
    for (const id of ["37", "34-1"]) {
      const t = lpTemplates().find((x) => x.file.id === id)!;
      expect(isCsv(id)).toBe(true);
      expect(lpMarkup(t.file)).toMatch(/^\|( --- \|)+$/m);
      expect(t.roles).toEqual([]);
    }
  });

  it("adds the files that are only a PDF as PDFs, signed by whoever the course says", () => {
    const pdfs = lpTemplates().filter((t) => t.pdfOnly);
    expect(pdfs.map((t) => t.file.id).sort()).toEqual(["10-7", "33-1", "39-1"]);
    const s = seed();
    for (const t of pdfs) {
      expect(t.file.pdf).toBe(`/launch-pack/${t.file.id}.pdf`);
      expect(builtInBody(s, t.key)).toBe("");
    }
  });

  it("fills the company's details in from its profile and leaves the rest for when it's sent", () => {
    const s = seed();
    const lease = builtInBody(s, "lp-10-1");
    expect(lease).not.toMatch(/\{company(_legal_name)?\}/);
    const agreement = builtInBody(s, "lp-11");
    expect(agreement).toContain(s.org.name);
  });

  it("puts a field on her blanks and tick boxes, one signature each, and no more than 150", () => {
    for (const t of texts.filter((x) => x.roles.length)) {
      let n = 0;
      const fields = lpFields(lpMarkup(t.file), t, () => `f${++n}`);
      expect(fields.length).toBeLessThanOrEqual(150);
      for (const r of t.roles) expect(fields.filter((f) => f.role === r && f.type === "signature")).toHaveLength(1);
      for (const f of fields) {
        expect(f.label.trim().length).toBeGreaterThan(0);
        expect(f.x).toBeGreaterThanOrEqual(0);
        expect(f.x + f.w).toBeLessThanOrEqual(100.5);
      }
    }
    const app = texts.find((t) => t.file.id === "31")!;
    let n = 0;
    const fs = lpFields(lpMarkup(app.file), app, () => `f${++n}`);
    expect(fs.find((f) => f.label === "Phone Number")?.type).toBe("phone");
    expect(fs.find((f) => f.label === "Email Address")?.type).toBe("email");
    expect(fs.filter((f) => f.type === "checkbox").map((f) => f.label)).toContain("Do you have any pets: Yes");
  });

  it("is ready to send once made, unless a [placeholder] is still in the text", () => {
    const s = seed();
    const t = lpTemplates().find((x) => x.file.id === "40")!;
    const r = addSource(s, { title: t.title, body: builtInBody(s, t.key), template: t.key, category: t.category, roles: t.roles, starter: true }, now);
    const src = r.state.docSources.find((x) => x.id === r.id)!;
    expect(src.fields.length).toBeGreaterThan(20);
    expect(readiness(src)).toEqual([]);
    const blocked = readiness({ ...src, body: `${src.body}\n\nCall [Your Name] with any questions.` });
    expect(blocked).toEqual(["Replace [Your Name] in the text before you send it."]);
    expect(placeholdersLeft("[ ] Keys  [Your Name]")).toEqual(["[Your Name]"]);
  });
});
