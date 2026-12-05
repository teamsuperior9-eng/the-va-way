// Alerts (alerts.ts): what becomes an alert, once, for whom, and the partner bed alerts.
import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import type { AppState, House, Person, Repair } from "./types";
import {
  ALERT_DEFS, EMERGENCY, alertText, alertsFor, bedAlertPartners, inQuiet, partnerAlertsFor, partnerAlertsOf, resetAlertRule, ruleOf,
  mondayOf, partnerAlertText, partnerChoiceProblem, setAlertRule, setPartnerAlerts, tickAlerts, weeklyPartners,
} from "./alerts";

const NOW = "2026-11-29T15:00:00.000Z";
const SINCE = "2026-11-29T12:00:00.000Z";
const at = (h: number) => `2026-11-29T${String(h).padStart(2, "0")}:00:00.000Z`;

/** The sample company with alerts switched on at noon, and nothing alerted yet. */
const base = (): AppState => {
  const s = seed();
  return { ...s, alerts: [], settings: { ...s.settings, alertsSince: SINCE } };
};
const repair = (s: AppState, r: Partial<Repair>): AppState => ({
  ...s,
  repairs: [...s.repairs, { id: `rp-${s.repairs.length + 1}`, orgId: s.org.id, houseId: s.houses[0].id, title: "Sink drips", from: "member", whose: "ours", status: "new", createdAt: at(13), ...r } as Repair],
});

describe("what becomes an alert", () => {
  it("only notes the time the first time, so old history never floods anyone", () => {
    const s = seed();
    const t = tickAlerts({ ...s, settings: { ...s.settings, alertsSince: undefined } }, NOW);
    expect(t.settings.alertsSince).toBe(NOW);
    expect(t.alerts).toEqual(s.alerts);
  });

  it("a member's report goes to the house manager and the owner, once", () => {
    const s = tickAlerts(repair(base(), { title: "Sink drips", where: "Kitchen" }), NOW);
    const a = s.alerts.filter((x) => x.kind === "member_problem");
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ roles: ["House manager", "Owner"], url: "/upkeep", email: true });
    expect(a[0].title).toMatch(/reported a problem/);
    expect(tickAlerts(s, NOW)).toBe(s);
  });

  it("an emergency is one urgent alert, by text too, not also a plain one", () => {
    const s = tickAlerts(repair(base(), { title: "Water pouring from the ceiling" }), NOW);
    expect(s.alerts.filter((x) => x.kind === "member_problem")).toHaveLength(0);
    const e = s.alerts.find((x) => x.kind === "emergency");
    expect(e).toMatchObject({ urgent: true, text: true, email: true });
    expect(alertsFor(s, "Owner")[0].kind).toBe("emergency");
    expect(EMERGENCY.test("smells of gas in the hall")).toBe(true);
    expect(EMERGENCY.test("the fireplace screen is loose")).toBe(false);
  });

  it("leaves out what happened before alerts were on", () => {
    const s = tickAlerts(repair(base(), { createdAt: at(9) }), NOW);
    expect(s.alerts.some((x) => x.kind === "member_problem")).toBe(false);
  });

  it("a new application, and a partner's referral, are told apart", () => {
    let s = base();
    const p = s.placements[0];
    const cw = s.people.find((x) => x.roles.includes("caseworker"))!;
    s = { ...s, placements: [...s.placements, { ...p, id: "pl-new", caseworkerId: undefined, createdAt: at(13) }, { ...p, id: "pl-ref", caseworkerId: cw.id, createdAt: at(14) }] };
    s = tickAlerts(s, NOW);
    expect(s.alerts.find((x) => x.id.includes("pl-new"))?.kind).toBe("new_application");
    expect(s.alerts.find((x) => x.id.includes("pl-ref"))?.kind).toBe("partner_referral");
    expect(s.alerts.find((x) => x.id.includes("pl-new"))?.url).toBe(`/members/${s.placements.find((x) => x.id === "pl-new")!.personId}`);
  });

  it("follows Settings › Alerts: who, and how", () => {
    let s = setAlertRule(base(), "member_problem", { roles: ["VA"], email: false, text: true });
    expect(ruleOf(s, "member_problem")).toEqual({ app: true, email: false, text: true, roles: ["VA"] });
    s = tickAlerts(repair(s, {}), NOW);
    expect(alertsFor(s, "VA").some((x) => x.kind === "member_problem")).toBe(true);
    expect(alertsFor(s, "House manager").some((x) => x.kind === "member_problem")).toBe(false);
    expect(s.alerts.find((x) => x.kind === "member_problem")).toMatchObject({ text: true });
    expect(s.alerts.find((x) => x.kind === "member_problem")?.email).toBeUndefined();
    expect(ruleOf(resetAlertRule(s, "member_problem"), "member_problem").roles).toEqual(["House manager", "Owner"]);
    // Everything off: no alert at all.
    const off = setAlertRule(base(), "member_problem", { app: false, email: false, text: false });
    expect(tickAlerts(repair(off, {}), NOW).alerts.some((x) => x.kind === "member_problem")).toBe(false);
  });

  it("every alert has a label and someone to tell", () => {
    for (const d of ALERT_DEFS) { expect(d.label).toBeTruthy(); expect(d.roles.length).toBeGreaterThan(0); }
  });
});

describe("partner bed alerts", () => {
  /** Alerts were on before the turnover finished, so the opening is news (a morning turnover is before noon). */
  const partnerBase = (): AppState => {
    const s = base();
    return { ...s, settings: { ...s.settings, alertsSince: "2026-11-28T12:00:00.000Z" } };
  };

  /** A bed opens today at the first open house (a turnover finished). */
  const bedOpens = (s: AppState): AppState => {
    const h = s.houses.find((x) => x.status === "open" || x.status === "full")!;
    const rooms = h.rooms.map((r, i) => (i === 0 ? { ...r, beds: r.beds.map((b, j) => (j === 0 ? { ...b, status: "open" as typeof b.status, matchedId: undefined } : b)) } : r));
    const bed = rooms[0].beds[0];
    return {
      ...s,
      houses: s.houses.map((x) => (x.id === h.id ? { ...x, rooms } : x)),
      turnovers: [...s.turnovers, { ...(s.turnovers[0] ?? {}), id: "to-new", orgId: s.org.id, houseId: h.id, bedId: bed.id, doneOn: "2026-11-29" } as AppState["turnovers"][number]],
    };
  };

  it("go to every partner who wants them, and say where and how much, never who", () => {
    const s0 = partnerBase();
    const partners = bedAlertPartners(s0);
    expect(partners.length).toBeGreaterThan(0);
    const s = tickAlerts(bedOpens(s0), "2026-11-29T23:00:00.000Z");
    const a = s.alerts.find((x) => x.kind === "partner_beds");
    expect(a).toBeTruthy();
    expect(a!.personIds).toEqual(partners.map((p) => p.id));
    expect(a!.title).toMatch(/beds? open in /);
    expect(a!.email).toBe(true);
    expect(a!.url).toBe("/partner/beds");
    for (const m of s.people.filter((p) => p.roles.includes("member"))) expect(`${a!.title} ${a!.body}`).not.toContain(m.name);
    // Not among the team's alerts.
    expect(alertsFor(s, "all").some((x) => x.kind === "partner_beds")).toBe(false);
    expect(partnerAlertsFor(s, partners[0].id, "2026-11-29T23:00:00.000Z")[0]?.title).toBe(a!.title);
  });

  it("says nothing about a bed that opened before alerts were switched on", () => {
    // Alerts went on at 8 PM UTC, after the turnover (9 AM local, in any US time zone the tests run in).
    const on = base();
    const s = tickAlerts(bedOpens({ ...on, settings: { ...on.settings, alertsSince: "2026-11-29T20:00:00.000Z" } }), "2026-11-29T23:00:00.000Z");
    expect(s.alerts.some((x) => x.kind === "partner_beds")).toBe(false);
  });

  it("each partner chooses email, text and the portal", () => {
    const s0 = partnerBase();
    const p = bedAlertPartners(s0)[0];
    expect(partnerAlertsOf(p)).toEqual({ email: true, text: false, app: true, weekly: false });
    let s = setPartnerAlerts(s0, p.id, { email: false, text: false, app: false });
    expect(bedAlertPartners(s).some((x) => x.id === p.id)).toBe(false);
    s = setPartnerAlerts(s, p.id, { text: true });
    const t = tickAlerts(bedOpens(s), "2026-11-29T23:00:00.000Z");
    const a = t.alerts.find((x) => x.kind === "partner_beds")!;
    expect(a.personIds).toContain(p.id);
    expect(a.text).toBe(true);
    expect(partnerAlertsFor(t, p.id, "2026-11-29T23:00:00.000Z")).toEqual([]);
    const unsub: Person = { ...p, unsubscribed: true };
    expect(bedAlertPartners({ ...s0, people: [unsub] })).toEqual([]);
  });
});

describe("the weekly list of open beds", () => {
  // 2026-11-30 is a Monday. Alerts were switched on the day before.
  const MON = "2026-11-30";
  const weeklyOf = (s: AppState) => s.alerts.filter((a) => a.kind === "partner_beds" && a.id.includes("weekly"));

  /** Ms. Alvarez asked for the list; P. Shah asked too but turned email off; J. Ortiz asked but has no email address. */
  const asked = (): AppState => {
    let s = base();
    s = setPartnerAlerts(s, "p-alvarez", { weekly: true });
    s = setPartnerAlerts(s, "p-shah", { weekly: true, email: false });
    s = setPartnerAlerts(s, "p-ortiz", { weekly: true });
    return s;
  };

  /** Two open beds in Rock Hill ($210 and $195 a month) and one in Charlotte that's ready after a turnover. */
  const withBeds = (s: AppState): AppState => {
    const h0 = s.houses[0];
    const house = (id: string, city: string, address: string, beds: House["rooms"][number]["beds"]): House => ({
      ...h0, id, city, address, status: "open", rooms: [{ id: `${id}-r1`, name: "Room 1", beds }],
    });
    return {
      ...s,
      houses: [
        house("h-rh", "Rock Hill", "4 Oak St, Rock Hill, SC", [
          { id: "rh-a", label: "A", price: 210, status: "open" },
          { id: "rh-b", label: "B", price: 195, status: "open" },
          { id: "rh-c", label: "C", price: 180, status: "filled" },
        ]),
        house("h-clt", "Charlotte", "9 Elm St, Charlotte, NC", [{ id: "clt-a", label: "A", price: 250, status: "turnover", readyOn: "2026-12-12" }]),
      ],
    };
  };

  it("goes Monday from 13:00 UTC, by email only, to partners who asked for it and have email on", () => {
    const s0 = withBeds(asked());
    expect(weeklyPartners(s0).map((p) => p.id)).toEqual(["p-alvarez"]);
    expect(weeklyOf(tickAlerts(s0, `${MON}T12:59:00.000Z`))).toEqual([]);
    const s = tickAlerts(s0, `${MON}T14:00:00.000Z`);
    const w = weeklyOf(s);
    expect(w).toHaveLength(1);
    expect(w[0]).toMatchObject({ kind: "partner_beds", at: `${MON}T13:00:00.000Z`, personIds: ["p-alvarez"], email: true, url: "/partner/beds", title: "Open beds this week: 3" });
    expect(w[0].id).toContain(`weekly:${MON}`);
    expect(w[0].text).toBeUndefined();
    expect(w[0].body).toBe([
      "Rock Hill · 2 beds from $195 a month",
      "Charlotte · 1 bed from $250 a month (opens soon)",
      "Furnished, utilities and Wi-Fi included.",
    ].join("\n"));
    for (const m of s.people.filter((p) => p.roles.includes("member"))) expect(`${w[0].title} ${w[0].body}`).not.toContain(m.name);
    expect(alertsFor(s, "all").some((x) => x.id === w[0].id)).toBe(false);
    expect(partnerAlertText(w[0], "https://app.cobunk.com", "Sunrise").subject).toBe("Open beds this week: 3 · Sunrise");
  });

  it("goes once a week: not again that week, then again the next Monday", () => {
    let s = tickAlerts(withBeds(asked()), `${MON}T14:00:00.000Z`);
    s = tickAlerts(s, `${MON}T20:00:00.000Z`);
    s = tickAlerts(s, "2026-12-02T15:00:00.000Z");
    expect(weeklyOf(s)).toHaveLength(1);
    s = tickAlerts(s, "2026-12-07T13:05:00.000Z");
    expect(weeklyOf(s).map((a) => a.at).sort()).toEqual([`${MON}T13:00:00.000Z`, "2026-12-07T13:00:00.000Z"]);
  });

  it("never sends for a week from before alerts were on, or a Monday older than the look-back", () => {
    const late = asked();
    const on = { ...late, settings: { ...late.settings, alertsSince: `${MON}T14:00:00.000Z` } };
    expect(weeklyOf(tickAlerts(on, "2026-12-01T09:00:00.000Z"))).toEqual([]);
    const long = { ...late, settings: { ...late.settings, alertsSince: "2026-11-01T00:00:00.000Z" } };
    expect(weeklyOf(tickAlerts(long, "2026-12-04T09:00:00.000Z"))).toEqual([]);
    expect(mondayOf("2026-12-06T23:00:00.000Z")).toBe(MON);
    expect(mondayOf("2026-12-07T00:00:00.000Z")).toBe("2026-12-07");
  });

  it("still goes when nothing is open, so partners know", () => {
    const s0 = asked();
    const full = s0.houses.map((h) => ({ ...h, rooms: h.rooms.map((r) => ({ ...r, beds: r.beds.map((b) => ({ ...b, status: "filled" as const })) })) }));
    const s = tickAlerts({ ...s0, houses: full }, `${MON}T14:00:00.000Z`);
    expect(weeklyOf(s)[0]).toMatchObject({ title: "No open beds this week", personIds: ["p-alvarez"], email: true });
    expect(weeklyOf(s)[0].body).toMatch(/next Monday/);
  });

  it("goes to no one when no partner asked for it", () => {
    expect(weeklyOf(tickAlerts(withBeds(base()), `${MON}T14:00:00.000Z`))).toEqual([]);
    const off = setPartnerAlerts(asked(), "p-alvarez", { weekly: false });
    expect(weeklyOf(tickAlerts(withBeds(off), `${MON}T14:00:00.000Z`))).toEqual([]);
    const unsub: AppState = { ...asked(), people: asked().people.map((p) => (p.id === "p-alvarez" ? { ...p, unsubscribed: true } : p)) };
    expect(weeklyOf(tickAlerts(withBeds(unsub), `${MON}T14:00:00.000Z`))).toEqual([]);
  });

  it("needs an email address to be chosen in the portal", () => {
    expect(partnerChoiceProblem({ email: undefined, phone: "" }, { weekly: true })).toMatch(/email address/);
    expect(partnerChoiceProblem({ email: "a@b.test", phone: "" }, { weekly: true })).toBeNull();
    expect(partnerChoiceProblem({ email: undefined, phone: "" }, { weekly: false })).toBeNull();
  });
});

describe("sending", () => {
  it("knows quiet hours in the company's time zone", () => {
    const s = { settings: { ...seed().settings, quietFrom: "21:00", quietTo: "08:00", alertsTimeZone: "America/New_York" } };
    expect(inQuiet(s, "2026-11-30T03:00:00.000Z")).toBe(true); // 10 PM in New York
    expect(inQuiet(s, "2026-11-29T15:00:00.000Z")).toBe(false); // 10 AM
  });

  it("writes the email and the text with a link back", () => {
    const t = alertText({ title: "A bed is open: 12 Elm St, bed A", url: "/rooms" }, "https://app.cobunk.com/", "Maple Homes");
    expect(t.subject).toBe("A bed is open: 12 Elm St, bed A");
    expect(t.text).toContain("https://app.cobunk.com/rooms");
    expect(t.sms).toMatch(/^Maple Homes: A bed is open.*https:\/\/app\.cobunk\.com\/rooms$/);
  });
});
