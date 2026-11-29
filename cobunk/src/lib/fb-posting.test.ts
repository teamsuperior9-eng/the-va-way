import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import type { AppState } from "./types";
import {
  addGroup, fillBlock, groupNextDay, groupProblem, groupUrl, haltPosting, inQuietHours, listingFilled, listingUrl, markListingFilled, markRenewed,
  noteFill, openRooms, postFlags, postingOf, recordPublish, removeGroup, resumePosting, setCaps, streetArea, todayPlan, topics, updateGroup, writePost,
  type FbWhere,
} from "./fb-posting";

const NOW = "2026-11-27T18:00:00.000Z";
// Noon in the computer's own time zone, outside the sample company's quiet hours (21:00 to 07:00).
const noon = (day: string, h = 12, m = 0) => new Date(`${day}T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00`);
const TODAY = "2026-11-27";
const AT = noon(TODAY);

const withGroup = (s: AppState, over: Partial<Parameters<typeof addGroup>[1]> = {}) => addGroup(s, { name: "Riverside Rooms for Rent", url: "https://www.facebook.com/groups/riversiderooms/?ref=share", area: "Riverside", ...over }, NOW);

describe("the company's real data", () => {
  it("never shows the house number in a public post", () => {
    expect(streetArea("9 Birch Ln")).toBe("Birch Ln");
    expect(streetArea("1420 Maple Ave, Riverside")).toBe("Maple Ave");
    expect(streetArea("Birch Ln")).toBe("Birch Ln");
  });

  it("finds the open rooms, cheapest first, and leaves PadSplit houses out", () => {
    const s = seed();
    const rooms = openRooms(s, TODAY);
    expect(rooms.length).toBeGreaterThan(0);
    for (const r of rooms) {
      const h = s.houses.find((x) => x.id === r.houseId)!;
      expect(h.channel ?? "direct").toBe("direct");
      expect(r.price).toBe(Math.min(...r.beds.map((b) => b.price)));
      expect(r.beds.every((b) => b.moveIn >= TODAY)).toBe(true);
    }
    expect(topics(s, TODAY)[0].kind).toBe("rooms_open");
  });
});

describe("drafts", () => {
  const s = seed();
  const kinds = topics(s, TODAY);

  it("writes every kind of post for every place, and each one passes the wording check", () => {
    for (const t of kinds) for (const where of ["page", "group", "marketplace"] as FbWhere[]) for (const v of [0, 1, 2]) {
      const d = writePost(s, t, where, TODAY, v);
      expect(d.text.length).toBeGreaterThan(40);
      expect(postFlags(s, d, where)).toEqual([]);
      expect(d.text).not.toMatch(/\b\d+ (Birch|Oak|Maple|Elm|Pine)\b/);
    }
  });

  it("uses the house's real price and move-in, and changes the wording for each group", () => {
    const t = kinds.find((k) => k.kind === "rooms_open")!;
    const r = openRooms(s, TODAY).find((x) => x.houseId === t.houseId)!;
    const a = writePost(s, t, "group", TODAY, 0);
    const b = writePost(s, t, "group", TODAY, 1);
    expect(a.text).toContain(`$${r.price.toLocaleString("en-US")}`);
    expect(a.price).toBe(r.price);
    expect(a.bedIds).toEqual(r.beds.map((x) => x.id));
    expect(a.text).not.toBe(b.text);
  });

  it("flags fair housing words, claims CoBunk never makes, and what the place doesn't allow", () => {
    const flags = (text: string, where: FbWhere = "group") => postFlags(s, { text, title: "Room" }, where).map((f) => f.text.toLowerCase());
    expect(flags("Furnished room, men only")).toContain("men only");
    expect(flags("Perfect for working women")).toEqual(expect.arrayContaining([expect.stringMatching(/women/)]));
    expect(flags("A VA-approved home")).toContain("va-approved");
    expect(flags("No section 8")).toEqual(expect.arrayContaining([expect.stringMatching(/section 8/)]));
    const g = postingOf(withGroup(s).state).groups[0];
    expect(postFlags(s, { text: "Apply at https://example.org/apply" }, "group", g).map((f) => f.why)).toEqual([expect.stringMatching(/doesn't allow links/)]);
    expect(postFlags(s, { text: "Room open" }, "marketplace").map((f) => f.text)).toContain("No title");
    expect(postFlags(s, { text: "" }, "page").map((f) => f.text)).toContain("Empty");
  });
});

describe("groups", () => {
  it("keeps one clean link per group", () => {
    expect(groupUrl("facebook.com/groups/riversiderooms?ref=share")).toBe("https://www.facebook.com/groups/riversiderooms/");
    expect(groupUrl("https://m.facebook.com/groups/1234567890/permalink/55/")).toBe("https://www.facebook.com/groups/1234567890/");
    expect(groupUrl("https://www.facebook.com/marketplace/")).toBeNull();
    const { state } = withGroup(seed());
    const p = postingOf(state);
    expect(p.groups[0]).toMatchObject({ url: "https://www.facebook.com/groups/riversiderooms/", everyDays: 7, photos: true, links: false, on: true });
    expect(groupProblem(p, { name: "Again", url: "facebook.com/groups/riversiderooms" })).toMatch(/already/);
    expect(groupProblem(p, { name: "", url: "facebook.com/groups/x1" })).toMatch(/name/);
    expect(groupProblem(p, { name: "X", url: "facebook.com/x1" })).toMatch(/link/);
  });

  it("is due until it gets a post, then waits the group's own days", () => {
    let { state: s, id } = withGroup(seed(), { everyDays: 3 });
    expect(todayPlan(s, AT, { page: false }).filter((i) => i.where === "group")).toHaveLength(1);
    s = recordPublish(s, { where: "group", groupId: id, kind: "rooms_open", text: "Rooms open" }, NOW).state;
    const p = postingOf(s);
    expect(groupNextDay(p, p.groups[0])).toBe("2026-11-30");
    expect(todayPlan(s, AT, { page: false }).some((i) => i.where === "group")).toBe(false);
    expect(todayPlan(s, noon("2026-11-30"), { page: false }).some((i) => i.where === "group")).toBe(true);
    s = updateGroup(s, id, { on: false });
    expect(todayPlan(s, noon("2026-11-30"), { page: false }).some((i) => i.where === "group")).toBe(false);
    s = removeGroup(s, id);
    expect(postingOf(s).groups).toEqual([]);
  });
});

describe("the pace", () => {
  it("stops on a Facebook warning until Resume", () => {
    let s = haltPosting(seed(), "Facebook said: \"You can't post right now\"", NOW);
    expect(fillBlock(s, "group", AT)?.reason).toMatch(/^Stopped/);
    s = resumePosting(s);
    expect(fillBlock(s, "group", AT)).toBeNull();
    expect(postingOf(s).halted).toBeUndefined();
  });

  it("waits through quiet hours", () => {
    const s = seed();
    expect(inQuietHours(s, noon(TODAY, 22))).toBe(true);
    expect(inQuietHours(s, noon(TODAY, 6, 59))).toBe(true);
    expect(inQuietHours(s, noon(TODAY, 7))).toBe(false);
    expect(fillBlock(s, "marketplace", noon(TODAY, 23))?.reason).toMatch(/Quiet hours/);
  });

  it("keeps a gap between fills and a daily cap", () => {
    let s = noteFill(seed(), AT.toISOString());
    const soon = fillBlock(s, "group", new Date(AT.getTime() + 4 * 60_000));
    expect(soon?.reason).toMatch(/Next one in 6 minutes/);
    expect(fillBlock(s, "group", new Date(AT.getTime() + 10 * 60_000))).toBeNull();
    s = setCaps(s, { groupsPerDay: 2 });
    for (let i = 0; i < 2; i++) s = recordPublish(s, { where: "group", groupId: `g${i}`, kind: "rooms_open", text: "x" }, AT.toISOString()).state;
    expect(fillBlock(s, "group", noon(TODAY, 15))?.reason).toMatch(/today's 2 group posts/);
    expect(fillBlock(s, "marketplace", noon(TODAY, 15))).toBeNull();
    expect(fillBlock(s, "group", noon("2026-11-28"))).toBeNull();
    // Caps stay inside their limits.
    expect(fillBlock(setCaps(s, { groupsPerDay: 0 }), "group", noon("2026-11-28"))).toBeNull();
  });
});

describe("Marketplace listings", () => {
  it("asks for a listing for each house with open rooms, then reminds to renew it", () => {
    const s0 = seed();
    const first = todayPlan(s0, AT, { page: false }).find((i) => i.where === "marketplace" && i.action === "list");
    expect(first).toBeTruthy();
    const t = first!.where === "marketplace" && first!.action === "list" ? first!.topic : null;
    const d = writePost(s0, t!, "marketplace", TODAY);
    let { state: s, id } = recordPublish(s0, { where: "marketplace", kind: "rooms_open", houseId: d.houseId, bedIds: d.bedIds, title: d.title, text: d.text, price: d.price, url: "https://www.facebook.com/marketplace/item/123456789012/?ref=x" }, AT.toISOString());
    expect(postingOf(s).log[0].url).toBe("https://www.facebook.com/marketplace/item/123456789012/");
    expect(todayPlan(s, AT, { page: false }).some((i) => i.key === `list:${d.houseId}`)).toBe(false);
    expect(todayPlan(s, noon("2026-12-03"), { page: false }).some((i) => i.key === `renew:${id}`)).toBe(false);
    expect(todayPlan(s, noon("2026-12-04"), { page: false }).some((i) => i.key === `renew:${id}`)).toBe(true);
    s = markRenewed(s, id, noon("2026-12-04").toISOString());
    expect(todayPlan(s, noon("2026-12-05"), { page: false }).some((i) => i.key === `renew:${id}`)).toBe(false);
  });

  it("reminds to mark the listing filled once its beds fill", () => {
    const s0 = seed();
    const r = openRooms(s0, TODAY)[0];
    let { state: s, id } = recordPublish(s0, { where: "marketplace", kind: "rooms_open", houseId: r.houseId, bedIds: r.beds.map((b) => b.id), text: "Rooms", title: "Room" }, NOW);
    const l = postingOf(s).log[0];
    expect(listingFilled(s, l, TODAY)).toBe(false);
    s = { ...s, houses: s.houses.map((h) => (h.id !== r.houseId ? h : { ...h, rooms: h.rooms.map((rm) => ({ ...rm, beds: rm.beds.map((b) => (l.bedIds!.includes(b.id) ? { ...b, status: "filled" as const, memberId: "p-x" } : b)) })) })) };
    expect(listingFilled(s, l, TODAY)).toBe(true);
    const plan = todayPlan(s, AT, { page: false });
    expect(plan[0]).toMatchObject({ key: `filled:${id}`, action: "mark_filled" });
    s = markListingFilled(s, id, NOW);
    expect(todayPlan(s, AT, { page: false }).some((i) => i.key === `filled:${id}`)).toBe(false);
    expect(postingOf(s).log[0]).toMatchObject({ status: "filled", endedAt: NOW });
  });

  it("keeps a clean listing link", () => {
    expect(listingUrl("facebook.com/marketplace/item/987654321098?mibextid=1")).toBe("https://www.facebook.com/marketplace/item/987654321098/");
    expect(listingUrl("https://www.facebook.com/groups/x/")).toBeNull();
  });
});

describe("the Page", () => {
  it("suggests a Page post when connected, then waits the Page's days", () => {
    let s = seed();
    expect(todayPlan(s, AT, { page: false }).some((i) => i.where === "page")).toBe(false);
    expect(todayPlan(s, AT, { page: true }).some((i) => i.where === "page")).toBe(true);
    s = recordPublish(s, { where: "page", kind: "rooms_open", text: "Rooms open", url: "https://www.facebook.com/123_456" }, AT.toISOString()).state;
    expect(todayPlan(s, noon("2026-11-29"), { page: true }).some((i) => i.where === "page")).toBe(false);
    expect(todayPlan(s, noon("2026-11-30"), { page: true }).some((i) => i.where === "page")).toBe(true);
  });
});
