import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import type { AppState } from "./types";
import type { ToSend, Workflow } from "./workflow-types";
import { afterHandSend, blocksSend, fillTemplate, inLane, missingIn, peopleRows, templateChoices, templateConflicts, templateSends, templateUses, timeline } from "./message-center";

const NOW = "2026-12-01T15:00:00.000Z";
const at = (days: number) => new Date(new Date(NOW).getTime() + days * 86_400_000).toISOString();
const fresh = (): AppState => ({ ...seed(), workflows: [], workflowRuns: [], toSend: [] });
const item = (over: Partial<ToSend>): ToSend => ({ id: "ts-1", orgId: "o", personId: "p-tanya", channel: "email", body: "Hi", template: "move-in-confirm", status: "waiting", createdAt: at(-1), flags: [], ...over });

describe("message center", () => {
  it("offers every email and text template, never call scripts", () => {
    const all = templateChoices();
    expect(all.length).toBeGreaterThan(20);
    expect(all.some((x) => x.channel === "script")).toBe(false);
    expect(templateChoices(undefined, "text").every((x) => x.channel === "text")).toBe(true);
    expect(all.some((x) => (x.group as string) === "pack")).toBe(false);
    expect(all.every((x) => !!x.group)).toBe(true);
  });

  it("fills a template from the person's record and lists what's left", () => {
    const s = fresh();
    const p = s.people.find((x) => x.id === "p-tanya")!;
    const f = fillTemplate(s, p, "move-in-confirm", NOW);
    expect(f.body).toMatch(/^Hi Tanya,/);
    expect(f.subject).toMatch(/December 5/);
    expect(f.body).not.toMatch(/\{first_name\}|\{move_in_date\}/);
    expect(missingIn("Hi {first_name}, [Your Name] here")).toEqual(["{first_name}", "[Your Name]"]);
  });

  it("warns before a hand send that an automation already did, is doing or will do it", () => {
    const s = fresh();
    expect(templateConflicts(s, "p-tanya", "move-in-confirm", "email", NOW)).toEqual([]);
    const queued = { ...s, toSend: [item({ status: "queued", auto: true })] };
    expect(blocksSend(templateConflicts(queued, "p-tanya", "move-in-confirm", "email", NOW))).toBe(true);
    const sent = { ...s, toSend: [item({ status: "sent", auto: true, doneAt: at(-2) })] };
    expect(templateConflicts(sent, "p-tanya", "move-in-confirm", "email", NOW)[0]).toMatchObject({ kind: "sent", text: expect.stringMatching(/already sent this on Nov 29/) });
    // Texts and emails are separate.
    expect(templateConflicts(sent, "p-tanya", "move-in-confirm", "text", NOW)).toEqual([]);
    const byHand = { ...s, messages: [...s.messages, { id: "m-h", orgId: "o", personId: "p-tanya", channel: "email" as const, dir: "out" as const, at: at(-3), body: "Hi", template: "move-in-confirm", read: true, via: "sent" as const }] };
    expect(templateConflicts(byHand, "p-tanya", "move-in-confirm", "email", NOW)[0].kind).toBe("hand");

    // A workflow they're in sends it at a later step.
    const steps = [{ id: "s1", type: "wait" as const, config: { amount: 2, unit: "days" as const } }, { id: "s2", type: "send_email" as const, config: { snippet: "move-in-confirm", body: "Hi" } }];
    const w: Workflow = { id: "wf-1", orgId: "o", name: "Move-in", status: "live", trigger: { kind: "move_in_set" }, goals: [], steps, published: { n: 1, at: NOW, trigger: { kind: "move_in_set" }, goals: [], steps }, createdAt: NOW, updatedAt: NOW };
    const run = { id: "run-1", orgId: "o", workflowId: "wf-1", subject: { personId: "p-tanya" }, status: "waiting" as const, stepId: "s1", startedAt: at(-1), log: [{ at: at(-1), text: "Started", stepId: "s1" }] };
    const later = { ...s, workflows: [w], workflowRuns: [run] } as AppState;
    expect(templateConflicts(later, "p-tanya", "move-in-confirm", "email", NOW)).toEqual([expect.objectContaining({ kind: "upcoming", runId: "run-1" })]);
    expect(templateUses(later, "move-in-confirm")).toEqual([{ workflow: w, live: true }]);
  });

  it("a hand send skips the drafts and automatic ones of the same message", () => {
    const s = { ...fresh(), toSend: [item({ id: "a", status: "waiting" }), item({ id: "b", status: "queued", auto: true }), item({ id: "c", template: "rent-reminder" }), item({ id: "d", channel: "text" })] };
    const out = afterHandSend(s, "p-tanya", "move-in-confirm", "email", "Ana", NOW);
    expect(out.toSend.map((t) => t.status)).toEqual(["skipped", "skipped", "waiting", "waiting"]);
    expect(out.toSend[0].note).toMatch(/Ana sent it by hand/);
    expect(afterHandSend(s, "p-tanya", undefined, "email", "Ana", NOW)).toBe(s);
    expect(templateSends({ ...s, toSend: [item({ status: "sent", auto: true, doneAt: at(-1) })] }, "move-in-confirm", NOW)).toEqual({ auto: 1, byHand: 0 });
  });

  it("puts the people who need you first, and shows what automations are doing", () => {
    const s = { ...fresh(), toSend: [item({ id: "w1", status: "waiting" })] };
    const rows = peopleRows(s, NOW);
    expect(rows.some((r) => r.person.roles.includes("team"))).toBe(false);
    const tanya = rows.find((r) => r.person.id === "p-tanya")!;
    expect(tanya.needs).toBe(true);
    expect(inLane(tanya, "needs")).toBe(true);
    const firstQuiet = rows.findIndex((r) => !r.needs);
    expect(rows.slice(0, firstQuiet === -1 ? rows.length : firstQuiet).every((r) => r.needs)).toBe(true);
    expect(timeline(s, "p-tanya").some((x) => x.kind === "auto" && x.t.id === "w1")).toBe(true);
  });
});
