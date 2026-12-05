import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import { inquiryMark, inquiryTaken, takeInquiries } from "./web-inquiry";
import { bedsThatFit, partnerRecord, programsIn, wantsByFrom } from "./referral-fit";
import { BUILT_INS, eventsFor, fromTemplate, tickWorkflows } from "./workflows";
import { publishWorkflow } from "./ops-automations";
import { weeklyPartners } from "./alerts";
import { newInquiry, readInput, readReferral } from "../../functions/src/webform";
import type { AppState, House, Placement } from "./types";

const NOW = "2026-11-30T15:00:00.000Z";
const REF = {
  org: "Charlotte Rescue Mission", orgType: "Shelter", title: "Case manager", first: "Ana", last: "r", clientPhone: "",
  staying: ["Shelter", "Homeless"], room: "Shared room", when: "As soon as possible", area: "Charlotte",
  funding: ["SSI", "VA benefits"], income: 1200, notes: "Prefers mornings.",
};
const q = (id: string, referral: unknown = REF, x: Record<string, unknown> = {}) =>
  newInquiry(readInput({ orgId: "sunrise", kind: "caseworker", name: "Dana Ortiz", email: "dana@rescue.test", phone: "(704) 555-0101", elapsed: 9000, message: "Referral from …", referral, ...x }), { id, now: NOW });

/** One house in Charlotte: a shared room with an open bed and a private room with an open bed. */
function withHouse(s: AppState): AppState {
  const base = s.houses[0];
  const h: House = {
    ...base, id: "h-clt", city: "Charlotte", status: "open", address: "12 Elm St",
    rooms: [
      { id: "r1", name: "Room 1", beds: [{ id: "b1", label: "A", price: 200, status: "open" }, { id: "b2", label: "B", price: 200, status: "filled" }] },
      { id: "r2", name: "Room 2", beds: [{ id: "b3", label: "A", price: 260, status: "open" }] },
    ],
  };
  return { ...s, houses: [h] };
}

describe("a caseworker's referral from the website", () => {
  it("keeps only clean, known fields", () => {
    const r = readReferral({ ...REF, last: "rodriguez", income: -5, when: "Tomorrow", staying: ["Shelter", 4, "x".repeat(200)], clientPhone: "123" })!;
    expect(r).toMatchObject({ first: "Ana", last: "R", income: 0, when: "", clientPhone: "" });
    expect(r.staying).toEqual(["Shelter", "x".repeat(60)]);
    expect(readReferral({ first: "" })).toBeUndefined();
    expect(q("x1").referral?.first).toBe("Ana");
    expect(newInquiry(readInput({ orgId: "sunrise", kind: "room", name: "Kim", email: "k@x.test", referral: REF }), { id: "x2", now: NOW }).referral).toBeUndefined();
  });

  it("puts the client on the waitlist from the caseworker, at their organization, with the beds that fit and tasks", () => {
    const s = withHouse(seed());
    const after = takeInquiries(s, [q("r1")], NOW);
    const cw = after.people.find((p) => p.id === "p-web-r1")!;
    expect(cw).toMatchObject({ name: "Dana Ortiz", roles: ["caseworker"], company: "Charlotte Rescue Mission" });
    const agency = after.agencies.find((a) => a.id === cw.agencyId)!;
    expect(agency).toMatchObject({ name: "Charlotte Rescue Mission", kind: "nonprofit", call: "partner", contactRole: "Case manager" });
    const pl = after.placements.find((p) => p.id === "pl-wref-r1")!;
    expect(pl).toMatchObject({ source: "referral", caseworkerId: cw.id, agencyId: agency.id, status: "active" });
    expect(pl.fields).toMatchObject({ room: "Shared room", area: "Charlotte", when: "As soon as possible", staying: "Shelter, Homeless", funding: "SSI, VA benefits", income: "1200", wantsBy: "2026-11-30" });
    expect(after.people.find((p) => p.id === pl.personId)!.name).toBe("Ana R.");
    const log = after.activities.find((a) => a.id === inquiryMark("r1"))!;
    expect(log.text).toMatch(/^Ana R\. applied, referred by Dana Ortiz \(Charlotte Rescue Mission\)\. Through your website's referral form\. Wants: Shared room, as soon as possible, in Charlotte\./);
    expect(log.text).toMatch(/Beds that fit: 12 Elm St, Room 1 \(2 beds\), open now\./);
    expect(log.text).not.toMatch(/Room 2/);
    expect(after.tasks.find((t) => t.id === "t-wref-r1")).toMatchObject({ title: "Call Dana Ortiz about Ana R.: 1 bed fits", owner: "VA", due: "2026-11-30", placementId: pl.id });
    expect(after.tasks.find((t) => t.id === "t-wref-r1-pay")!.title).toMatch(/^Program paperwork for Ana R\. \(VA benefits\): ask Dana/);
    expect(inquiryTaken(after, "r1")).toBe(true);
    expect(takeInquiries(after, [q("r1")], NOW)).toBe(after);
    // The referral starts the "A caseworker refers someone" automations.
    expect(eventsFor(after, { kind: "referral_in" }, NOW).map((e) => e.key)).toContain("ref:pl-wref-r1");
  });

  it("reuses the partner and the caseworker, and says so when no bed fits", () => {
    const s = withHouse(seed());
    const one = takeInquiries(s, [q("r1")], NOW);
    const two = takeInquiries(one, [q("r2", { ...REF, first: "Sam", last: "T", room: "Private room", area: "Rock Hill", funding: ["Wages from a job"] }, { name: "Dana Ortiz" })], NOW);
    expect(two.agencies.length).toBe(one.agencies.length);
    expect(two.people.filter((p) => p.roles.includes("caseworker") && p.email === "dana@rescue.test")).toHaveLength(1);
    expect(two.tasks.find((t) => t.id === "t-wref-r2")!.title).toBe("Call Dana Ortiz today about Sam T.: no bed fits yet, so tell them the honest wait");
    expect(two.tasks.find((t) => t.id === "t-wref-r2-pay")).toBeUndefined();
    expect(two.activities.find((a) => a.id === inquiryMark("r2"))!.text).toMatch(/No open bed fits yet\./);
  });

  it("matches beds by room type, area and date, and reads program money and a partner's record", () => {
    const s = withHouse(seed());
    expect(bedsThatFit(s, { room: "Private room" }).map((b) => b.bedId)).toEqual(["b3"]);
    expect(bedsThatFit(s, { room: "Either", area: "Either" }).map((b) => b.bedId)).toEqual(["b1", "b3"]);
    expect(bedsThatFit(s, { area: "Rock Hill" })).toEqual([]);
    expect(wantsByFrom("Within 7 days", NOW)).toBe("2026-12-07");
    expect(wantsByFrom("Flexible", NOW)).toBe("");
    expect(programsIn(["SSI", "HUD-VASH", "Agency payments", "Wages from a job", "Community funding programs"])).toEqual(["HUD-VASH", "Agency payments", "Community funding programs"]);
    const pl = (x: Partial<Placement>) => ({ status: "active", createdAt: "2026-11-01T00:00:00.000Z", ...x }) as Placement;
    expect(partnerRecord([pl({}), pl({ status: "moved_in", movedInAt: "2026-11-11T00:00:00.000Z" }), pl({ status: "moved_in", movedInAt: "2026-11-21T00:00:00.000Z" })])).toEqual({ sent: 3, movedIn: 2, waiting: 1, days: 15 });
    expect(partnerRecord([]).days).toBeNull();
  });
});

describe("the newer referral form: a move-in date, one income source and the weekly list", () => {
  /** What the website's referral form posts now: no "when" or area, a date, one income source. */
  const GP = {
    org: "Gaston County DSS", orgType: "", title: "", first: "Marcus", last: "", clientPhone: "(704) 555-0199", staying: [],
    room: "No preference", when: "", area: "", funding: ["VA Benefits"], income: 0, notes: "Ready to move this month.",
    moveInDate: "2026-12-10", weeklyList: true,
  };
  const gp = (id: string, referral: Record<string, unknown> = GP, x: Record<string, unknown> = {}) =>
    newInquiry(readInput({
      orgId: "sunrise", kind: "caseworker", name: "Pat Green", email: "pat@dss.test", phone: "(704) 555-0102", moveIn: "", city: "",
      message: String(referral.notes ?? ""), referral, textOk: false, website: "", elapsed: 9000, ...x,
    }), { id, now: NOW });

  it("makes the caseworker, their partner organization and a waitlist placement wanted by the move-in date, with both tasks", () => {
    const s = withHouse(seed());
    const after = takeInquiries(s, [gp("g1")], NOW);
    const cw = after.people.find((p) => p.id === "p-web-g1")!;
    expect(cw).toMatchObject({ name: "Pat Green", roles: ["caseworker"], company: "Gaston County DSS", email: "pat@dss.test" });
    const agency = after.agencies.find((a) => a.id === cw.agencyId)!;
    expect(agency).toMatchObject({ name: "Gaston County DSS", call: "partner", contactRole: "Caseworker" });
    const pl = after.placements.find((p) => p.id === "pl-wref-g1")!;
    expect(pl).toMatchObject({ source: "referral", caseworkerId: cw.id, agencyId: agency.id, status: "active" });
    expect(pl.fields).toMatchObject({ room: "No preference", funding: "VA Benefits", moveInDate: "2026-12-10", moveIn: "2026-12-10", wantsBy: "2026-12-10" });
    expect(pl.fields.when).toBeUndefined();
    expect(after.people.find((p) => p.id === pl.personId)).toMatchObject({ name: "Marcus", phone: "(704) 555-0199" });

    const log = after.activities.find((a) => a.id === inquiryMark("g1"))!;
    expect(log.text).toMatch(/^Marcus applied, referred by Pat Green \(Gaston County DSS\)\. Through your website's referral form\. Wants: Any room\. Move-in date: Dec 10\. Rent from: VA Benefits\./);
    // "No preference" fits any room: the shared room and the private one.
    expect(log.text).toMatch(/Beds that fit: 12 Elm St, Room 1 \(2 beds\), open now; 12 Elm St, Room 2, open now\./);
    expect(log.text).toMatch(/Wants the weekly bed availability email\. Notes: “Ready to move this month\.”$/);

    expect(after.tasks.find((t) => t.id === "t-wref-g1")).toMatchObject({ title: "Call Pat Green about Marcus: 2 beds fit", owner: "VA", due: "2026-11-30", placementId: pl.id });
    expect(after.tasks.find((t) => t.id === "t-wref-g1-pay")!.title).toMatch(/^Program paperwork for Marcus \(VA Benefits\): ask Pat what the program needs/);
    expect(inquiryTaken(after, "g1")).toBe(true);
    expect(takeInquiries(after, [gp("g1")], NOW)).toBe(after);
  });

  it("a ticked weekly list puts the caseworker on it, keeping their other bed alert choices", () => {
    const s = withHouse(seed());
    const after = takeInquiries(s, [gp("g2")], NOW);
    expect(after.people.find((p) => p.id === "p-web-g2")!.partnerAlerts).toEqual({ weekly: true });
    expect(weeklyPartners(after).map((p) => p.id)).toContain("p-web-g2");

    // Someone already saved who turned texts on keeps that, and joins the list.
    const known = s.people.find((p) => p.id === "p-alvarez")!;
    const had: AppState = { ...s, people: s.people.map((p) => (p.id === known.id ? { ...p, partnerAlerts: { text: true } } : p)) };
    const two = takeInquiries(had, [gp("g3", { ...GP, first: "Lee" }, { email: known.email, name: known.name })], NOW);
    expect(two.people.find((p) => p.id === known.id)!.partnerAlerts).toEqual({ text: true, weekly: true });
  });

  it("an unticked weekly list changes nothing about alerts and says nothing about it", () => {
    const s = withHouse(seed());
    const after = takeInquiries(s, [gp("g4", { ...GP, weeklyList: false })], NOW);
    expect(after.people.find((p) => p.id === "p-web-g4")!.partnerAlerts).toBeUndefined();
    expect(after.activities.find((a) => a.id === inquiryMark("g4"))!.text).not.toMatch(/weekly/);
  });

  it("a move-in date wins over the older 'when' choice, and a bad date falls back to it", () => {
    const s = withHouse(seed());
    const dated = takeInquiries(s, [q("g5", { ...REF, moveInDate: "2026-12-20" })], NOW);
    expect(dated.placements.find((p) => p.id === "pl-wref-g5")!.fields).toMatchObject({ wantsBy: "2026-12-20", when: "As soon as possible" });
    const bad = takeInquiries(s, [q("g6", { ...REF, moveInDate: "2026-12-40" })], NOW);
    expect(bad.placements.find((p) => p.id === "pl-wref-g6")!.fields.wantsBy).toBe("2026-11-30");
    expect(bad.placements.find((p) => p.id === "pl-wref-g6")!.fields.moveInDate).toBeUndefined();
  });
});

describe("the caseworker's thank-you and partner portal emails", () => {
  const live = (key: string, s: AppState) => {
    const w = fromTemplate(BUILT_INS.find((t) => t.key === key)!, `wf-${key}`, s.org.id, "2026-11-29T00:00:00.000Z");
    const r = publishWorkflow({ ...s, workflows: [w] }, `wf-${key}`, "Alex", "2026-11-29T00:00:00.000Z");
    expect(r.problems).toEqual([]);
    return r.state;
  };
  const run = (s: AppState, from: string, days: number) => {
    let state = s;
    for (let h = 0; h <= days * 24; h += 3) state = tickWorkflows(state, new Date(Date.parse(from) + h * 3_600_000).toISOString(), () => null);
    return state;
  };
  const start = () => live("referral-portal", takeInquiries({ ...withHouse(seed()), workflows: [], workflowRuns: [], toSend: [] }, [q("r1")], NOW));

  it("thanks them right away with the portal, reminds them once, then asks the team to call", () => {
    const s = run(start(), NOW, 9);
    const mail = s.toSend.filter((t) => t.personId === "p-web-r1");
    expect(mail.map((t) => t.subject)).toEqual(["Follow Ana R.'s referral in your partner portal", "We got your referral for Ana R."]);
    expect(mail.every((t) => t.auto && t.channel === "email")).toBe(true);
    expect(mail[1].body).toMatch(/^Hi Dana,/);
    expect(mail[1].body).toContain("https://app.cobunk.com/signin");
    expect(s.tasks.some((t) => t.title === "Call Dana Ortiz and help them sign in to the partner portal")).toBe(true);
  });

  it("thanks the caseworker for a move-in only once the person said yes to updates", () => {
    const base = live("referral-moved-in", takeInquiries({ ...withHouse(seed()), workflows: [], workflowRuns: [], toSend: [] }, [q("r1")], NOW));
    const moved = (release: boolean): AppState => ({
      ...base,
      placements: base.placements.map((p) => (p.id === "pl-wref-r1" ? { ...p, status: "moved_in", movedInAt: "2026-12-01T15:00:00.000Z", ...(release ? { release: { at: NOW, how: "application" as const } } : {}) } : p)),
    });
    const mail = (s: AppState) => s.toSend.filter((t) => t.personId === "p-web-r1").map((t) => t.subject);
    expect(mail(run(moved(false), "2026-12-01T15:00:00.000Z", 1))).toEqual([]);
    expect(mail(run(moved(true), "2026-12-01T15:00:00.000Z", 1))).toEqual(["Ana R. has moved in"]);
  });

  it("stops the reminders once they're in the portal", () => {
    const first = run(start(), NOW, 0.5);
    const joined = { ...first, people: first.people.map((p) => (p.id === "p-web-r1" ? { ...p, portalSince: "2026-11-30T18:00:00.000Z" } : p)) };
    const s = run(joined, "2026-11-30T21:00:00.000Z", 9);
    expect(s.toSend.filter((t) => t.personId === "p-web-r1").map((t) => t.subject)).toEqual(["We got your referral for Ana R."]);
    expect(s.tasks.some((t) => /help them sign in/.test(t.title))).toBe(false);
  });
});
