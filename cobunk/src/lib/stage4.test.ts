import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import { aduPlan, campaignStats, dueSends, greetName, growPlan, growStart, homeRooms, postCheck, readPost, render } from "./grow";
import { addCampaign, addPastedPost, announce, enroll, savePost, sendStep, setUnsubscribed, skipStep, updateCampaign } from "./ops-grow";
import { logMessage } from "./ops-run";
import { fromSaved } from "./migrate";

const NOW = "2026-11-27T18:00:00.000Z";
const TODAY = "2026-11-27";

describe("campaigns", () => {
  it("lists the steps due today, and says who can't get them", () => {
    const due = dueSends(seed(), TODAY);
    expect(due.map((d) => d.p.name).sort()).toEqual(["J. Ortiz", "Omar J.", "Sam O.", "Steve W."]);
    expect(due.find((d) => d.p.id === "p-sam")!.blocked).toBe("No text consent");
    const ortiz = due.find((d) => d.p.id === "p-ortiz")!;
    expect(ortiz.blocked).toBe("No email");
    const omar = due.find((d) => d.p.id === "p-omar")!;
    expect(omar.blocked).toBeNull();
    expect(omar.subject).toBe("Following up on Hickory Pl");
    expect(omar.body).toMatch(/Reply "stop"/);
    expect(omar.body).toMatch(/100 Main St/);
  });

  it("records a sent step, moves to the next one and counts it", () => {
    const s = sendStep(seed(), "enr-omar", NOW);
    const e = s.enrollments.find((x) => x.id === "enr-omar")!;
    expect(e).toMatchObject({ step: 2, sent: 2, nextOn: "2026-11-30", status: "active" });
    const m = s.messages.at(-1)!;
    expect(m).toMatchObject({ personId: "p-omar", dir: "out", campaignId: "camp-landlord", via: "copied" });
    expect(campaignStats(s, s.campaigns.find((c) => c.id === "camp-landlord")!).sent).toBe(3);
    // The next step is a call task, not a message.
    const later = { ...s, enrollments: s.enrollments.map((x) => (x.id === "enr-omar" ? { ...x, nextOn: TODAY } : x)) };
    const t = sendStep(later, "enr-omar", NOW);
    expect(t.tasks.some((x) => x.title === "Call Omar back about Hickory Pl." && x.fromWorkflow === "Campaign · Landlord intro (after a call)")).toBe(true);
    expect(t.messages.length).toBe(later.messages.length);
  });

  it("won't record a blocked step, but can skip it", () => {
    const s0 = seed();
    expect(sendStep(s0, "enr-ortiz", NOW)).toBe(s0);
    const s = skipStep(s0, "enr-ortiz", NOW);
    expect(s.enrollments.find((x) => x.id === "enr-ortiz")).toMatchObject({ step: 1, sent: 0, nextOn: "2026-11-28" });
  });

  it("stops a sequence when they reply, and unsubscribes on 'stop'", () => {
    let s = logMessage(seed(), { personId: "p-omar", channel: "email", dir: "in", at: NOW, body: "Sure, call me Monday.", via: "logged" });
    expect(s.enrollments.find((x) => x.id === "enr-omar")!.status).toBe("replied");
    s = logMessage(s, { personId: "p-shah", channel: "email", dir: "in", at: NOW, body: "STOP please", via: "logged" });
    expect(s.people.find((p) => p.id === "p-shah")!.unsubscribed).toBe(true);
    expect(s.enrollments.find((x) => x.id === "enr-shah")!.status).toBe("replied");
    expect(enroll(s, "camp-beds", ["p-shah", "p-alvarez", "p-paul"], NOW).added).toBe(1); // Shah unsubscribed, Paul isn't a caseworker
  });

  it("adds people once and starts them on step one", () => {
    const s0 = seed();
    const r = enroll(s0, "camp-landlord", ["p-omar", "p-mike", "p-rachel"], NOW);
    expect(r.added).toBe(2);
    expect(r.state.enrollments.filter((e) => e.personId === "p-mike")[0]).toMatchObject({ step: 0, nextOn: TODAY, status: "active" });
    const un = setUnsubscribed(r.state, "p-mike", true, NOW);
    expect(un.enrollments.find((e) => e.personId === "p-mike")!.status).toBe("unsubscribed");
  });

  it("keeps steps in day order and fills in placeholders", () => {
    const { state, campaignId } = addCampaign(seed(), { name: "Test", audience: "landlords" }, NOW);
    const c = state.campaigns.find((x) => x.id === campaignId)!;
    const moved = updateCampaign(state, campaignId, { steps: [{ ...c.steps[0], day: 20 }, ...c.steps.slice(1)] });
    expect(moved.campaigns.find((x) => x.id === campaignId)!.steps.map((x) => x.day)).toEqual([2, 5, 8, 20]);
    const paul = state.people.find((p) => p.id === "p-paul")!;
    expect(render(state, "Hi {first name}, about {street} from {my name} at {company}", paul)).toBe("Hi Paul, about Cedar Rd from Alex at Sunrise Co-Living");
    expect(greetName("Ms. Alvarez")).toBe("Ms. Alvarez");
    expect(greetName("P. Shah")).toBe("P. Shah");
  });

  it("logs a one-time email only for people with an email who haven't unsubscribed", () => {
    const s0 = setUnsubscribed(seed(), "p-shah", true, NOW);
    const r = announce(s0, { audience: "caseworkers", subject: "Beds", body: "Two beds open.", personIds: ["p-alvarez", "p-ortiz", "p-shah"] }, NOW);
    expect(r.count).toBe(1);
    expect(r.state.messages.at(-1)).toMatchObject({ personId: "p-alvarez", campaignId: "announcement" });
  });
});

describe("grow plan", () => {
  it("turns a profit goal into beds, houses, quarters and cash", () => {
    const start = { houses: 5, beds: 40, filled: 31, profit: 20770, perBed: 670 };
    const r = growPlan({ goal: 40000, bedsPerHouse: 8, perQuarter: 2, cashPerHouse: 12000 }, start, TODAY);
    expect(r).toMatchObject({ bedsNeeded: 60, newHouses: 3, totalHouses: 8, quarters: 2, when: "Q2 2027", cash: 36000 });
    expect(r.schedule).toEqual([{ quarter: "Q1 2027", houses: 2 }, { quarter: "Q2 2027", houses: 1 }]);
    expect(r.team.filter((t) => t.inPlan).map((t) => t.at)).toEqual([6, 8]);
    expect(growPlan({ goal: 10000, bedsPerHouse: 8, perQuarter: 2, cashPerHouse: 12000 }, start, TODAY).when).toBe("Now");
  });

  it("starts from the real numbers", () => {
    const g = growStart(seed(), TODAY);
    expect(g.houses).toBe(5);
    expect(g.filled).toBeGreaterThan(25);
    expect(g.perBed).toBeGreaterThan(0);
  });
});

describe("Facebook finder", () => {
  it("reads the details out of a post", () => {
    expect(readPost("4 bed 2 bath house, no agents, owner managed. $1,850. Call 555-010-0142")).toMatchObject({ bedrooms: 4, bathrooms: 2, rent: 1850, phone: "555-010-0142", who: "owner" });
    expect(readPost("Duplex available. Call our leasing office.").who).toBe("agent");
    expect(readPost("Renting one room in my house, $650").who).toBe("not_house");
  });

  it("checks the deal and saves the owner to House hunt once", () => {
    const s0 = seed();
    expect(postCheck(s0, { who: "owner", bedrooms: 5, rent: 2100 }).tone).toBe("g");
    expect(postCheck(s0, { who: "owner", bedrooms: 2, rent: 3400 }).tone).toBe("r");
    expect(postCheck(s0, { who: "not_house", rent: 650 }).label).toBe("Not a house");
    const a = addPastedPost(s0, { text: "3 bed house for rent by owner, $1,600. Text 555-010-7777", url: "https://facebook.com/x/1", author: "Ann B.", where: "Marketplace" }, NOW);
    expect(addPastedPost(a.state, { text: "same", url: "https://facebook.com/x/1", author: "Ann B.", where: "Marketplace" }, NOW).duplicate).toBe(true);
    const s = savePost(a.state, a.postId, { address: "12 Ash St" }, NOW);
    const post = s.posts.find((p) => p.id === a.postId)!;
    expect(post.status).toBe("saved");
    const lead = s.leads.find((l) => l.id === post.leadId)!;
    expect(s.houses.find((h) => h.id === lead.houseId)).toMatchObject({ address: "12 Ash St", bedrooms: 3, askingRent: 1600, source: "facebook" });
    expect(savePost(s, a.postId, { address: "12 Ash St" }, NOW)).toBe(s);
  });
});

describe("homeowner & ADU", () => {
  it("works out room income and an ADU payback", () => {
    expect(homeRooms(3, 850)).toEqual({ income: 2550, costs: 540, net: 2010, year: 24120 });
    const a = aduPlan(2, 900, 65000);
    expect(a.net).toBe(1560);
    expect(a.paybackMonths).toBe(42);
    expect(Math.round(a.loan)).toBe(640);
  });
});

describe("saved data", () => {
  it("upgrades stage 3 data with the new records and settings", () => {
    const fresh = seed();
    const v3: Record<string, unknown> = { ...fresh, version: 3, settings: { ...fresh.settings, outreach: undefined, grow: undefined, finder: undefined } };
    for (const k of ["campaigns", "enrollments", "posts"]) delete v3[k];
    const up = fromSaved(JSON.parse(JSON.stringify(v3)))!;
    expect(up.version).toBe(4);
    expect(up.campaigns.length).toBe(fresh.campaigns.length);
    expect(up.settings.outreach.dailyLimit).toBe(40);
    expect(up.settings.finder.length).toBeGreaterThan(0);
  });
});
