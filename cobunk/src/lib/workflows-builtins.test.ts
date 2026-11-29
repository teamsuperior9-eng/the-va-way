import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import type { AppState } from "./types";
import { SNIPPETS } from "./starter-library";
import { BUILT_INS, autoBlock, automationSettings, builtInId, checkWorkflow, sentByHand, draftFlags, eventsFor, factsFor, fill, flatSteps, inProcess, isMessage, tickWorkflows, untilEnd, unfilled } from "./workflows";
import { docChoice } from "./auto-docs";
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
      const steps = flatSteps(b.steps((n) => n));
      expect(steps.some((x) => isMessage(x.type) || x.type === "send_document" || x.type === "task"), b.key).toBe(true);
      for (const x of steps.filter((y) => isMessage(y.type) && y.config.snippet)) {
        const sn = SNIPPETS.find((k) => k.key === x.config.snippet);
        expect(sn, `${b.key}: ${x.config.snippet}`).toBeDefined();
        expect(x.config.body).toBe(sn!.body);
        expect(x.config.subject).toBe(sn!.subject);
        expect(x.type.endsWith("_text"), `${b.key} ${x.id}`).toBe(sn!.channel === "text");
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

  it("send only what's safe to send: a decline and a partner intro are written by a person, every document is one that's signed online, and 'they say stop' is always on", () => {
    const s = fresh();
    for (const b of BUILT_INS) {
      const steps = flatSteps(b.steps((n) => n));
      if (b.key === "applicant-declined" || b.key === "partner-nurture") expect(steps.some((x) => x.type.startsWith("send_")), b.key).toBe(false);
      for (const x of steps.filter((y) => y.type === "send_document")) { const d = docChoice(s, x.config.doc); expect(d && d.roles.length > 0 && !d.pdf, `${b.key} ${x.config.doc}`).toBe(true); }
      expect(b.goals.find((g) => g.kind === "opted_out")?.on).toBe(true);
    }
  });

  it("start off; turning one on publishes it, and off pauses it", () => {
    const s = seed();
    expect(s.workflows.filter((w) => w.builtIn).map((w) => [w.id, w.status])).toEqual([[builtInId("rent-reminder"), "live"], [builtInId("landlord-rent"), "live"]]);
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

  it("send by themselves only to people already working with the company: 40 days of everything happening", () => {
    const start = happenings(turnOn(fresh()));
    const before = start.messages.length;
    const s = tickFor(start, NOW, 40);
    // Nothing is sent from here: queued sends go out from the server (or are marked sent for Sample companies).
    expect(s.messages.length).toBe(before);
    expect(s.toSend.length).toBeGreaterThan(5);
    const end = at(NOW, 40);
    for (const t of s.toSend) {
      const p = s.people.find((y) => y.id === t.personId)!;
      expect(t.status, `${t.subject ?? t.body.slice(0, 30)} for ${p.name}`).toBe(t.auto ? "queued" : "waiting");
      if (t.auto) expect(inProcess(s, p, end), p.name).toBe(true);
    }
    // A new partner isn't in a process yet: everything for them waits for a person.
    expect(s.toSend.filter((t) => t.personId === "p-new-cw").every((t) => !t.auto)).toBe(true);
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

  it("follow each person's switch, and never send what the team just sent by hand", () => {
    const tanya = (s: AppState, patch: Partial<AppState["people"][number]>): AppState => ({ ...s, people: s.people.map((p) => (p.id === "p-tanya" ? { ...p, ...patch } : p)) });
    // A live workflow that sends one starter message by itself when a move-in date is set.
    const trigger = { kind: "move_in_set" as const };
    const goals = [{ kind: "opted_out" as const, on: true }];
    const steps = [{ id: "s1", type: "send_email" as const, config: { snippet: "move-in-confirm", subject: "See you soon, {first_name}", body: "Hi {first_name}, see you soon." } }];
    const flow = (s: AppState): AppState => ({ ...s, workflows: [{ id: "wf-mi", orgId: s.org.id, name: "Move-in note", status: "live", trigger, goals, steps, published: { n: 1, at: NOW, trigger, goals, steps }, liveSince: NOW, createdAt: NOW, updatedAt: NOW }] });
    const run = (s: AppState) => tickFor(happenings(flow(s)), NOW, 1);
    const moveIn = (s: AppState) => run(s).toSend.filter((t) => t.workflowId === "wf-mi" && t.personId === "p-tanya");

    // All on: the move-in confirmation goes by itself.
    expect(moveIn(fresh())).toEqual([expect.objectContaining({ status: "queued", auto: true, template: "move-in-confirm" })]);
    // Drafts only: it waits for a person, and says why.
    expect(moveIn(tanya(fresh(), { autoMode: "drafts" }))).toEqual([expect.objectContaining({ status: "waiting", note: "Tanya is set to drafts only, so a person sends this one." })]);
    // Off: nothing at all, and the run says so.
    const off = run(tanya(fresh(), { autoMode: "off" }));
    expect(off.toSend.filter((t) => t.personId === "p-tanya")).toEqual([]);
    expect(off.workflowRuns.find((r) => r.workflowId === "wf-mi")!.log.some((e) => /automations are off for Tanya R\./.test(e.text))).toBe(true);

    // The team sent the same template by hand yesterday: the automation skips it.
    const s = fresh();
    const sent = { ...s, messages: [...s.messages, { id: "m-hand", orgId: s.org.id, personId: "p-tanya", channel: "email" as const, dir: "out" as const, at: at(NOW, -1), subject: "Move-in", body: "See you Thursday", template: "move-in-confirm", read: true, via: "sent" as const }] };
    expect(sentByHand(sent, "p-tanya", "email", NOW, { template: "move-in-confirm" })?.at).toBe(at(NOW, -1));
    expect(sentByHand(sent, "p-tanya", "email", at(NOW, 15), { template: "move-in-confirm" })).toBeUndefined();
    expect(sentByHand(sent, "p-tanya", "text", NOW, { template: "move-in-confirm" })).toBeUndefined();
    const after = run(sent);
    expect(after.toSend.filter((t) => t.personId === "p-tanya")).toEqual([]);
    expect(after.workflowRuns.find((r) => r.workflowId === "wf-mi")!.log.some((e) => /already got it from your team/.test(e.text))).toBe(true);

    const p = fresh().people.find((x) => x.id === "p-tanya")!;
    expect(autoBlock({ ...p, autoMode: "no_texts" }, "email")).toBeNull();
    expect(autoBlock({ ...p, autoMode: "no_texts" }, "text")).toMatch(/texts are off/);

    // The template's own switch: always a draft, or by hand only.
    const tpl = (s: AppState, mode: "draft" | "manual"): AppState => ({ ...s, settings: { ...s.settings, automations: { ...automationSettings(s), templates: { "move-in-confirm": mode } } } });
    expect(moveIn(tpl(fresh(), "draft"))).toEqual([expect.objectContaining({ status: "waiting", note: expect.stringMatching(/always be a draft/) })]);
    const manual = run(tpl(fresh(), "manual"));
    expect(manual.toSend.filter((t) => t.workflowId === "wf-mi")).toEqual([]);
    expect(manual.workflowRuns.find((r) => r.workflowId === "wf-mi")!.log.some((e) => /by hand only/.test(e.text))).toBe(true);
    // A draft a person sent from To send counts as sent by hand.
    const viaDraft = { ...fresh(), toSend: [{ id: "ts-x", orgId: "o", personId: "p-tanya", channel: "email" as const, body: "Hi", template: "move-in-confirm", status: "sent" as const, createdAt: at(NOW, -2), doneAt: at(NOW, -2), flags: [] }] };
    expect(sentByHand(viaDraft, "p-tanya", "email", NOW, { template: "move-in-confirm" })?.at).toBe(at(NOW, -2));
  });
});
