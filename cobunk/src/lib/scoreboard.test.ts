import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import { outreachByDay, outreachFunnel, outreachStreak } from "./scoreboard";
import { outreachToday, setDailyGoal } from "./leads";
import { addDays, addLead, logCall } from "./ops";
import { logMessage } from "./ops-run";
import type { AppState } from "./types";

const at = (day: string, h = 12) => new Date(`${day}T${String(h).padStart(2, "0")}:00:00`).toISOString();
const TODAY = "2026-11-28";
const clean = (): AppState => ({ ...seed(), activities: [], messages: [], tasks: [] });

/** `n` new leads called on `day`, each in `city`. Returns the state and the new lead ids. */
function calls(s: AppState, day: string, n: number, city = "Riverside"): { state: AppState; ids: string[] } {
  let state = s;
  const ids: string[] = [];
  for (let i = 0; i < n; i++) {
    const r = addLead(state, { address: `${day}-${i} ${city} Test St`, city, bedrooms: 4, source: "listing", ownerName: `Owner ${day} ${i}`, phone: `555${day.replace(/-/g, "")}${i}${city.length}`, textOk: false }, at(day, 9));
    state = logCall(r.state, r.leadId, "no_answer", "", at(day));
    ids.push(r.leadId);
  }
  return { state, ids };
}

describe("outreach by day", () => {
  it("counts the same way as today's owners reached", () => {
    let s = calls(clean(), TODAY, 3).state;
    s = logMessage(s, { personId: "p-mike", channel: "text", dir: "out", at: at(TODAY), body: "Hi", via: "sent" });
    expect(outreachByDay(s).get(TODAY)!.size).toBe(outreachToday(s, at(TODAY)).count);
    expect(outreachByDay(s).get(TODAY)!.size).toBe(4);
  });
});

describe("the streak", () => {
  it("counts days in a row hitting 20, and stays alive until today is over", () => {
    let s = clean();
    for (const d of [-3, -2, -1]) s = calls(s, addDays(TODAY, d), 20).state;
    s = calls(s, addDays(TODAY, -5), 20).state;
    expect(outreachStreak(s, at(TODAY, 15), 20)).toMatchObject({ days: 3, today: 0, hitToday: false, best: 3, bestDay: 20 });
    s = calls(s, TODAY, 20).state;
    expect(outreachStreak(s, at(TODAY, 15), 20)).toMatchObject({ days: 4, today: 20, hitToday: true, best: 4 });
  });
  it("breaks on a day under 20", () => {
    let s = calls(clean(), addDays(TODAY, -2), 20).state;
    s = calls(s, addDays(TODAY, -1), 19).state;
    expect(outreachStreak(s, at(TODAY), 20).days).toBe(0);
    expect(outreachStreak(s, at(TODAY), 20).best).toBe(1);
  });
  it("uses your own goal, and with no limit counts days with at least one owner", () => {
    let s = calls(clean(), addDays(TODAY, -2), 3).state;
    s = calls(s, addDays(TODAY, -1), 45).state;
    expect(outreachStreak(s, at(TODAY))).toMatchObject({ days: 2, best: 2, bestDay: 45 });
    s = setDailyGoal(s, 40);
    expect(outreachStreak(s, at(TODAY))).toMatchObject({ days: 1, best: 1 });
  });
});

describe("the 30-day funnel", () => {
  it("counts owners contacted, replied, saw the house and signed, by city", () => {
    const r1 = calls(clean(), addDays(TODAY, -2), 3, "Riverside");
    const r2 = calls(r1.state, addDays(TODAY, -1), 2, "Corona");
    // Too long ago: not in the last 30 days.
    let s = calls(r2.state, addDays(TODAY, -30), 1, "Corona").state;
    const lead = (id: string) => s.leads.find((l) => l.id === id)!;
    const [a, b, c] = r1.ids.map(lead);
    // a replied by text; b is interested and you toured it; c signed.
    s = logMessage(s, { personId: a.personId, channel: "text", dir: "in", at: at(addDays(TODAY, -1)), body: "Who is this?", via: "received" });
    s = { ...s, leads: s.leads.map((l) => (l.id === b.id ? { ...l, status: "interested" } : l)) };
    const deal = s.deals[0];
    s = {
      ...s,
      deals: [
        ...s.deals,
        { ...deal, id: "d-b", houseId: b.houseId, status: "active", step: 3, completed: [0, 1, 2], tour: { bedrooms: true } },
        { ...deal, id: "d-c", houseId: c.houseId, status: "signed", step: 5, completed: [0, 1, 2, 3, 4, 5] },
      ],
    };
    const f = outreachFunnel(s, at(TODAY));
    expect(f.from).toBe(addDays(TODAY, -29));
    expect(f.rows).toEqual([
      { area: "Riverside", contacted: 3, replied: 3, saw: 2, signed: 1 },
      { area: "Corona", contacted: 2, replied: 0, saw: 0, signed: 0 },
    ]);
    expect(f.total).toEqual({ area: "All", contacted: 5, replied: 3, saw: 2, signed: 1 });
  });
  it("is empty with no outreach", () => {
    expect(outreachFunnel(clean(), at(TODAY)).total.contacted).toBe(0);
  });
});
