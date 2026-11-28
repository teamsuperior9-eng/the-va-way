import { describe, expect, it } from "vitest";
import { compareImports, fileOrder, planImports, templateOrder, wordingToCheck } from "./esign-import";
import type { DocSource } from "./esign-types";

const src = (p: Partial<DocSource>): DocSource => ({
  id: "s", orgId: "o", title: "T", category: "members", body: "", fields: [], extraPages: 0, roles: ["member"], inOrder: true,
  createdAt: "2026-11-01T00:00:00.000Z", updatedAt: "2026-11-01T00:00:00.000Z", ...p,
});

describe("fileOrder", () => {
  it("takes the leading number off and keeps the rest as the title", () => {
    expect(fileOrder("01 - Room rental agreement.pdf")).toEqual({ order: 1, title: "Room rental agreement" });
    expect(fileOrder("12_House_rules.md")).toEqual({ order: 12, title: "House rules" });
    expect(fileOrder("3. Move-in checklist.txt")).toEqual({ order: 3, title: "Move-in checklist" });
    expect(fileOrder("007) Parking.html")).toEqual({ order: 7, title: "Parking" });
  });
  it("leaves names without a short leading number alone", () => {
    expect(fileOrder("Lease addendum.pdf")).toEqual({ title: "Lease addendum" });
    expect(fileOrder("2024 Lease.pdf")).toEqual({ title: "2024 Lease" });
    expect(fileOrder("05.pdf")).toEqual({ title: "05" });
  });
});

describe("planImports", () => {
  const f = (name: string, size = 100) => ({ name, size });
  it("orders by the number, then alphabetically, with unnumbered files last", () => {
    const plan = planImports([f("10 - Ten.pdf"), f("Zebra.txt"), f("2 - Two.md"), f("Apple.txt"), f("02 - Also two.pdf"), f("1 - One.html")], []);
    expect(plan.map((p) => p.title)).toEqual(["One", "Also two", "Two", "Ten", "Apple", "Zebra"]);
    expect(plan.map((p) => p.order)).toEqual([1, 2, 2, 10, undefined, undefined]);
    expect(plan.map((p) => p.kind)).toEqual(["html", "pdf", "md", "pdf", "txt", "txt"]);
  });
  it("orders 55 files the way they're numbered, not as text", () => {
    const names = Array.from({ length: 55 }, (_, i) => f(`${String(55 - i).padStart(2, "0")} - Doc ${55 - i}.pdf`));
    expect(planImports(names, []).map((p) => p.order)).toEqual(Array.from({ length: 55 }, (_, i) => i + 1));
  });
  it("marks a file already imported with the same title and size, and a second copy in the batch", () => {
    const existing = [src({ imported: true, title: "Room rental agreement", file: { name: "old.pdf", size: 500 } }), src({ title: "Parking", file: { name: "p.pdf", size: 9 } })];
    const plan = planImports([f("01 - Room rental agreement.pdf", 500), f("02 - Room rental agreement.pdf", 501), f("03 - Parking.pdf", 9), f("House rules.txt", 7), f("house_rules.txt", 7)], existing);
    expect(plan.map((p) => p.duplicate)).toEqual(["existing", undefined, undefined, undefined, "batch"]);
  });
  it("doesn't read anything it can't import as a known kind", () => {
    expect(planImports([f("01 - Photo.jpg")], [])[0].kind).toBeNull();
  });
});

describe("template order and wording", () => {
  it("sorts Your templates by their number, then title", () => {
    const list = [src({ title: "B" }), src({ title: "C", file: { name: "", size: 1, order: 2 } }), src({ title: "A" }), src({ title: "D", file: { name: "", size: 1, order: 1 } })];
    expect([...list].sort(templateOrder).map((x) => x.title)).toEqual(["D", "C", "A", "B"]);
    expect(compareImports({ title: "doc 10" }, { title: "doc 9" })).toBeGreaterThan(0);
  });
  it("counts wording to check until it's marked reviewed", () => {
    const check = (t: string) => (/adults only/i.test(t) ? [{ text: "adults only", why: "w", fix: "f" }] : []);
    expect(wordingToCheck(src({ body: "This home is for adults only." }), check)).toBe(1);
    expect(wordingToCheck(src({ body: "This home is for adults only.", reviewedAt: "2026-11-02T00:00:00.000Z" }), check)).toBe(0);
    expect(wordingToCheck(src({ pdf: { fileId: "f", path: "p", name: "n", size: 1, pages: 1, sha: "x" }, wordingFlags: [{ text: "a", why: "", fix: "" }] }), check)).toBe(1);
  });
});
