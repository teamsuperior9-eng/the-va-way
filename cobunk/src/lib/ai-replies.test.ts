import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import type { AppState } from "./types";
import type { ToSend } from "./workflow-types";
import { AI_REPLIES_PER_DAY, REPLY_TEXT_MAX, replyFacts, replyProblems, routeInbound, sampleReply } from "./ai-replies";
import { EMOJIS, PERSONALITIES, voiceOf } from "./ai-voice";
import { autoRecipients, docChoice, docChoices, prepareAutoDoc, sampleAutoSend, staleReason, withLink } from "./auto-docs";
import { BUILT_INS } from "./esign-library";
import { builtInNew } from "./library";
import { addSource } from "./ops-docs";

const NOW = "2026-12-01T15:00:00.000Z";
const ORIGIN = "https://app.cobunk.com";

/** Sample company, plus Noor: an applicant with no application yet (new to the company). */
const state = (): AppState => {
  const s = seed();
  return { ...s, people: [...s.people, { id: "p-noor", orgId: s.org.id, name: "Noor B.", email: "noor@example.com", textOk: true, roles: ["applicant"], createdAt: NOW }] };
};
const send = (s: AppState, x: Partial<ToSend>): ToSend => ({ id: "t1", orgId: s.org.id, personId: "p-tanya", channel: "email", body: "Hi", status: "queued", auto: true, createdAt: NOW, ...x });

describe("AI answers to people who write in", () => {
  it("answers a routine question from someone already working with the company, from their records", () => {
    const s = state();
    expect(routeInbound(s, "p-tanya", "What's my move-in date?", NOW, "text")).toMatchObject({ mode: "auto" });
    const p = s.people.find((x) => x.id === "p-tanya")!;
    expect(replyFacts(s, p, NOW).some((f) => f.startsWith("Move-in date"))).toBe(true);
    const r = sampleReply(s, p, "What's my move-in date?", NOW);
    expect(r).toMatchObject({ routine: true, topic: "move_in" });
    expect(r.reply).toMatch(/^Hi Tanya, your move-in date is \w+day, December 5\./);
    expect(replyProblems(s, p, r.reply, "text", NOW)).toEqual([]);
  });

  it("stays out of keywords, strangers and people who said stop", () => {
    const s = state();
    expect(routeInbound(s, undefined, "Is the room open?", NOW, "email").mode).toBe("skip");
    expect(routeInbound(s, "p-tanya", "STOP", NOW, "text").mode).toBe("skip");
    const off = { ...s, people: s.people.map((p) => (p.id === "p-tanya" ? { ...p, textOptOut: true } : p)) };
    expect(routeInbound(off, "p-tanya", "When is my tour?", NOW, "text").mode).toBe("skip");
  });

  it("hands a person anything urgent, sensitive or from someone new", () => {
    const s = state();
    expect(routeInbound(s, "p-tanya", "I smell gas in the kitchen", NOW, "text")).toMatchObject({ mode: "draft", urgent: true });
    expect(routeInbound(s, "p-tanya", "When do I get my deposit back?", NOW, "text").reason).toMatch(/money they question/);
    expect(routeInbound(s, "p-tanya", "Do you take section 8?", NOW, "text").reason).toMatch(/housing assistance/);
    expect(routeInbound(s, "p-tanya", "I need an accommodation for my wheelchair", NOW, "text").reason).toMatch(/disability or accommodation/);
    expect(routeInbound(s, "p-tanya", "I'm moving out next month", NOW, "text").reason).toMatch(/ending their stay/);
    expect(routeInbound(s, "p-noor", "When can I tour?", NOW, "email").reason).toMatch(/new to you/);
  });

  it("follows the company's switch, the pause, and stops after a few answers a day", () => {
    const s = state();
    const off = { ...s, settings: { ...s.settings, automations: { ...s.settings.automations!, aiReplies: false } } } as AppState;
    expect(routeInbound(off, "p-tanya", "When is my tour?", NOW, "text").mode).toBe("draft");
    const paused = { ...s, settings: { ...s.settings, automations: { ...s.settings.automations!, paused: true } } } as AppState;
    expect(routeInbound(paused, "p-tanya", "When is my tour?", NOW, "text").mode).toBe("draft");
    const answered = Array.from({ length: AI_REPLIES_PER_DAY }, (_, i) => send(s, { id: `ai-${i}`, replyTo: `m${i}`, status: "sent" }));
    expect(routeInbound({ ...s, toSend: [...s.toSend, ...answered] }, "p-tanya", "When is my tour?", NOW, "text").reason).toMatch(/times today/);
  });

  it("won't send an answer with an amount, a link or a phone number the records don't have", () => {
    const s = state();
    const p = s.people.find((x) => x.id === "p-tanya")!;
    expect(replyProblems(s, p, "Hi Tanya, your rent is $1,999.", "text", NOW)).toEqual([expect.stringMatching(/\$1,999/)]);
    expect(replyProblems(s, p, "Pay at https://pay.example.com/x", "text", NOW)).toEqual(["It has a link that isn't in the records."]);
    expect(replyProblems(s, p, "Call us at (555) 999-1234", "text", NOW)).toEqual(["It has a phone number that isn't in the records."]);
    expect(replyProblems(s, p, "a".repeat(REPLY_TEXT_MAX + 1), "text", NOW)).toContain("It's too long.");
  });
});

describe("the AI's personality", () => {
  it("says how to sound, with emojis only when the company wants them", () => {
    const base = { tone: "Warm and professional", signOff: "The Sunrise team" };
    expect(voiceOf({ ...base, personality: "casual", emoji: "lots" })).toContain(PERSONALITIES.casual.prompt);
    expect(voiceOf({ ...base, personality: "casual", emoji: "lots" })).toContain(EMOJIS.lots.prompt);
    expect(voiceOf({ ...base, personality: "professional", emoji: "none" })).toContain(EMOJIS.none.prompt);
    expect(voiceOf({ ...base, voiceNotes: "Say y'all." })).toContain("Say y'all.");
  });
});

/** The sample company with its own copy of the Room Inventory Form, saved from the library. */
const withInventory = (): AppState => {
  const s = state();
  return addSource(s, builtInNew(s, BUILT_INS.find((t) => t.key === "lp-40")!, `${ORIGIN}/form/${s.org.id}`), NOW).state;
};

describe("documents an automation sends", () => {
  it("offers the company's own signed templates first, then CoBunk's", () => {
    const s = withInventory();
    const all = docChoices(s);
    expect(all[0]).toMatchObject({ from: "yours", title: "Room Inventory Form" });
    expect(all.find((d) => d.key === "lp-31")).toMatchObject({ from: "built-in", roles: ["member"] });
    expect(all.find((d) => d.key === "lp-11")).toMatchObject({ from: "built-in", roles: ["member", "company"] });
    // The company made its own copy of the Room Inventory Form, so "lp-40" sends that copy, and it's listed once.
    expect(docChoice(s, "lp-40")).toMatchObject({ from: "yours" });
    expect(all.filter((d) => d.key === "lp-40")).toEqual([]);
    // Only a PDF: a person sends it.
    expect(all.some((d) => d.key === "lp-39-1")).toBe(false);
  });

  it("has the person sign in their place, and leaves a witness or a missing email to a person", () => {
    const s = withInventory();
    const tanya = s.people.find((x) => x.id === "p-tanya")!;
    expect(autoRecipients(s, ["member", "company"], tanya, {})).toEqual({ recipients: [
      { role: "member", personId: "p-tanya", name: "Tanya R.", email: "tanya.r@example.com" },
      { role: "company", name: "Alex" },
    ] });
    expect(autoRecipients(s, ["member", "witness"], tanya, {})).toMatchObject({ problem: expect.stringMatching(/witness/) });
    expect(prepareAutoDoc(s, send(s, { personId: "p-greg", doc: "lp-31", docId: "wfd-g" }), NOW, ORIGIN)).toEqual({ problem: "Greg F. has no email address." });

    // The same wording check as a document a person sends: a flagged one waits for a person.
    const own = s.docSources.find((x) => !x.pdf && x.roles?.includes("member"));
    expect(own).toBeTruthy();
    if (own) {
      const bad = { ...s, docSources: s.docSources.map((x) => (x.id === own.id ? { ...x, body: `${x.body}

No pets of any kind.` } : x)) };
      expect(prepareAutoDoc(bad, send(bad, { doc: own.id, docId: "wfd-p" }), NOW, ORIGIN)).toEqual({ problem: expect.stringMatching(/wording check/) });
    }
    const ok = prepareAutoDoc(s, send(s, { doc: "lp-31", docId: "wfd-ok" }), NOW, ORIGIN);
    expect("template" in ok && ok.template.length > 0).toBe(true);
  });

  it("Sample companies: the document is on record as sent, and the email carries its signing link", () => {
    const s = state();
    const t = send(s, { id: "t-doc", doc: "lp-31", docId: "wfd-t", subject: "Member Application to sign", body: "Please sign: {signing_link}" });
    const out = sampleAutoSend({ ...s, toSend: [t] }, NOW, ORIGIN);
    const d = out.state.docs.find((x) => x.id === "wfd-t")!;
    expect(d).toMatchObject({ status: "sent", personId: "p-tanya" });
    expect(out.requests.length).toBe(1);
    const done = out.state.toSend.find((x) => x.id === "t-doc")!;
    expect(done.status).toBe("sent");
    expect(done.body).toMatch(/^Please sign: https:\/\/app\.cobunk\.com\/sign\/\w+$/);
    // A reminder for it goes with the same link, and stops once it's signed.
    const r = send(s, { id: "t-rem", docId: "wfd-t", body: "Reminder" });
    expect(staleReason(out.state, r)).toBeNull();
    const signed = { ...out.state, docs: out.state.docs.map((x) => (x.id === "wfd-t" ? { ...x, status: "signed" as const } : x)) };
    expect(staleReason(signed, r)).toBe("It's already signed.");
    expect(withLink("No field here.", "L")).toBe("No field here.\n\nOpen it here: L");
  });
});
