import { describe, expect, it } from "vitest";
import { MODULES, NAV, STAGES, locate, moduleHref, stepAt } from "./arch";

describe("Open & fill houses: one module in numbered steps", () => {
  it("runs launch → listings → sign up → beds → life in the house, then Run houses", () => {
    const m = MODULES.placement;
    expect(m.label).toBe("Open & fill houses");
    expect(m.tabs.map((t) => t.href)).toEqual(["/launch", "/listings", "/members", "/members/beds", "/members/living"]);
    expect(moduleHref("placement")).toBe("/launch");
    expect(m.next).toBe("house");
  });

  it("puts Listings with filling rooms, not with managing members", () => {
    expect(locate("/listings").tab?.label).toBe("List the rooms");
    expect(stepAt("/listings")?.n).toBe(2);
  });

  it("knows the step, the one before and the one after on every page", () => {
    const launch = stepAt("/launch/abc");
    expect(launch?.n).toBe(1);
    expect(launch?.prev).toBeUndefined();
    expect(launch?.next && "tab" in launch.next ? launch.next.tab.label : null).toBe("List the rooms");

    const beds = stepAt("/members/beds");
    expect(beds?.n).toBe(4);
    expect(beds?.prev?.tab.label).toBe("Sign up members");

    // A member's record sits under Sign up members.
    expect(stepAt("/members/p1")?.n).toBe(3);

    const last = stepAt("/members/living");
    expect(last?.n).toBe(5);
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
