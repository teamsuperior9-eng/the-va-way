import { describe, expect, it } from "vitest";
import { AUTO_SCOPE, triggerInScope, type AutoScope } from "./auto-scope";
import { TRIGGERS } from "./workflows";
import type { TriggerKind } from "./workflow-types";

describe("Automations & AI tabs", () => {
  it("shows every kind of workflow on a tab", () => {
    const scopes = Object.keys(AUTO_SCOPE) as AutoScope[];
    for (const kind of Object.keys(TRIGGERS) as TriggerKind[]) {
      const on = scopes.filter((sc) => triggerInScope(sc, { kind } as Parameters<typeof triggerInScope>[1]));
      expect(on, `${kind} is on no tab`).not.toHaveLength(0);
    }
  });

  it("puts beds and houses opening with the members who fill them", () => {
    expect(triggerInScope("applicants", { kind: "room_opens" } as Parameters<typeof triggerInScope>[1])).toBe(true);
    expect(triggerInScope("houses", { kind: "room_opens" } as Parameters<typeof triggerInScope>[1])).toBe(false);
  });
});
