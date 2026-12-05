import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import type { AppState, Campaign, Enrollment, Person } from "./types";
import { autoStateOf, campaignSendId, campaignWindow, queueCampaigns, sourceOf } from "./campaign-send";
import { dueSends } from "./grow";
import { inProcess } from "./workflows";
import { staleReason } from "./auto-docs";
import { queueHold } from "./automation-rules";
import { logMessage } from "./ops-run";

const NOW = "2026-12-01T19:00:00.000Z"; // a Tuesday, 2 PM Eastern, 9 AM Hawaii
const TODAY = "2026-12-01";

/** A running campaign that sends by itself, with one contact due for step 1 (an email). */
function setup(pick: (s: AppState, p: Person) => boolean, over: Partial<Campaign> = {}) {
  const base = seed();
  const s0: AppState = { ...base, toSend: [], settings: { ...base.settings, outreach: { ...base.settings.outreach, mailingAddress: "1 Main St, Riverside, CA 92501", windowFrom: "00:00", windowTo: "23:59", weekdaysOnly: false, dailyLimit: 40 } } };
  const p = s0.people.find((x) => !!x.email && !x.unsubscribed && !x.textOptOut && !x.autoMode && pick(s0, x))!;
  expect(p).toBeTruthy();
  const c: Campaign = { id: "c1", orgId: s0.org.id, name: "Check-in", audience: "members", status: "running", autoSend: true, steps: [{ id: "st1", day: 0, kind: "email", subject: "Hi {first name}", body: "Hi {first name}, checking in." }, { id: "st2", day: 3, kind: "email", subject: "Still there?", body: "Following up." }], createdAt: "2026-11-30T00:00:00.000Z", ...over };
  const e: Enrollment = { id: "e1", orgId: s0.org.id, campaignId: "c1", personId: p.id, startedOn: TODAY, step: 0, nextOn: TODAY, status: "active", sent: 0, createdAt: "2026-12-01T12:00:00.000Z" };
  const s: AppState = { ...s0, campaigns: [c], enrollments: [e], messages: s0.messages.filter((m) => m.personId !== p.id || m.at < e.createdAt) };
  return { s, p };
}
const working = (s: AppState, p: Person) => inProcess(s, p, NOW);

describe("campaigns that send by themselves", () => {
  it("a due email to a contact already working with you is queued, and they move to the next step", () => {
    const { s, p } = setup(working);
    const out = queueCampaigns(s, NOW);
    const t = out.toSend.find((x) => x.id === campaignSendId("e1", 0))!;
    expect(t).toMatchObject({ personId: p.id, channel: "email", status: "queued", auto: true, campaignId: "c1", enrollmentId: "e1" });
    expect(t.body).toContain("Don't want these emails?");
    expect(t.body).not.toContain("{first name}");
    expect(out.enrollments[0]).toMatchObject({ step: 1, sent: 1, status: "active", nextOn: "2026-12-04" });
    expect(sourceOf(out, t)?.name).toBe("Campaign “Check-in”");
    // Running again changes nothing: it's not due until the 4th.
    expect(queueCampaigns(out, NOW)).toBe(out);
  });

  it("does nothing for a campaign you send by hand", () => {
    const { s } = setup(working, { autoSend: false });
    expect(queueCampaigns(s, NOW)).toBe(s);
  });

  it("a new owner or cold lead gets a draft a person sends", () => {
    const { s, p } = setup((st, x) => !inProcess(st, x, NOW));
    const out = queueCampaigns(s, NOW);
    expect(out.toSend[0]).toMatchObject({ status: "waiting", note: `${p.name.split(" ")[0]} is new to you, so a person sends this one.` });
    expect(out.toSend[0].auto).toBeUndefined();
  });

  it("waits outside the sending hours, on weekends, without a mailing address, and at the daily limit", () => {
    const { s, p } = setup(working);
    const hours: AppState = { ...s, settings: { ...s.settings, outreach: { ...s.settings.outreach, windowFrom: "08:00", windowTo: "09:00" } } };
    expect(campaignWindow(hours, p, "email", NOW)).toMatch(/Sends between 8 AM and 9 AM their time/);
    expect(queueCampaigns(hours, NOW)).toBe(hours);
    const weekend: AppState = { ...s, settings: { ...s.settings, outreach: { ...s.settings.outreach, weekdaysOnly: true } } };
    expect(queueCampaigns(weekend, "2026-12-05T19:00:00.000Z")).toBe(weekend);
    const noAddress: AppState = { ...s, settings: { ...s.settings, outreach: { ...s.settings.outreach, mailingAddress: "" } } };
    expect(autoStateOf(noAddress, dueSends(noAddress, TODAY)[0], NOW, 40).kind).toBe("waits");
    expect(autoStateOf(s, dueSends(s, TODAY)[0], NOW, 0)).toMatchObject({ kind: "waits", why: "Today's limit is reached. It goes tomorrow." });
  });

  it("waits 2 days after your own call, and not at all while every automation is paused", () => {
    const { s, p } = setup(working);
    const called = logMessage(s, { personId: p.id, channel: "call", dir: "out", at: "2026-12-01T15:00:00.000Z", body: "", via: "logged" });
    expect(autoStateOf(called, dueSends(called, TODAY)[0], NOW, 40).kind).toBe("waits");
    const paused: AppState = { ...s, settings: { ...s.settings, automations: { ...s.settings.automations!, paused: true } } };
    expect(queueCampaigns(paused, NOW)).toBe(paused);
  });

  it("a queued step waits while the campaign is paused, and is skipped once they reply", () => {
    const { s, p } = setup(working);
    const out = queueCampaigns(s, NOW);
    const t = out.toSend[0];
    expect(queueHold({ ...out, campaigns: out.campaigns.map((c) => ({ ...c, status: "paused" as const })) }, t)).toMatch(/is paused/);
    expect(staleReason(out, t)).toBeNull();
    const replied = logMessage(out, { personId: p.id, channel: "email", dir: "in", at: "2026-12-01T19:30:00.000Z", body: "Thanks!", via: "received" });
    expect(staleReason(replied, t)).toBe("They replied or opted out, so the campaign stopped for them.");
  });
});
