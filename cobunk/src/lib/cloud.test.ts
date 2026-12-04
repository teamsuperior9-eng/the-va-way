import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import { addNote, toggleTask, updateHouse } from "./ops";
import { updateSettings } from "./ops-fill";
import type { AppState, Task } from "./types";
import { LISTS, ORDER, allWrites, assemble, diffState, fromDoc, newCompanyState, orderKeys, type ListKey, type Orders, type Write } from "./cloud/state";
import { inviteMessage, newOrgId, normEmail, validEmail } from "./cloud/team";

const NOW = "2026-11-27T18:00:00.000Z";
type Rec = Record<string, unknown>;

/** Saves a state the way a new company is saved, then reads it back the way the store does. */
function roundTrip(s: AppState): { state: AppState; orders: Orders } {
  const orders: Orders = new Map();
  const writes = allWrites(s, orders);
  const lists: Partial<Record<ListKey, Rec[]>> = {};
  let meta: Rec | undefined;
  for (const w of writes) {
    if (w.kind !== "set") continue;
    if (w.path[0] === "meta") { meta = w.data; continue; }
    const list = w.path[0] as ListKey;
    (lists[list] ??= []).push(w.data);
  }
  for (const list of LISTS) {
    lists[list] = (lists[list] ?? []).sort((a, b) => Number(a[ORDER]) - Number(b[ORDER])).map((d) => fromDoc(list, d));
  }
  return { state: assemble(s.org, meta, lists), orders };
}

const sets = (ws: Write[]) => ws.filter((w) => w.kind === "set");

describe("saving a company to Firestore", () => {
  it("writes every record once, each with the company id, and reads back the same state", () => {
    const s = seed();
    const writes = allWrites(s, new Map());
    const records = LISTS.reduce((n, l) => n + (s[l] as unknown[]).length, 0);
    expect(writes).toHaveLength(records + 1);
    expect(sets(writes).filter((w) => w.path[0] !== "meta").every((w) => w.kind === "set" && w.data.orgId === s.org.id)).toBe(true);
    expect(roundTrip(s).state).toEqual(s);
  });

  it("writes only what a change touched", () => {
    const { state: s, orders } = roundTrip(seed());
    const task = s.tasks.find((t) => !t.done) as Task;
    const ws = diffState(s, toggleTask(s, task.id), orders);
    expect(ws).toEqual([expect.objectContaining({ kind: "set", path: ["tasks", task.id] })]);

    const h = s.houses[0];
    expect(diffState(s, updateHouse(s, h.id, { askingRent: 2500 }), orders).map((w) => w.path)).toEqual([["houses", h.id]]);
  });

  it("puts a new record where the app put it, and keeps the rest in place", () => {
    const { state: s, orders } = roundTrip(seed());
    const next = addNote(s, "Called about the porch light", { houseId: s.houses[0].id }, NOW);
    const added = next.activities.find((a) => !s.activities.some((b) => b.id === a.id))!;
    const ws = sets(diffState(s, next, orders));
    expect(ws.map((w) => w.path)).toEqual([["activities", added.id]]);
    const read = roundTrip(next).state;
    expect(read.activities.map((a) => a.id)).toEqual(next.activities.map((a) => a.id));
  });

  it("deletes removed records, and writes settings and the company name", () => {
    const { state: s, orders } = roundTrip(seed());
    const gone = s.vendors[0].id;
    const next: AppState = { ...updateSettings(s, (x) => ({ ...x, deposit: 400 })), vendors: s.vendors.slice(1), org: { ...s.org, name: "Sunrise Homes" } };
    const ws = diffState(s, next, orders);
    expect(ws).toContainEqual({ kind: "delete", path: ["vendors", gone] });
    expect(ws).toContainEqual(expect.objectContaining({ kind: "set", path: ["meta", "settings"] }));
    expect(ws).toContainEqual(expect.objectContaining({ kind: "set", path: [], merge: true, data: expect.objectContaining({ name: "Sunrise Homes" }) }));
  });

  it("renumbers a list when records change places", () => {
    const { state: s, orders } = roundTrip(seed());
    const next = { ...s, agencies: [...s.agencies].reverse() };
    expect(sets(diffState(s, next, orders))).toHaveLength(s.agencies.length);
    expect(roundTrip(next).state.agencies.map((a) => a.id)).toEqual(next.agencies.map((a) => a.id));
  });

  it("fits new records between their neighbours", () => {
    const known = new Map([["a", 0], ["b", 1]]);
    expect(orderKeys(["x", "a", "y", "z", "b", "w"], known).keys).toEqual([-1, 0, 1 / 3, 2 / 3, 1, 2]);
    expect(orderKeys(["b", "a"], known).renumbered).toBe(true);
  });

  it("keeps safety checks keyed by house, without adding a company id in the app", () => {
    const { state } = roundTrip(seed());
    expect(state.safety).toEqual(seed().safety);
    expect(state.safety.every((x) => !("orgId" in x))).toBe(true);
  });
});

describe("new companies", () => {
  const org = { id: "northside-abc234", name: "Northside Co-Living", city: "Dayton", ownerName: "Ana" };

  it("starts empty with the default settings", () => {
    const s = newCompanyState(org, false);
    expect(s.version).toBe(4);
    expect(LISTS.every((l) => (s[l] as unknown[]).length === 0)).toBe(true);
    expect(s.settings.deposit).toBe(300);
  });

  it("can start with the sample records, moved into the new company", () => {
    const s = newCompanyState(org, true);
    expect(s.org).toEqual(org);
    expect(s.houses.length).toBeGreaterThan(0);
    for (const l of LISTS) for (const r of s[l] as Rec[]) if ("orgId" in r) expect(r.orgId).toBe(org.id);
    expect(s.settings.outreach.mailingAddress).toBe("");
  });

  it("fills in settings added after a company was saved", () => {
    const s = assemble(org, { version: 4, settings: { deposit: 500, money: { graceDays: 5 } } }, {});
    expect(s.settings.deposit).toBe(500);
    expect(s.settings.money).toEqual({ graceDays: 5, lateFee: 0, returnedFee: 35 });
  });

  it("drops a Grow plan saved before the module was removed", () => {
    const s = assemble(org, { version: 4, settings: { deposit: 500, grow: { goal: 40000 } } }, {});
    expect("grow" in s.settings).toBe(false);
  });
});

describe("team", () => {
  it("makes readable company ids that won't clash", () => {
    expect(newOrgId("Sunrise Co-Living, LLC!", () => 0)).toBe("sunrise-co-living-llc-aaaaaa");
    expect(newOrgId("!!!", () => 0.99)).toMatch(/^company-[a-z2-9]{6}$/);
  });

  it("checks and tidies email addresses", () => {
    expect(normEmail("  Ana@Example.COM ")).toBe("ana@example.com");
    expect(validEmail("ana@example.com")).toBe(true);
    expect(validEmail("ana@example")).toBe(false);
  });

  it("writes an invite the owner sends themselves", () => {
    const m = inviteMessage({ orgName: "Sunrise", role: "manager", from: "Ana", link: "https://cobunk.com/signin", email: "joe@example.com" });
    expect(m).toContain("as House manager");
    expect(m).toContain("https://cobunk.com/signin");
    expect(m).toContain("joe@example.com");
  });
});
