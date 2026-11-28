import { describe, expect, it } from "vitest";
import {
  DRAFT_CHANNELS, DRAFT_SYSTEM, FOLLOW_UP_CHANNELS, SUMMARY_SCHEMA, SUMMARY_SYSTEM, TEXT_DRAFT_MAX, draftProblems, draftSchema, draftUserText, factsText, nameFix, parseDraft, parseSummary, sampleDraft,
  sampleSummary, summaryUserText, type DraftFacts,
} from "./ai";

const FACTS: DraftFacts = {
  orgName: "Sunrise Homes",
  senderName: "Ana Ruiz",
  house: { address: "2210 Cedar Rd", city: "Riverside", state: "CA", bedrooms: 5, bathrooms: 2, askingRent: 1650, source: "listing", listedBy: "none" },
  to: { name: "Paul R.", role: "owner" },
  today: "2026-11-28",
};

describe("the prompts", () => {
  it("carry the course's opening and the rules", () => {
    expect(DRAFT_SYSTEM).toMatch(/organization/);
    expect(DRAFT_SYSTEM).toMatch(/looks right for our needs/);
    expect(DRAFT_SYSTEM).toMatch(/open to an organization holding the lease/);
    expect(DRAFT_SYSTEM).toMatch(/VA-approved/);
    expect(DRAFT_SYSTEM).toMatch(/guarantee/i);
    expect(DRAFT_SYSTEM).toMatch(/Fair housing/);
    expect(DRAFT_SYSTEM).toMatch(/urgency/);
    expect(DRAFT_SYSTEM).toMatch(/never send anything/);
    expect(SUMMARY_SYSTEM).toMatch(/anotherHouse/);
  });
  it("stay the same on every request, so they cache", () => {
    expect(DRAFT_SYSTEM).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(DRAFT_SYSTEM).not.toContain("Sunrise");
  });
  it("put only the server's facts in the user turn", () => {
    const t = factsText(FACTS);
    expect(t).toContain("Company: Sunrise Homes");
    expect(t).toContain("Bedrooms: 5");
    expect(t).toContain("Listed rent: $1650 a month");
    expect(t).toContain("Listed by: no agent, office or broker named on the listing");
    expect(t).toContain("Today: 2026-11-28");
  });
  it("add the current draft and the instruction for a change", () => {
    const t = draftUserText(FACTS, "text", { instruction: "Shorter", previous: "Hi Paul, ..." });
    expect(t).toContain("Write: the text.");
    expect(t).toContain('"""\nHi Paul, ...\n"""');
    expect(t).toContain("The team member asks: Shorter");
    expect(draftUserText(FACTS, "listing-message")).toContain("Write: a listing message.");
  });
  it("cut long instructions and strip control characters", () => {
    const t = draftUserText(FACTS, "text", { instruction: `a\u0000${"x".repeat(500)}` });
    expect(t).not.toContain("\u0000");
    expect(t.split("asks: ")[1].length).toBeLessThanOrEqual(200);
  });
  it("give the weekday for dates in call notes", () => {
    expect(summaryUserText(FACTS, "call back thursday")).toContain("Today: 2026-11-28 (Saturday)");
  });
  it("ask for a closed JSON shape", () => {
    expect(draftSchema("email")).toMatchObject({ required: ["subject", "body"], additionalProperties: false });
    expect(draftSchema("text")).toMatchObject({ required: ["body"] });
    expect(draftSchema("call")).toMatchObject({ required: ["opener", "points", "objections", "close"] });
    expect(SUMMARY_SCHEMA).toMatchObject({ additionalProperties: false });
  });
});

describe("reading what comes back", () => {
  it("reads a text and an email", () => {
    expect(parseDraft("text", JSON.stringify({ body: " Hi Paul " }))).toEqual({ channel: "text", body: "Hi Paul" });
    expect(parseDraft("email", JSON.stringify({ subject: "Your house", body: "Hi" }))).toEqual({ channel: "email", subject: "Your house", body: "Hi" });
  });
  it("reads a call script and writes it out as text", () => {
    const r = parseDraft("call", JSON.stringify({ opener: "Hi, this is Ana.", points: ["One", "Two"], objections: [{ question: "Who lives there?", answer: "Working adults." }, { question: "", answer: "x" }], close: "Can I see it?" }));
    expect(r.script?.objections).toHaveLength(1);
    expect(r.body).toContain("Opener: Hi, this is Ana.");
    expect(r.body).toContain('- "Who lives there?" → Working adults.');
  });
  it("refuses empty or broken answers", () => {
    expect(() => parseDraft("text", "{}")).toThrow();
    expect(() => parseDraft("text", "not json")).toThrow();
    expect(() => parseDraft("call", JSON.stringify({ opener: "", points: [] }))).toThrow();
  });
  it("reads a summary, keeping only a real date and a known answer", () => {
    const s = parseSummary(JSON.stringify({ summary: "Open to it.", answer: "yes", nextStep: "Set a viewing", nextDate: "2026-12-03", anotherHouse: true, anotherHouseNote: "A duplex frees up in March." }));
    expect(s).toEqual({ summary: "Open to it.", answer: "yes", nextStep: "Set a viewing", nextDate: "2026-12-03", anotherHouse: true, anotherHouseNote: "A duplex frees up in March." });
    const t = parseSummary(JSON.stringify({ summary: "Hm.", answer: "perhaps", nextStep: "", nextDate: "Thursday", anotherHouse: false, anotherHouseNote: "x" }));
    expect(t.answer).toBe("maybe");
    expect(t.nextDate).toBeUndefined();
    expect(t.anotherHouseNote).toBeUndefined();
  });
});

describe("the guardrails, checked on every draft", () => {
  const ok = { body: "Hi Paul, this is Ana with Sunrise Homes. Is your house open to a company lease?" };
  it("passes a plain, honest draft", () => {
    expect(draftProblems("text", ok, "Sunrise Homes")).toEqual([]);
  });
  it("catches long texts", () => {
    expect(draftProblems("text", { body: `Sunrise Homes ${"x".repeat(TEXT_DRAFT_MAX)}` }, "Sunrise Homes")[0]).toMatch(/characters/);
  });
  it("catches false urgency, endorsements and guarantees", () => {
    expect(draftProblems("text", { body: `${ok.body} Act now, this is a limited-time offer.` }, "Sunrise Homes").join()).toMatch(/hurry/);
    expect(draftProblems("text", { body: `${ok.body} We're VA-approved.` }, "Sunrise Homes").join()).toMatch(/endorsement/);
    expect(draftProblems("text", { body: `${ok.body} Approved by the VA.` }, "Sunrise Homes").join()).toMatch(/endorsement/);
    expect(draftProblems("text", { body: `${ok.body} Guaranteed rent every month.` }, "Sunrise Homes").join()).toMatch(/guarantee/);
  });
  it("catches fair housing problems", () => {
    expect(draftProblems("text", { body: `${ok.body} No kids or Section 8.` }, "Sunrise Homes").join()).toMatch(/protected/);
    expect(draftProblems("email", { subject: "Hi", body: `${ok.body} Perfect for Christians.` }, "Sunrise Homes").join()).toMatch(/protected/);
    expect(draftProblems("text", { body: `${ok.body} Adults only.` }, "Sunrise Homes").join()).toMatch(/protected/);
  });
  it("needs the company's name, and can add it itself", () => {
    const d = { body: "Hi Paul, open to a company lease?" };
    expect(draftProblems("text", d, "Sunrise Homes")).toEqual(["It doesn't name the company."]);
    expect(nameFix("text", d, "Sunrise Homes").body).toBe("Sunrise Homes: Hi Paul, open to a company lease?");
    expect(nameFix("email", { subject: "Hi", body: "Hello" }, "Sunrise Homes").body).toBe("Hello\n\nSunrise Homes");
  });
});

describe("sample drafts", () => {
  it("follow the opening and pass the same checks, on every channel", () => {
    for (const ch of ["text", "email", "listing-message", "call"] as const) {
      const d = sampleDraft(FACTS, ch);
      expect(d.sample).toBe(true);
      expect(draftProblems(ch, d, FACTS.orgName)).toEqual([]);
      expect(d.body).toMatch(/organization|housing company/);
    }
    expect(sampleDraft(FACTS, "text").body).toContain("looks right for our needs");
  });
  it("take shorter, friendlier and mention…", () => {
    expect(sampleDraft(FACTS, "text", "Shorter").body.length).toBeLessThan(sampleDraft(FACTS, "text").body.length);
    expect(sampleDraft(FACTS, "email", "Friendlier").body).toContain("Thanks so much");
    expect(sampleDraft(FACTS, "text", "Mention we handle repairs").body).toContain("we handle repairs");
    expect(sampleDraft(FACTS, "text", "x".repeat(1000)).body.length).toBeLessThanOrEqual(TEXT_DRAFT_MAX);
  });
  it("write to an agent as the listing contact", () => {
    expect(sampleDraft({ ...FACTS, to: { name: "Kim", role: "listing contact" } }, "text").body).toContain("Would the owner be open");
  });
  it("summarize notes roughly, with an answer and a date", () => {
    const s = sampleSummary("Said call back Thursday, busy now. Has another house coming in March.", "2026-11-28");
    expect(s).toMatchObject({ answer: "call_back", nextDate: "2026-12-03", anotherHouse: true, sample: true });
    expect(sampleSummary("Not interested.", "2026-11-28").answer).toBe("no");
    expect(sampleSummary("Yes, interested, come see it tomorrow", "2026-11-28")).toMatchObject({ answer: "yes", nextDate: "2026-11-29" });
  });
});

describe("follow-up drafts (nudge, standby, negotiate)", () => {
  const vias = ["text", "email", "listing-message"] as const;
  it("are channels draftOutreach takes, with the rules kept in the prompt", () => {
    for (const ch of FOLLOW_UP_CHANNELS) expect(DRAFT_CHANNELS).toContain(ch);
    expect(DRAFT_SYSTEM).toMatch(/nudge:/);
    expect(DRAFT_SYSTEM).toMatch(/next 3 months/);
    expect(DRAFT_SYSTEM).toMatch(/cleaning|clean and paint/);
    expect(DRAFT_SYSTEM).toMatch(/Never send anything|never send anything/);
    expect(DRAFT_SYSTEM).toMatch(/Never name a data service/);
    expect(DRAFT_SYSTEM).not.toMatch(/\$\d/);
  });
  it("say how it goes out, which nudge and the amount in the facts", () => {
    const t = draftUserText({ ...FACTS, followUp: { via: "email", nudge: 2 } }, "nudge");
    expect(t).toContain("Send as: an email");
    expect(t).toContain("nudge 2 of 2 (the last one)");
    expect(draftUserText({ ...FACTS, followUp: { via: "text", amount: 450 } }, "negotiate")).toContain("Amount to ask off the first month: $450");
    expect(draftSchema("standby", "email")).toMatchObject({ required: ["subject", "body"] });
    expect(draftSchema("standby", "text")).toMatchObject({ required: ["body"] });
    expect(parseDraft("nudge", JSON.stringify({ subject: "Hi", body: "Hello" }), "email")).toMatchObject({ subject: "Hi" });
    expect(parseDraft("nudge", JSON.stringify({ subject: "Hi", body: "Hello" }), "text").subject).toBeUndefined();
  });
  it("have sample drafts that pass the same checks, by every way out", () => {
    for (const ch of FOLLOW_UP_CHANNELS) for (const via of vias) for (const nudge of [1, 2] as const) {
      const d = sampleDraft({ ...FACTS, followUp: { via, nudge, amount: 300 } }, ch);
      expect(d.sample).toBe(true);
      expect(draftProblems(ch, d, FACTS.orgName, { via, amount: 300 })).toEqual([]);
      if (via === "email") expect(d.subject).toBeTruthy();
    }
    expect(sampleDraft({ ...FACTS, followUp: { via: "text" } }, "standby").body).toMatch(/another house .*next 3 months/);
    expect(sampleDraft({ ...FACTS, followUp: { via: "text", amount: 1250 } }, "negotiate").body).toContain("$1,250");
    expect(sampleDraft({ ...FACTS, followUp: { via: "text", nudge: 2 } }, "nudge").body).toMatch(/won't keep messaging/);
  });
  it("are checked: a text stays short, standby asks about another house, the ask says its amount and why", () => {
    const ok = { body: "Hi Paul, Ana with Sunrise Homes. Do you have another house coming free in the next 3 months?" };
    expect(draftProblems("standby", ok, "Sunrise Homes", { via: "text" })).toEqual([]);
    expect(draftProblems("standby", { body: "Sunrise Homes: would you reconsider?" }, "Sunrise Homes").join()).toMatch(/another house/);
    expect(draftProblems("nudge", { body: `Sunrise Homes ${"x".repeat(TEXT_DRAFT_MAX)}` }, "Sunrise Homes", { via: "text" }).join()).toMatch(/characters/);
    expect(draftProblems("nudge", { body: `Sunrise Homes ${"x".repeat(TEXT_DRAFT_MAX)}` }, "Sunrise Homes", { via: "email" }).join()).toMatch(/subject/);
    const ask = { body: "Sunrise Homes here. We clean and paint before move-in. Would you take $300 off the first month?" };
    expect(draftProblems("negotiate", ask, "Sunrise Homes", { amount: 300 })).toEqual([]);
    expect(draftProblems("negotiate", ask, "Sunrise Homes", { amount: 400 }).join()).toMatch(/\$400/);
    expect(draftProblems("negotiate", { body: "Sunrise Homes: would you take $300 off?" }, "Sunrise Homes", { amount: 300 }).join()).toMatch(/cleaning and painting/);
  });
  it("catch pressure, urgency, guarantees and fair-housing problems in follow-ups too", () => {
    const base = "Hi Paul, Ana with Sunrise Homes again. Open to an organization holding the lease?";
    expect(draftProblems("nudge", { body: `${base} This is your final notice.` }, "Sunrise Homes").join()).toMatch(/pressures/);
    expect(draftProblems("negotiate", { body: `${base} We clean and paint. $300 off or we'll walk away.` }, "Sunrise Homes").join()).toMatch(/pressures/);
    expect(draftProblems("nudge", { body: `${base} Act now.` }, "Sunrise Homes").join()).toMatch(/hurry/);
    expect(draftProblems("nudge", { body: `${base} Guaranteed rent.` }, "Sunrise Homes").join()).toMatch(/guarantee/);
    expect(draftProblems("standby", { body: `${base} Another house? Adults only.` }, "Sunrise Homes").join()).toMatch(/protected/);
    expect(draftProblems("nudge", { body: "Hi Paul, just checking in." }, "Sunrise Homes").join()).toMatch(/name the company/);
  });
});
