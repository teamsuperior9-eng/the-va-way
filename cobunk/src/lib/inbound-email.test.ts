import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import { alertMark, inboundMark, inboundTaken, linkChoices, linkEmails, matchInbound, recentAlerts, sampleAlert, sampleInbound, streetPattern, takeInboundEmails } from "./inbound-email";
import type { AppState, Enrollment, House, Lead, Person } from "./types";
import type { InboundEmailDoc } from "../../functions/src/inbound";

const NOW = "2026-11-28T15:00:00.000Z";
const person = (id: string, name: string, email?: string, roles: Person["roles"] = ["owner_lead"]): Person => ({ id, orgId: "sunrise", name, email, textOk: false, roles, createdAt: NOW });
const house = (id: string, address: string, ownerId?: string): House => ({ id, orgId: "sunrise", address, city: "Riverside", ownerId, bedrooms: 4, status: "lead", source: "listing", rooms: [], createdAt: NOW });
const lead = (id: string, houseId: string, personId: string, status: Lead["status"] = "new"): Lead => ({ id, orgId: "sunrise", houseId, personId, status, attempts: 1, createdAt: NOW });

/** A small company: Jane Doe owns 1450 W Elm St, Bob Lee owns 22 Oak Ave, both leads. */
function company(): AppState {
  const s = seed();
  return {
    ...s,
    people: [person("p-jane", "Jane Doe", "jane@mail.test"), person("p-bob", "Bob Lee"), person("p-amy", "Amy Lin", "amy@mail.test"), person("p-me", "Ana Team", "ana@mail.test", ["team"])],
    houses: [house("h-elm", "1450 W Elm St, Riverside, CA", "p-jane"), house("h-oak", "22 Oak Ave", "p-bob")],
    leads: [lead("l-elm", "h-elm", "p-jane"), lead("l-oak", "h-oak", "p-bob", "voicemail")],
    messages: [],
    enrollments: [],
  };
}
const mail = (x: Partial<InboundEmailDoc>): InboundEmailDoc => ({
  id: "e-1", orgId: "sunrise", from: "x@mail.test", fromName: "", subject: "", text: "", attachments: [], relay: false, senderCheck: "pass", receivedAt: NOW, ...x,
});

describe("streetPattern", () => {
  it("matches a house's number and street name, with or without the direction", () => {
    const p = streetPattern("1450 W Elm St, Riverside, CA")!;
    expect(p.test("about 1450 elm st")).toBe(true);
    expect(p.test("1450 w. elm street")).toBe(true);
    expect(p.test("1450 west elm")).toBe(true);
    expect(p.test("11450 elm")).toBe(false);
    expect(p.test("1450 elmwood")).toBe(false);
    expect(streetPattern("Lot by the river")).toBeNull();
  });
});

describe("matchInbound", () => {
  it("matches the sender's own address first", () => {
    expect(matchInbound(company(), mail({ from: "jane@mail.test" }))).toEqual({ personId: "p-jane", houseId: "h-elm", how: "email" });
  });

  it("doesn't trust the address of a sender that failed DMARC, or a team member's", () => {
    expect(matchInbound(company(), mail({ from: "jane@mail.test", senderCheck: "fail" }))).toBeNull();
    expect(matchInbound(company(), mail({ from: "ana@mail.test" }))).toBeNull();
  });

  it("matches a Zillow reply by the house address and the owner's name", () => {
    const q = mail({ from: "a1b2@convo.zillow.com", relay: true, fromName: "Jane Doe via Zillow", subject: "Re: 1450 W Elm St", text: "Still available." });
    expect(matchInbound(company(), q)).toEqual({ personId: "p-jane", houseId: "h-elm", how: "house and name" });
    expect(matchInbound(company(), { ...q, fromName: "Zillow Rentals" })).toEqual({ personId: "p-jane", houseId: "h-elm", how: "house" });
    expect(matchInbound(company(), { ...q, fromName: "", subject: "New message", text: "Hi, this is Bob Lee. Yes it's for rent." })).toEqual({ personId: "p-bob", houseId: "h-oak", how: "name" });
  });

  it("finds the house's lead contact even when someone else owns it on record", () => {
    const s = company();
    const agentLed = { ...s, people: [...s.people, person("p-agent", "Kay Agent")], leads: [lead("l-elm2", "h-elm", "p-agent", "call_back"), ...s.leads.filter((l) => l.id !== "l-elm")] };
    expect(matchInbound(agentLed, mail({ from: "z@convo.zillow.com", relay: true, subject: "1450 Elm St" }))).toMatchObject({ personId: "p-agent", houseId: "h-elm" });
  });

  it("leaves it unmatched when the clues disagree or point nowhere", () => {
    const s = company();
    expect(matchInbound(s, mail({ from: "z@convo.zillow.com", relay: true, subject: "1450 Elm St", text: "Bob Lee here" }))).toBeNull();
    expect(matchInbound(s, mail({ from: "z@convo.zillow.com", relay: true, subject: "1450 Elm St and 22 Oak Ave" }))).toBeNull();
    expect(matchInbound(s, mail({ from: "stranger@mail.test", subject: "Hello", text: "Is the room open?" }))).toBeNull();
  });

  it("matches a relay address seen earlier on someone's thread", () => {
    const s = takeInboundEmails(company(), [mail({ id: "e-1", from: "a1@convo.zillow.com", relay: true, subject: "Re: 22 Oak Ave" })], NOW);
    expect(matchInbound(s, mail({ id: "e-2", from: "a1@convo.zillow.com", relay: true, subject: "Re: Re:", text: "Thursday works." }))).toEqual({ personId: "p-bob", houseId: "h-oak", how: "earlier" });
  });
});

describe("takeInboundEmails", () => {
  it("logs a reply on the lead's thread, unread, once, and it counts as a reply", () => {
    const s0 = company();
    const enrolled: Enrollment = { id: "en-1", orgId: "sunrise", campaignId: "c-1", personId: "p-jane", startedOn: "2026-11-20", step: 1, nextOn: "2026-11-29", status: "active", sent: 1, createdAt: NOW };
    const s = { ...s0, enrollments: [enrolled] };
    const q = mail({ from: "a1b2@convo.zillow.com", relay: true, fromName: "Jane Doe via Zillow", subject: "Re: 1450 W Elm St", text: "Still available.", attachments: ["lease.pdf"] });
    const after = takeInboundEmails(s, [q], NOW);
    const m = after.messages.find((x) => x.id === inboundMark("e-1"))!;
    expect(m).toMatchObject({ personId: "p-jane", houseId: "h-elm", channel: "email", dir: "in", via: "received", read: false, subject: "Re: 1450 W Elm St", fromEmail: "a1b2@convo.zillow.com" });
    expect(m.body).toBe("Still available.\n\nAttachments (not saved in CoBunk): lease.pdf");
    expect(m.simulated).toBeUndefined();
    expect(after.enrollments[0].status).toBe("replied");
    expect(inboundTaken(after, "e-1")).toBe(true);
    expect(takeInboundEmails(after, [q], NOW)).toBe(after);
    expect(takeInboundEmails(s, [{ ...q, orgId: "other" }], NOW)).toBe(s);
  });

  it("leaves an email it can't match in the Email inbox only: no new person, nothing logged", () => {
    const s0 = company();
    const after = takeInboundEmails(s0, [mail({ id: "e-9", from: "q9@convo.zillow.com", relay: true, fromName: "Zillow Rentals", subject: "New message", text: "Is it still listed?" })], NOW);
    expect(after).toBe(s0);
    expect(inboundTaken(after, "e-9")).toBe(false);
  });

  it("matches the person the team linked the email's conversation to", () => {
    const q = mail({ id: "e-7", from: "q9@convo.zillow.com", relay: true, subject: "New message", personId: "p-bob" });
    expect(matchInbound(company(), q)).toEqual({ personId: "p-bob", houseId: "h-oak", how: "thread" });
    expect(matchInbound(company(), { ...q, personId: "p-gone" })).toBeNull();
  });

  it("links an email conversation to a lead: each email once, as their reply", () => {
    const s0 = company();
    const s = { ...s0, enrollments: [{ id: "en-1", orgId: "sunrise", campaignId: "c-1", personId: "p-bob", startedOn: "2026-11-20", step: 1, status: "active", sent: 1, createdAt: NOW } as Enrollment] };
    expect(linkChoices(s).map((c) => c.label)).toEqual(["1450 W Elm St, Riverside, CA · Jane Doe", "22 Oak Ave · Bob Lee"]);
    const emails = [mail({ id: "e-9", from: "q9@convo.zillow.com", relay: true, subject: "New message", text: "Is it still listed?" }), mail({ id: "e-10", from: "q9@convo.zillow.com", relay: true, text: "Thursday?", receivedAt: "2026-11-28T16:00:00.000Z" })];
    const linked = linkEmails(s, "l-oak", emails, NOW);
    expect(linked.messages.filter((m) => m.personId === "p-bob").map((m) => m.id)).toEqual([inboundMark("e-9"), inboundMark("e-10")]);
    expect(linked.messages.find((m) => m.id === inboundMark("e-9"))).toMatchObject({ houseId: "h-oak", dir: "in", via: "received" });
    expect(linked.enrollments[0].status).toBe("replied");
    expect(linkEmails(linked, "l-oak", emails, NOW).messages).toHaveLength(2);
    // Their next email through the same relay address finds Bob.
    expect(matchInbound(linked, mail({ id: "e-11", from: "q9@convo.zillow.com", relay: true }))?.personId).toBe("p-bob");
    expect(linkEmails(s, "l-none", emails, NOW)).toBe(s);
  });

  it("makes a Sample reply that lands on a lead's thread, labelled Sample", () => {
    const s = seed();
    const q = sampleInbound(s, NOW, "e-sample-1")!;
    expect(q).toMatchObject({ sample: true, relay: true, orgId: s.org.id });
    const after = takeInboundEmails(s, [q], NOW);
    const m = after.messages.find((x) => x.id === inboundMark("e-sample-1"))!;
    expect(m.simulated).toBe(true);
    expect(s.leads.some((l) => l.personId === m.personId)).toBe(true);
    expect(after.people.length).toBe(s.people.length);
  });
});

// Sample alerts, made up for the tests: the real Zillow alert format hasn't been checked.
describe("Zillow alerts", () => {
  const listing = (zpid: string, slug: string, x: Record<string, unknown> = {}) => ({ url: `https://www.zillow.com/homedetails/${slug}/${zpid}_zpid/`, zpid, snippet: "Sample listing", ...x });
  const alert = (id: string, listings: ReturnType<typeof listing>[]) => mail({ id, from: "instant-updates@mail.zillow.com", subject: "Sample: new listings", alert: listings });

  it("files each listing as a New find, never as a reply or on a thread", () => {
    const s = company();
    const q = alert("e-a1", [
      listing("1", "3-Ash-Ln-Riverside-CA-92501", { address: "3 Ash Ln", city: "Riverside", state: "CA", zip: "92501", rent: 1895, bedrooms: 3, sqft: 1240 }),
      listing("2", "9-Birch-Rd-Riverside-CA-92501", { address: "9 Birch Rd", city: "Riverside", state: "CA", zip: "92501" }),
    ]);
    const after = takeInboundEmails(s, [q], NOW);
    expect(after.messages).toEqual(s.messages);
    expect(after.people).toEqual(s.people);
    const finds = after.posts.filter((p) => p.alertId === "e-a1").sort((a, b) => (a.address ?? "").localeCompare(b.address ?? ""));
    expect(finds.map((p) => [p.address, p.url, p.site, p.status, p.rent, p.bedrooms, p.bathrooms])).toEqual([
      ["3 Ash Ln", "https://www.zillow.com/homedetails/3-Ash-Ln-Riverside-CA-92501/1_zpid/", "zillow", "new", 1895, 3, undefined],
      ["9 Birch Rd", "https://www.zillow.com/homedetails/9-Birch-Rd-Riverside-CA-92501/2_zpid/", "zillow", "new", undefined, undefined, undefined],
    ]);
    expect(finds.every((p) => !p.whoFrom)).toBe(true);
    expect(after.activities.find((a) => a.id === alertMark("e-a1"))?.text).toMatch(/^Zillow alert: 2 new listings, from a Zillow saved search\./);
    expect(inboundTaken(after, "e-a1")).toBe(true);
    expect(takeInboundEmails(after, [q], NOW)).toBe(after);
    expect(recentAlerts(after, NOW).map((a) => [a.added, a.posts.length])).toEqual([[2, 2]]);
  });

  it("doesn't file a listing twice, by link or by address, or a house already in Leads", () => {
    const s = takeInboundEmails(company(), [alert("e-a1", [listing("1", "3-Ash-Ln-Riverside-CA-92501", { address: "3 Ash Ln", city: "Riverside" })])], NOW);
    const again = takeInboundEmails(s, [alert("e-a2", [
      listing("1", "3-Ash-Ln-Riverside-CA-92501", { address: "3 Ash Ln", city: "Riverside" }),
      listing("7", "3-Ash-Ln-Riverside-CA-92501", { address: "3 Ash Ln", city: "Riverside" }),
      listing("8", "22-Oak-Ave-Riverside-CA-92501", { address: "22 Oak Ave", city: "Riverside" }),
      listing("9", "5-Cedar-Ct-Riverside-CA-92501", { address: "5 Cedar Ct", city: "Riverside" }),
    ])], NOW);
    expect(again.posts.filter((p) => p.alertId === "e-a2").map((p) => p.address)).toEqual(["5 Cedar Ct"]);
    expect(again.activities.find((a) => a.id === alertMark("e-a2"))?.text).toMatch(/^Zillow alert: 1 new listing \(3 already in CoBunk\)/);
  });

  it("makes a Sample alert from Sample HTML, read by the real reader", () => {
    const s = seed();
    const q = sampleAlert(s, NOW, "e-sample-alert-1")!;
    expect(q.sample).toBe(true);
    expect(q.alert).toHaveLength(3);
    const after = takeInboundEmails(s, [q], NOW);
    const finds = after.posts.filter((p) => p.alertId === "e-sample-alert-1");
    expect(finds).toHaveLength(3);
    expect(finds.every((p) => p.sample && p.rent && p.bedrooms && p.sqft)).toBe(true);
    expect(after.activities.find((a) => a.id === alertMark("e-sample-alert-1"))?.text).toMatch(/\(Sample\)/);
  });
});
