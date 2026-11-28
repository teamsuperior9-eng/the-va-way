import { describe, expect, it } from "vitest";
import { LAUNCH_PACK, LP_CHECK_WORDING, LP_NOTES, LP_SNIPPETS, bracketsIn, fillBrackets } from "./launch-pack";
import { ALL_SNIPPETS, snippetOf } from "./message-library";

const words = (t: string) => t.split(/\s+/).filter(Boolean);

describe("Launch Pack", () => {
  it("has every file, in course order, with a PDF or her text", () => {
    expect(LAUNCH_PACK.length).toBe(61);
    LAUNCH_PACK.forEach((f, i) => {
      expect(f.order).toBe(i);
      expect(f.pdf || f.text, f.id).toBeTruthy();
      if (i) expect(f.lesson).toBeGreaterThanOrEqual(LAUNCH_PACK[i - 1].lesson);
    });
    expect(new Set(LAUNCH_PACK.map((f) => f.id)).size).toBe(LAUNCH_PACK.length);
  });

  it("keeps her words: every piece is cut from the file's text, and none of it is lost", () => {
    for (const f of LAUNCH_PACK.filter((x) => x.pieces?.length)) {
      const text = f.text!;
      for (const p of f.pieces!) {
        expect(text.includes(p.text), `${f.id}: piece text`).toBe(true);
        for (const line of p.body.split("\n").filter((l) => l.trim())) expect(text.includes(line), `${f.id}: ${line.slice(0, 40)}`).toBe(true);
        if (p.subject) expect(text.includes(p.subject), `${f.id}: subject`).toBe(true);
      }
      // Split files: from the first piece on, the pieces hold every word of the file.
      const joined = words(f.pieces!.map((p) => p.text).join("\n"));
      const all = words(text);
      expect(all.slice(all.length - joined.length), f.id).toEqual(joined);
    }
  });

  it("has 44 messages and scripts, each with a body, and unique keys across every built-in message", () => {
    expect(LP_SNIPPETS.length).toBe(44);
    for (const s of LP_SNIPPETS) expect(s.body.trim().length, s.key).toBeGreaterThan(20);
    expect(new Set(ALL_SNIPPETS.map((s) => s.key)).size).toBe(ALL_SNIPPETS.length);
    expect(snippetOf("lp-01-1")?.subject).toBeTruthy();
    expect(LP_SNIPPETS.filter((s) => s.channel === "email").every((s) => !!s.subject || ["lp-50-1", "lp-51-1"].includes(s.key))).toBe(true);
  });

  it("notes and wording checks point at real files", () => {
    const ids = new Set(LAUNCH_PACK.map((f) => f.id));
    for (const k of Object.keys(LP_NOTES)) expect(ids.has(k), k).toBe(true);
    for (const k of LP_CHECK_WORDING) expect(LP_NOTES[k], k).toBeTruthy();
  });

  it("leaves out other people's contact details from lesson 10's page", () => {
    expect(LAUNCH_PACK.some((f) => f.id === "10")).toBe(false);
    for (const f of LAUNCH_PACK) expect(f.text ?? "", f.id).not.toMatch(/RakoolSprings|happygirl/i);
  });

  it("fills the placeholders CoBunk knows and leaves the rest for a person", () => {
    const out = fillBrackets("Hey [First Name], it's [Your Name] at [Company Name]. Rent for [Month] is due.", { first_name: "Dana", sender_name: "Sam", company: "Fortwell Living" });
    expect(out).toBe("Hey Dana, it's Sam at Fortwell Living. Rent for [Month] is due.");
    expect(bracketsIn(out)).toEqual(["[Month]"]);
    expect(fillBrackets("Hi [First Name]", {})).toBe("Hi [First Name]");
  });
});
