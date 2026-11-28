import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import { logMessage } from "./ops-run";
import { updateHouse, updatePerson } from "./ops";
import {
  callBlock, contactFacts, emailAsSent, emailBlock, logListingMessage, recipients, sampleCall, sampleDraftFor, sampleEmail, sampleText, saveCallSummary, sentToday,
  suggestedFollowUp, textAsSent, textBlock, type Reach,
} from "./ops-contact";
import { STOP_LINE } from "../../functions/src/sms";

// 18:00 UTC is 8am in Hawaii and 1pm in New York: every US zone is open.
const OPEN = "2026-11-28T18:30:00.000Z";
// 15:00 UTC is 7am in Los Angeles: closed somewhere for a number with no known state.
const EARLY = "2026-11-28T15:00:00.000Z";
const REACH: Reach = { connected: true, textsToday: 0, callsToday: 0, myPhone: "(951) 555-0101", mailingAddress: "PO Box 1, Riverside, CA 92501" };

describe("who to reach", () => {
  it("is the lead's contact, plus the owner on record when that's someone else", () => {
    const s = seed();
    expect(recipients(s, "l-aspen").map((p) => p.id)).toEqual(["p-mike"]);
    const withOwner = updateHouse(s, "aspen", { ownerRecord: { names: ["Owner of record"], checkedOn: "2026-11-27", personId: "p-paul" } as never });
    expect(recipients(withOwner, "l-aspen").map((p) => p.id)).toEqual(["p-mike", "p-paul"]);
  });
  it("gives the AI only the facts on file", () => {
    const f = contactFacts(seed(), { leadId: "l-aspen", personId: "p-mike", senderName: "Ana Ruiz", now: OPEN });
    expect(f.orgName).toBeTruthy();
    expect(f.to.role).toBe("owner");
    expect(f.today).toBe("2026-11-28");
  });
  it("writes a sample draft that's marked as one", () => {
    const d = sampleDraftFor(seed(), { leadId: "l-aspen", personId: "p-mike", senderName: "Ana", now: OPEN, channel: "text" });
    expect(d.sample).toBe(true);
    expect(d.body).toMatch(/organization/);
  });
});

describe("why a button is off", () => {
  const s = seed();
  const mike = s.people.find((p) => p.id === "p-mike")!;
  it("texts: no number, STOP, not connected, the cap, quiet hours", () => {
    expect(textBlock(mike, undefined, REACH, OPEN)).toBeNull();
    expect(textBlock({ ...mike, phone: undefined }, undefined, REACH, OPEN)).toMatch(/no mobile number/);
    expect(textBlock({ ...mike, textOptOut: true }, undefined, REACH, OPEN)).toMatch(/STOP/);
    expect(textBlock(mike, undefined, { ...REACH, connected: false }, OPEN)).toMatch(/connects Twilio/);
    expect(textBlock(mike, undefined, { ...REACH, textsToday: 50 }, OPEN)).toMatch(/50 texts/);
    expect(textBlock(mike, undefined, REACH, EARLY)).toMatch(/8am to 9pm/);
  });
  it("uses the house's state for quiet hours when it knows it", () => {
    const ny = { ...s.houses.find((h) => h.id === "aspen")!, state: "NY" };
    // 15:00 UTC is 10am in New York.
    expect(textBlock(mike, ny, REACH, EARLY)).toBeNull();
  });
  it("calls: needs your own phone, and the same hours", () => {
    expect(callBlock(mike, undefined, REACH, OPEN)).toBeNull();
    expect(callBlock(mike, undefined, { ...REACH, myPhone: "" }, OPEN)).toMatch(/your own phone/);
    expect(callBlock(mike, undefined, REACH, EARLY)).toMatch(/8am to 9pm/);
  });
  it("email: needs an address, no unsubscribe, and the company's mailing address", () => {
    const paul = s.people.find((p) => p.id === "p-paul")!;
    expect(emailBlock(paul, REACH)).toBeNull();
    expect(emailBlock(mike, REACH)).toMatch(/no email/);
    expect(emailBlock({ ...paul, unsubscribed: true }, REACH)).toMatch(/asked not to/);
    expect(emailBlock(paul, { mailingAddress: " " })).toMatch(/mailing address/);
  });
});

describe("sample mode records, never sends", () => {
  it("the first text names the company and adds the STOP line; later ones don't", () => {
    let s = seed();
    const mike = s.people.find((p) => p.id === "p-mike")!;
    const first = textAsSent(s, mike, "Hi Mike, open to a company lease?");
    expect(first.startsWith(`${s.org.name}: `)).toBe(true);
    expect(first.endsWith(STOP_LINE)).toBe(true);
    s = sampleText(s, { personId: "p-mike", houseId: "aspen", body: "Hi Mike, open to a company lease?" }, OPEN);
    const m = s.messages.at(-1)!;
    expect(m).toMatchObject({ channel: "text", dir: "out", via: "sent", simulated: true });
    expect(m.body.endsWith(STOP_LINE)).toBe(true);
    expect(s.activities[0]).toMatchObject({ kind: "text", personId: "p-mike" });
    expect(s.activities[0].text).toContain("(sample mode: nothing sent)");
    expect(textAsSent(s, mike, "Thursday works.")).toBe("Thursday works.");
    expect(sentToday(s, OPEN).texts).toBe(1);
  });
  it("an email gets the postal address and the unsubscribe line", () => {
    const s = sampleEmail(seed(), { personId: "p-paul", houseId: "cedar", subject: "Your house", text: "Hi Paul", mailingAddress: "PO Box 1, Riverside, CA 92501" }, OPEN);
    expect(s.messages.at(-1)!.body).toBe(emailAsSent(s.org.name, "PO Box 1, Riverside, CA 92501", "Hi Paul"));
    expect(s.messages.at(-1)!.body).toMatch(/PO Box 1[\s\S]*unsubscribe/);
    expect(s.activities[0].kind).toBe("email");
  });
  it("a call through CoBunk and a listing message are logged on the lead", () => {
    let s = sampleCall(seed(), { leadId: "l-aspen", personId: "p-mike", houseId: "aspen" }, OPEN);
    expect(s.activities[0]).toMatchObject({ kind: "call", houseId: "aspen" });
    expect(s.leads.find((l) => l.id === "l-aspen")).toMatchObject({ attempts: 1, lastCallAt: OPEN });
    expect(sentToday(s, OPEN).calls).toBe(1);
    s = logListingMessage(s, { personId: "p-mike", houseId: "aspen", body: "Hello" }, OPEN);
    expect(s.activities[0]).toMatchObject({ kind: "listing-message", personId: "p-mike" });
  });
  it("a STOP reply turns texts off for them", () => {
    const s = logMessage(seed(), { personId: "p-mike", channel: "text", dir: "in", at: OPEN, body: "STOP", via: "logged" });
    expect(s.people.find((p) => p.id === "p-mike")!.textOptOut).toBe(true);
    const t = logMessage(seed(), { personId: "p-mike", channel: "text", dir: "in", at: OPEN, body: "End of the month works", via: "logged" });
    expect(t.people.find((p) => p.id === "p-mike")!.textOptOut).toBeUndefined();
  });
});

describe("saving a call summary", () => {
  const sum = { summary: "Open to it, wants to talk to his wife.", answer: "call_back" as const, nextStep: "Call back", nextDate: "2026-12-03", anotherHouse: true, anotherHouseNote: "A duplex in March." };
  it("saves it to the lead, moves the stage and adds the follow-up", () => {
    const s0 = seed();
    const before = s0.leads.find((l) => l.id === "l-aspen")!;
    const s = saveCallSummary(s0, { leadId: "l-aspen", summary: sum, stage: "call_back", followUp: { title: "Call Mike back", due: "2026-12-03" }, placed: "own" }, OPEN);
    const lead = s.leads.find((l) => l.id === "l-aspen")!;
    expect(lead.status).toBe("call_back");
    expect(lead.attempts).toBe(before.attempts + 1);
    expect(s.activities[0]).toMatchObject({ kind: "call", personId: "p-mike", houseId: "aspen" });
    expect(s.activities[0].text).toMatch(/Answer: Call back\. Next: Call back \(2026-12-03\)\. Another house coming: A duplex in March\./);
    expect(s.tasks.at(-1)).toMatchObject({ title: "Call Mike back", due: "2026-12-03", personId: "p-mike" });
  });
  it("doesn't count a CoBunk call twice, and leaves a deal alone", () => {
    const s0 = updatePerson(seed(), "p-mike", {});
    const s = saveCallSummary(s0, { leadId: "l-aspen", summary: sum, stage: null, placed: "cobunk" }, OPEN);
    expect(s.leads.find((l) => l.id === "l-aspen")!.attempts).toBe(0);
    expect(s.activities[0].kind).toBe("note");
    expect(s.tasks.length).toBe(s0.tasks.length);
    const d = saveCallSummary(s0, { leadId: "l-cedar", summary: sum, stage: "not_interested", placed: "own" }, OPEN);
    expect(d.leads.find((l) => l.id === "l-cedar")!.status).toBe("deal");
  });
  it("suggests a follow-up from the next step", () => {
    expect(suggestedFollowUp(sum, "Mike T.", OPEN)).toEqual({ title: "Call back (Mike)", due: "2026-12-03" });
    expect(suggestedFollowUp({ ...sum, nextStep: "", nextDate: undefined }, "Owner of 9 Elm", OPEN).title).toBe("Follow up with the owner");
  });
});
