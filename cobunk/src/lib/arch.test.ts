import { describe, expect, it } from "vitest";
import { MODULES, NAV, STAGES, locate, moduleHref, stepAt } from "./arch";

describe("Open & fill houses: one module in numbered steps", () => {
  it("runs launch + waitlist → sign up → move in → life in the house, then Run houses", () => {
    const m = MODULES.placement;
    expect(m.label).toBe("Open & fill houses");
    expect(m.tabs.map((t) => t.label)).toEqual(["Launch the house", "Fill the waitlist", "Sign up members", "Move in", "Life in the house"]);
    expect(m.tabs.map((t) => t.href)).toEqual(["/launch", "/listings", "/members", "/members/beds", "/members/living"]);
    expect(moduleHref("placement")).toBe("/launch");
    expect(m.next).toBe("house");
  });

  it("puts listings with filling the waitlist, not with managing members", () => {
    expect(locate("/listings").tab?.label).toBe("Fill the waitlist");
    expect(stepAt("/listings")?.n).toBe(2);
  });

  it("runs steps 1 and 2 side by side", () => {
    const launch = stepAt("/launch/abc");
    expect(launch?.n).toBe(1);
    expect(launch?.alongside?.n).toBe(2);
    expect(launch?.next && "tab" in launch.next ? launch.next.tab.label : null).toBe("Fill the waitlist");
    expect(stepAt("/listings")?.alongside?.tab.label).toBe("Launch the house");
    expect(stepAt("/members")?.alongside).toBeUndefined();
  });

  it("signs up to a held bed on step 3, then moves in on step 4", () => {
    expect(MODULES.placement.tabs[2].hint).toContain("hold a bed");
    expect(MODULES.placement.tabs[3].hint).toContain("Agreement, deposit and move-in day");
    // A member's record sits under Sign up members.
    expect(stepAt("/members/p1")?.n).toBe(3);
    expect(stepAt("/members/beds")?.prev?.tab.label).toBe("Sign up members");
  });

  it("loops step 5 back to step 2 when a bed opens, then hands off to Run houses", () => {
    const last = stepAt("/members/living");
    expect(last?.n).toBe(5);
    expect(last?.loop).toMatchObject({ n: 2, when: "A bed opens" });
    expect(last?.next && "module" in last.next ? last.next.module.label : null).toBe("Houses");
  });

  it("leaves modules without steps alone", () => {
    expect(stepAt("/houses")).toBeNull();
    expect(stepAt("/leads")).toBeNull();
  });

  it("shows four business stages and one menu item for the module", () => {
    expect(STAGES.map((s) => s.label)).toEqual(["Find houses", "Find members", "Open & fill houses", "Run houses"]);
    expect(NAV.flatMap((g) => g.keys).filter((k) => k === "placement")).toHaveLength(1);
  });
});
