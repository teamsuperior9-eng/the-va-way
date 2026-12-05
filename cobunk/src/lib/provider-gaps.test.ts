import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import type { AppState, Campaign } from "./types";
import type { Workflow, WorkflowStep } from "./workflow-types";
import { campaignGaps, liveGaps, workflowGaps } from "./provider-gaps";

const step = (id: string, type: WorkflowStep["type"], config: WorkflowStep["config"] = {}): WorkflowStep => ({ id, type, config } as WorkflowStep);
const steps = [step("a", "send_email", { subject: "Hi" }), step("b", "wait", { amount: 1, unit: "days" }), step("c", "send_text", { body: "Hi" }), step("d", "draft_email")];

describe("warnings when email or Twilio isn't connected", () => {
  it("a workflow names the steps that can't go out by themselves", () => {
    expect(workflowGaps(steps, { email: true, text: true })).toEqual([]);
    expect(workflowGaps(steps, {})).toEqual([]); // still checking
    const both = workflowGaps(steps, { email: false, text: false });
    expect(both).toHaveLength(2);
    expect(both[0]).toMatch(/^Your company email isn't connected, so “Send an email” can't go out by itself/);
    expect(both[1]).toMatch(/^Twilio isn't connected, so “Send a text”/);
    expect(workflowGaps([step("x", "draft_text")], { email: false, text: false })).toEqual([]);
  });

  it("a campaign warns only when it sends by itself", () => {
    const c: Pick<Campaign, "autoSend" | "steps"> = { autoSend: true, steps: [{ id: "1", day: 0, kind: "email", body: "x" }, { id: "2", day: 2, kind: "text", body: "y" }] };
    expect(campaignGaps({ ...c, autoSend: false }, { email: false, text: false })).toEqual([]);
    expect(campaignGaps(c, { email: false, text: true })).toEqual(["Your company email isn't connected, so its emails wait in To send as drafts until you connect it in Settings › Integrations."]);
    expect(campaignGaps(c, { email: true, text: false })[0]).toMatch(/^Twilio isn't connected, so its texts wait/);
  });

  it("Home lists what's live that needs the missing connection", () => {
    const base = seed();
    const w = { id: "w1", name: "Owner follow-up", status: "live", published: { n: 1, at: "", steps, trigger: { kind: "lead_messaged" }, goals: [] } } as unknown as Workflow;
    const c = { id: "c1", name: "Check-in", status: "running", autoSend: true, steps: [{ id: "1", day: 0, kind: "email", body: "x" }] } as unknown as Campaign;
    const s: AppState = { ...base, workflows: [w], campaigns: [c] };
    expect(liveGaps(s, { email: true, text: true })).toEqual([]);
    const out = liveGaps(s, { email: false, text: false });
    expect(out.map((x) => x.provider)).toEqual(["email", "text"]);
    expect(out[0].text).toBe("Your company email isn't connected. “Owner follow-up” and “Check-in” send emails by themselves, so their messages wait in To send as drafts.");
    expect(out[1].text).toBe("Twilio isn't connected. “Owner follow-up” sends texts by itself, so its messages wait in To send as drafts.");
    const paused: AppState = { ...s, workflows: [{ ...w, status: "paused" }], campaigns: [{ ...c, autoSend: false }] };
    expect(liveGaps(paused, { email: false, text: false })).toEqual([]);
  });
});
