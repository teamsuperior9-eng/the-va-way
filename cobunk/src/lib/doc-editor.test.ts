// The document editor's signature blocks, field moves and Undo (ops-docs.ts, esign.ts).

import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import { blockSlots, emptyBlocks, newField, readiness, rolesOf, sitsOn, sourcePages } from "./esign";
import { layoutDoc } from "./doc-layout";
import type { DocSource } from "./esign-types";
import { addBlockFields, addField, addSource, moveRole, nudgeFields, putSource, removeRole, restoreSource, updateField, updateSource } from "./ops-docs";

const NOW = "2026-11-28T15:00:00.000Z";
const BLANK = "# Untitled document\n\nWrite or paste the text here.";

const get = (s: ReturnType<typeof seed>, id: string) => s.docSources.find((x) => x.id === id)!;
const kinds = (src: DocSource, role: string) => src.fields.filter((f) => f.role === role).map((f) => f.type).sort();
const onItsLine = (src: DocSource) => src.fields.every((f) => blockSlots(src).some((sl) => sitsOn(f, sl)));

describe("a new blank document", () => {
  it("has fields on its signature block, so it can be sent", () => {
    const r = addSource(seed(), { title: "Untitled document", body: BLANK, roles: ["member"], starter: true }, NOW);
    const src = get(r.state, r.id);
    expect(kinds(src, "member")).toEqual(["date_signed", "full_name", "signature"]);
    expect(onItsLine(src)).toBe(true);
    expect(readiness(src)).toEqual([]);
  });

  it("gives a signer added later their own block's fields: signature, name, title, date", () => {
    const r = addSource(seed(), { title: "Untitled document", body: BLANK, roles: ["member"], starter: true }, NOW);
    const s = updateSource(r.state, r.id, { roles: ["member", "company"] }, NOW);
    const src = get(s, r.id);
    expect(kinds(src, "company")).toEqual(["date_signed", "full_name", "signature", "text"]);
    expect(src.fields.find((f) => f.role === "company" && f.type === "text")).toMatchObject({ label: "Title", binding: "company.signerTitle" });
    expect(kinds(src, "member")).toHaveLength(3);
    expect(onItsLine(src)).toBe(true);
    expect(readiness(src)).toEqual([]);
  });
});

describe("a document whose block is only printed", () => {
  it("gets the fields once, without doubling any", () => {
    const r = addSource(seed(), { title: "Old one", body: BLANK, roles: ["member", "company"] }, NOW);
    expect(get(r.state, r.id).fields).toHaveLength(0);
    expect(emptyBlocks(get(r.state, r.id))).toEqual(["member", "company"]);
    expect(readiness(get(r.state, r.id))).toContain("Add a signature field for member.");
    const once = addBlockFields(r.state, r.id, NOW);
    expect(get(once, r.id).fields).toHaveLength(7);
    expect(readiness(get(once, r.id))).toEqual([]);
    expect(emptyBlocks(get(once, r.id))).toEqual([]);
    expect(addBlockFields(once, r.id, NOW)).toBe(once);
  });

  it("leaves a block that has any field on it, and never adds a second signature", () => {
    const r = addSource(seed(), { title: "Old one", body: BLANK, roles: ["member", "company"] }, NOW);
    const sig = { ...newField("own-sig", "signature", "member", 1, 50, 20) };
    const s = addBlockFields(addField(r.state, r.id, sig, NOW), r.id, NOW);
    const src = get(s, r.id);
    expect(src.fields.filter((f) => f.role === "member" && f.type === "signature").map((f) => f.id)).toEqual(["own-sig"]);
    expect(kinds(src, "member")).toEqual(["date_signed", "full_name", "signature"]);
    // Took the Title off the company's block: putting fields back doesn't bring it back.
    const title = src.fields.find((f) => f.role === "company" && f.type === "text")!;
    const without = { ...s, docSources: s.docSources.map((x) => (x.id === r.id ? { ...x, fields: x.fields.filter((f) => f.id !== title.id) } : x)) };
    expect(addBlockFields(without, r.id, NOW)).toBe(without);
  });

  it("does nothing on an uploaded PDF", () => {
    const pdf = { fileId: "f", path: "orgs/x/f.pdf", name: "f.pdf", size: 9, pages: 1, sha: "0".repeat(64) };
    const r = addSource(seed(), { title: "PDF", body: "An uploaded PDF.", roles: ["member"], pdf, starter: true }, NOW);
    expect(get(r.state, r.id).fields).toHaveLength(0);
    expect(addBlockFields(r.state, r.id, NOW)).toBe(r.state);
  });
});

describe("blocks that move", () => {
  const start = () => {
    const r = addSource(seed(), { title: "Two signers", body: BLANK, roles: ["member", "company"], starter: true }, NOW);
    return { s: r.state, id: r.id };
  };

  it("take their fields along when the signing order changes", () => {
    const { s, id } = start();
    const before = get(s, id);
    const memberSig = before.fields.find((f) => f.role === "member" && f.type === "signature")!;
    const companySig = before.fields.find((f) => f.role === "company" && f.type === "signature")!;
    const after = get(moveRole(s, id, "company", -1, NOW), id);
    expect(after.roles).toEqual(["company", "member"]);
    expect(after.fields.find((f) => f.role === "company" && f.type === "signature")!.x).toBe(memberSig.x);
    expect(after.fields.find((f) => f.role === "member" && f.type === "signature")!.x).toBe(companySig.x);
    expect(onItsLine(after)).toBe(true);
  });

  it("close up when a signer is removed", () => {
    const { s, id } = start();
    const memberSig = get(s, id).fields.find((f) => f.role === "member" && f.type === "signature")!;
    const after = get(removeRole(s, id, "member", NOW), id);
    expect(after.fields.every((f) => f.role === "company")).toBe(true);
    expect(after.fields.find((f) => f.type === "signature")!.x).toBe(memberSig.x);
    expect(onItsLine(after)).toBe(true);
  });

  it("follow the text onto the next page, keeping a nudge, while other fields stay put", () => {
    const { s, id } = start();
    const sig = get(s, id).fields.find((f) => f.role === "member" && f.type === "signature")!;
    let st = nudgeFields(s, id, [sig.id], 0.5, 0.2, NOW);
    st = addField(st, id, { ...newField("loose", "text", "member", 1, 50, 40) }, NOW);
    const loose = get(st, id).fields.find((f) => f.id === "loose")!;
    const long = `${BLANK}\n\n${"Quiet hours are after ten at night on weeknights and midnight on weekends.\n\n".repeat(40)}`;
    const after = get(updateSource(st, id, { body: long }, NOW), id);
    expect(sourcePages(after)).toBeGreaterThan(1);
    const moved = after.fields.find((f) => f.id === sig.id)!;
    const slot = blockSlots(after).find((sl) => sl.role === "member" && sl.kind === "signature")!;
    expect(moved.page).toBe(slot.page);
    expect(moved.x).toBeCloseTo(slot.x + 0.5, 5);
    expect(after.fields.find((f) => f.id === "loose")).toEqual(loose);
    expect(rolesOf(after)).toEqual(["member", "company"]);
  });

  it("leave a field the owner dragged off its block where they put it", () => {
    const { s, id } = start();
    const sig = get(s, id).fields.find((f) => f.role === "member" && f.type === "signature")!;
    const st = updateField(s, id, sig.id, { x: 5, y: 40 }, NOW);
    const after = get(moveRole(st, id, "company", -1, NOW), id);
    expect(after.fields.find((f) => f.id === sig.id)).toMatchObject({ x: 5, y: 40 });
  });
});

describe("moving fields and Undo", () => {
  it("nudges fields and keeps them on the page", () => {
    const r = addSource(seed(), { title: "T", body: BLANK, roles: ["member"] }, NOW);
    const s = addField(r.state, r.id, { ...newField("a", "text", "member", 1, 0, 0), x: 0.1, y: 10 }, NOW);
    const f = get(nudgeFields(s, r.id, ["a"], -1, 1, NOW), r.id).fields[0];
    expect(f).toMatchObject({ x: 0, y: 11 });
  });

  it("puts fields, signers and text back as they were", () => {
    const r = addSource(seed(), { title: "T", body: BLANK, roles: ["member"], starter: true }, NOW);
    const before = get(r.state, r.id);
    const changed = updateSource(r.state, r.id, { roles: ["member", "company"], body: `${BLANK}\n\nMore.` }, NOW);
    const back = get(restoreSource(changed, r.id, before, NOW), r.id);
    expect({ fields: back.fields, roles: back.roles, body: back.body }).toEqual({ fields: before.fields, roles: before.roles, body: before.body });
  });

  it("saves a source again as it was meant to be", () => {
    const r = addSource(seed(), { title: "T", body: BLANK, roles: ["member"] }, NOW);
    const meant = { ...get(r.state, r.id), title: "Pet agreement" };
    expect(get(putSource(r.state, meant, NOW), r.id).title).toBe("Pet agreement");
    expect(putSource(r.state, { ...meant, id: "gone" }, NOW)).toBe(r.state);
  });
});

describe("the layout", () => {
  it("knows which line of the text each run came from", () => {
    const l = layoutDoc("# Pet agreement\n\nPets are welcome.\n\n1. A deposit of $200.\nRent: $800 a month");
    const at = (t: string) => l.pages[0].runs.find((r) => r.text.includes(t))!.line;
    expect(at("PET AGREEMENT")).toBe(0);
    expect(at("Pets are welcome.")).toBe(2);
    expect(at("A deposit")).toBe(4);
    expect(at("$800")).toBe(5);
  });
});
