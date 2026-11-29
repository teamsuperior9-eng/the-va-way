import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import { BUILT_INS } from "./esign-library";
import { addSource, duplicateSource, removeSource } from "./ops-docs";
import { builtInNew, builtInOf, builtInRows, hideBuiltIn, isBuiltInRow, restoreBuiltIns } from "./library";

const NOW = "2030-01-01T10:00:00.000Z";
const LINK = "https://app.example/form/o1";

describe("one library", () => {
  it("lists every document CoBunk comes with, each ready to work like the company's own", () => {
    const s = seed();
    const rows = builtInRows(s, LINK, NOW);
    const shown = BUILT_INS.filter((t) => !s.docSources.some((x) => x.builtIn === t.key || (x.template === t.key && x.title === t.title)));
    expect(rows).toHaveLength(shown.length);
    expect(rows.every(isBuiltInRow)).toBe(true);
    const written = rows.find((x) => !builtInOf(x)?.pdfOnly && builtInOf(x)!.roles.length)!;
    expect(written.body.length).toBeGreaterThan(20);
    expect(written.fields.length).toBeGreaterThan(0);
  });

  it("an edited one takes the library one's place; a copy doesn't; a deleted one stays gone until brought back", () => {
    const s = seed();
    const t = BUILT_INS.find((x) => !x.pdfOnly && x.roles.length && !s.docSources.some((y) => y.template === x.key))!;
    const id = `builtin:${t.key}`;
    const edited = addSource(s, builtInNew(s, t, LINK), NOW);
    expect(builtInRows(edited.state, LINK, NOW).some((x) => x.id === id)).toBe(false);
    const copy = addSource(s, builtInNew(s, t, LINK, true), NOW);
    expect(builtInRows(copy.state, LINK, NOW).some((x) => x.id === id)).toBe(true);
    expect(duplicateSource(edited.state, edited.id, NOW).state.docSources.find((x) => x.title.endsWith("(copy)"))?.builtIn).toBeUndefined();

    const hidden = hideBuiltIn(removeSource(edited.state, edited.id), t.key);
    expect(builtInRows(hidden, LINK, NOW).some((x) => x.id === id)).toBe(false);
    expect(builtInRows(restoreBuiltIns(hidden), LINK, NOW).some((x) => x.id === id)).toBe(true);
  });
});
