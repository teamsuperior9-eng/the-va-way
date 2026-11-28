import { describe, expect, it } from "vitest";
import { FAIR_HOUSING, TEXT_DRAFT_MAX } from "../../functions/src/ai";
import { MERGE_FIELDS, SNIPPETS, STARTER_DOCS, fieldsIn, fillSnippet } from "./starter-library";

const RISKY = [
  /\bguarantee/i, /\bno (vouchers|section 8)\b/i, /\bsection 8\b/i, /\bprofessionals?\b/i, /\badults\b/i,
  /\bworking (adults|people)\b/i, /\bdisabilit/i, /\bmedical\b/i, /\bdiagnos/i, /\bcriminal\b/i, /\bfelon/i,
  /\bVA[- ]approved\b/i, /\bsupervis/i, /\b(only|just) (for )?(veterans|nurses|women|men|seniors)\b/i,
];
const all = [...SNIPPETS.map((s) => ({ key: s.key, text: `${s.subject ?? ""}\n${s.body}` })), ...STARTER_DOCS.map((d) => ({ key: d.key, text: `${d.what}\n${d.body}` }))];

describe("the starter library", () => {
  it("has unique keys", () => {
    const keys = [...SNIPPETS.map((s) => s.key), ...STARTER_DOCS.map((d) => d.key)];
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("uses only known merge fields", () => {
    for (const s of [...SNIPPETS, ...STARTER_DOCS]) for (const f of fieldsIn(s)) expect(MERGE_FIELDS, `${s.key}: {${f}}`).toHaveProperty(f);
  });

  it("passes the fair housing checks", () => {
    for (const { key, text } of all) {
      expect(FAIR_HOUSING.test(text), key).toBe(false);
      for (const r of RISKY) expect(r.test(text), `${key} matches ${r}`).toBe(false);
    }
  });

  it("keeps texts short enough to send", () => {
    for (const s of SNIPPETS.filter((x) => x.channel === "text" && x.group !== "listing")) expect(s.body.length, s.key).toBeLessThanOrEqual(TEXT_DRAFT_MAX);
  });

  it("welcomes assistance animals wherever pets come up", () => {
    for (const { key, text } of all.filter((x) => /\bpets?\b/i.test(x.text))) expect(text, key).toMatch(/assistance animals/i);
  });

  it("fills fields it has and leaves the rest for a person to spot", () => {
    const s = SNIPPETS.find((x) => x.key === "rent-reminder")!;
    const out = fillSnippet(s, { first_name: "Ana", rent_amount: "$750" });
    expect(out.subject).toBe("Rent of $750 is due {due_date}");
    expect(out.body).toContain("Hi Ana,");
    expect(out.body).toContain("{pay_link}");
  });
});
