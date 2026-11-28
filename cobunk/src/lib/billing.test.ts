import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import { blockedChange, bedsIn, ENDED_NOTE } from "./billing-watch";
import { access } from "../../functions/src/plans";
import type { AppState } from "./types";

const NOW = Date.parse("2026-11-27T18:00:00.000Z");
const DAY = 86_400_000;

/** Changes the first room of the first running house. */
function inRunningHouse(s: AppState, change: (beds: AppState["houses"][number]["rooms"][number]["beds"]) => AppState["houses"][number]["rooms"][number]["beds"]): AppState {
  const i = s.houses.findIndex((h) => h.status === "open" || h.status === "full");
  const h = s.houses[i];
  const [r, ...rooms] = h.rooms;
  const houses = [...s.houses];
  houses[i] = { ...h, rooms: [{ ...r, beds: change(r.beds) }, ...rooms] };
  return { ...s, houses };
}
const addBed = (s: AppState) => inRunningHouse(s, (b) => [...b, { id: "b-new", label: "New bed", price: 800, status: "setup" }]);
const dropBed = (s: AppState) => inRunningHouse(s, (b) => b.slice(1));

describe("the store and CoBunk's plans", () => {
  const s = seed();
  const n = bedsIn(s.houses);

  it("saves anything during the trial", () => {
    expect(blockedChange(access(NOW - 3 * DAY, null, NOW), s, addBed(s))).toBeNull();
    expect(blockedChange(null, s, addBed(s))).toBeNull();
  });

  it("saves nothing once the trial has ended without a plan", () => {
    const ended = access(NOW - 20 * DAY, null, NOW);
    expect(blockedChange(ended, s, { ...s, tasks: [] })).toBe(ENDED_NOTE);
  });

  it("won't add beds past the plan's limit, but lets you remove them or change anything else", () => {
    expect(n).toBeGreaterThan(12);
    const starter = access(NOW - 20 * DAY, { status: "active", plan: "starter", updatedAt: "" }, NOW);
    expect(blockedChange(starter, s, addBed(s))).toMatch(/Starter plan is for up to 12 beds, and this would make/);
    expect(blockedChange(starter, s, dropBed(s))).toBeNull();
    expect(blockedChange(starter, s, { ...s, tasks: [] })).toBeNull();
    const portfolio = access(NOW - 20 * DAY, { status: "active", plan: "portfolio", updatedAt: "" }, NOW);
    expect(blockedChange(portfolio, s, addBed(s))).toBeNull();
  });
});
