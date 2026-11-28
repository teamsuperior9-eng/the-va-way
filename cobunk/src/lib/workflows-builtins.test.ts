import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import type { AppState } from "./types";
import { SNIPPETS } from "./starter-library";
import { BUILT_INS, builtInId, checkWorkflow, draftFlags, eventsFor, factsFor, fill, flatSteps, tickWorkflows, untilEnd, unfilled } from "./workflows";
import { sendProblem, setBuiltIn, updateAutomationSettings } from "./ops-automations";

const NOW = "2026-12-01T15:00:00.000Z"; // a Tuesday
const open = () => null;
const DAY = 86_400_000;
const at = (iso: string, days: number) => new Date(new Date(iso).getTime() + days * DAY).toISOString();

/** Sample company with no workflows yet. */
const fresh = (): AppState => ({ ...seed(), workflows: [], workflowRuns: [], toSend: [] });

function turnOn(s: AppState, keys = BUILT_INS.map((b) => b.key), now = NOW): AppState {
  for (const k of keys) {
    const out = setBuiltIn(s, k, true, "Alex", now);
    expect(out.problems).toEqual([]);
    s = out.state;
  }
  return s;
}

function tickFor(s: AppState, from: string, days: number) {
  for (let h = 0; h <= days * 24; h += 6) s = tickWorkflows(s, at(from, h / 24), open);
  return s;
}

/** Things that start every built-in, all after NOW. */
function happenings(s: AppState): AppState {
  const t = (d: number) => at(NOW, d);
  return {
    ...s,
    placements: s.placements.map((p) => (p.id === "pl-tanya" ? { ...p, houseId: "elm", fields: { ...p.fields, moveIn: "2026-12-10" }, savedAt: t(0.1) } : p)),
    events: [...s.events, { id: "e-tour", orgId: s.org.id, date: "2026-12-02", time: "11:00", title: "Tour · Tanya R.", kind: "tour", personId: "p-tanya", houseId: "elm" }],
    people: [...s.people, { id: "p-new-cw", orgId: s.org.id, name: "Dana K.", email: "dana@sample.org", textOk: false, roles: ["caseworker"], company: "Sample Housing Help", createdAt: t(0.2) }],
    launches: s.launches.map((l) => (l.id === "ln-pine" ? { ...l, fields: { ...l.fields, openDate: "2026-12-16" } } : l)),
    turnovers: [...s.turnovers, { id: "to-elm", orgId: s.org.id, houseId: "elm", bedId: "elm-3b", startedOn: "2026-11-30", readyOn: "2026-12-03", checks: {}, photos: 0, status: "done", doneOn: "2026-12-03", createdAt: t(0) }],
  };
}

describe("CoBunk's built-in workflows", () => {
  it("use only CoBunk starter messages, word for word, on the right channel", () => {
    for (const b of BUILT_INS) {
      const drafts = flatSteps(b.steps((n) => n)).filter((x) => x.type === "draft_text" || x.type === "draft_email");
      expect(drafts.length, b.key).toBeGreaterThan(0);
      for (const x of drafts) {
        const sn = SNIPPETS.find((k) => k.key === x.config.snippet);
        expect(sn, `${b.key}: ${x.config.snippet}`).toBeDefined();
        expect(x.config.body).toBe(sn!.body);
        expect(x.config.subject).toBe(sn!.subject);
        expect(x.type).toBe(sn!.channel === "text" ? "draft_text" : "draft_email");
      }
    }
  });

  it("cover what the company asked for", () => {
    const keys = (k: string) => flatSteps(BUILT_INS.find((b) => b.key === k)!.steps((n) => n)).map((x) => x.config.snippet).filter(Boolean);
    expect(keys("member-move-in")).toEqual(["move-in-confirm", "mid-month-check-in"]);
    expect(keys("rent-reminder")).toEqual(["rent-reminder"]);
    expect(keys("late-rent")).toEqual(["late-rent"]);
    expect(keys("tour-booked")).toEqual(["tour-confirm"]);
    expect(keys("after-tour")).toEqual(["tour-follow-up", "tour-no-reply"]);
    expect(keys("room-opens")).toEqual(["tour-today"]);
    expect(keys("house-opening")).toEqual(["house-opening", "house-open-now", "still-open"]);
    expect(keys("partner-nurture")).toEqual(["partner-intro", "partner-follow-up"]);
    expect(keys("referral-ask")).toEqual(["referral-ask"]);
  });

  it("pass the publish checks and the fair housing check", () => {
    for (const b of BUILT_INS) {
      const steps = b.steps((n) => n);
      expect(checkWorkflow({ name: b.name, trigger: b.trigger, goals: b.goals, steps }).problems, b.key).toEqual([]);
      for (const x of flatSteps(steps)) expect(draftFlags(`${x.config.subject ?? ""}\n${x.config.body ?? x.config.title ?? ""}`), `${b.key} ${x.id}`).toEqual([]);
    }
  });

  it("have no step that sends: every message is a draft, and they can't tell anyone off goal 'they say stop'", () => {
    for (const b of BUILT_INS) {
      const steps = flatSteps(b.steps((n) => n));
      expect(steps.every((x) => ["wait", "wait_until", "wait_for", "if_else", "draft_text", "draft_email", "task", "notify", "end"].includes(x.type))).toBe(true);
      expect(b.goals.find((g) => g.kind === "opted_out")?.on).toBe(true);
    }
  });

  it("start off; turning one on publishes it, and off pauses it", () => {
    const s = seed();
    expect(s.workflows.filter((w) => w.builtIn).map((w) => [w.id, w.status])).toEqual([[builtInId("rent-reminder"), "live"]]);
    let x = turnOn(fresh(), ["partner-nurture"]);
    const w = x.workflows.find((y) => y.id === builtInId("partner-nurture"))!;
    expect(w).toMatchObject({ status: "live", builtIn: "partner-nurture", liveSince: NOW, published: { n: 1 } });
    x = setBuiltIn(x, "partner-nurture", false, "Alex", at(NOW, 1)).state;
    expect(x.workflows.find((y) => y.id === w.id)!.status).toBe("paused");
    x = setBuiltIn(x, "partner-nurture", true, "Alex", at(NOW, 2)).state;
    expect(x.workflows.find((y) => y.id === w.id)).toMatchObject({ status: "live", liveSince: at(NOW, 2), published: { n: 1 } });
  });

  it("only what happens after they're turned on starts them", () => {
    const s = tickFor(turnOn(fresh()), NOW, 2);
    // The sample caseworkers were added in October: no intro drafts for them.
    expect(s.toSend.filter((t) => ["p-alvarez", "p-ortiz", "p-shah"].includes(t.personId) && t.workflowId === builtInId("partner-nurture"))).toEqual([]);
  });

  it("never send anything by themselves: 40 days of everything happening, and every message is waiting in To send", () => {
    const start = happenings(turnOn(fresh()));
    const before = start.messages.length;
    const s = tickFor(start, NOW, 40);
    expect(s.messages.length).toBe(before);
    expect(s.toSend.length).toBeGreaterThan(5);
    expect(s.toSend.every((t) => t.status === "waiting")).toBe(true);
    for (const t of s.toSend.filter((x) => x.channel === "text")) {
      const p = s.people.find((y) => y.id === t.personId)!;
      expect(p.textOk && !p.textOptOut, p.name).toBe(true);
    }
    const by = (k: string) => s.toSend.filter((t) => t.workflowId === builtInId(k));
    // Move-in: the confirmation and the mid-month check-in for Tanya; a welcome kit task 2 days before.
    expect(by("member-move-in").map((t) => t.subject?.slice(0, 22))).toEqual(expect.arrayContaining(["You're all set for Thu"]));
    expect(by("member-move-in")).toHaveLength(2);
    const kit = s.tasks.find((t) => t.title === "Welcome kit and room check for Tanya")!;
    expect(kit.due).toBe("2026-12-08");
    // The tour: a confirmation email, then a thank-you text after it (Tanya agreed to texts).
    expect(by("tour-booked").map((t) => t.channel)).toEqual(["email"]);
    expect(by("after-tour")[by("after-tour").length - 1]).toMatchObject({ channel: "text", personId: "p-tanya" });
    // A new partner gets the intro, then a follow-up when there's no reply in 4 days.
    expect(by("partner-nurture").filter((t) => t.personId === "p-new-cw")).toHaveLength(2);
    // House opening: one email per partner with an email, before it opens, on opening day, and a week later while its beds are still empty.
    const opening = by("house-opening");
    expect(new Set(opening.map((t) => t.personId))).toEqual(new Set(["p-alvarez", "p-shah", "p-new-cw"]));
    expect(opening.every((t) => t.channel === "email")).toBe(true);
    // A room opens at Elm: a task naming who asked, a draft for each of them, and a task to post the listing.
    expect(s.tasks.some((t) => t.title.startsWith("A room is open at") && t.title.includes("Greg F."))).toBe(true);
    expect(s.tasks.some((t) => t.title.startsWith("Post the listing for"))).toBe(true);
    expect(by("room-opens").length).toBeGreaterThan(1);
  });

  it("fill CoBunk's {merge_fields}, and Send waits for the ones a person fills in", () => {
    const s = happenings(fresh());
    const sub = { personId: "p-tanya", placementId: "pl-tanya", houseId: "elm" };
    const f = factsFor(s, sub);
    expect(fill("Hi {first_name}, {company}, {{first_name}}", s, f)).toBe(`Hi Tanya, ${s.org.name}, Tanya`);
    expect(fill("Apply at {application_link}", s, f)).toBe("Apply at {application_link}");
    const set = updateAutomationSettings(s, { details: { application_link: "https://sample.example/apply" } });
    expect(fill("Apply at {application_link}", set, f)).toBe("Apply at https://sample.example/apply");
    expect(unfilled("Hi {first_name} and {{address}}")).toEqual(["first_name", "address"]);
    const draft = { id: "d", orgId: s.org.id, personId: "p-tanya", channel: "email" as const, subject: "Hi", body: "Pay at {pay_link}", status: "waiting" as const, createdAt: NOW };
    expect(sendProblem(s, draft)).toBe("Fill in {pay_link} first.");
  });

  it("wait until a date on the record, or the next 15th after it", () => {
    expect(untilEnd(NOW, { date: "move_in", offsetDays: -2, time: "09:00" }, "2026-12-10")).toBe(new Date(2026, 11, 8, 9, 0).toISOString());
    expect(untilEnd(NOW, { date: "move_in", offsetDays: -2, time: "09:00" }, "2026-11-20")).toBe(NOW);
    expect(untilEnd(NOW, { date: "move_in", dayOfMonth: 15, time: "10:00" }, "2026-12-20")).toBe(new Date(2027, 0, 15, 10, 0).toISOString());
    expect(untilEnd(NOW, { date: "move_in", offsetDays: 0, time: "09:00" })).toBe(NOW);
  });

  it("tours come from tour events with a person, not calls on the calendar", () => {
    const s = happenings(fresh());
    expect(eventsFor(s, { kind: "tour_booked" }, NOW).map((e) => e.key)).toEqual(["tour:e-tour"]);
    expect(eventsFor(s, { kind: "tour_done" }, at(NOW, 2)).map((e) => e.key)).toEqual(["toured:e-tour"]);
  });
});
