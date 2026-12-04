import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import { inquiryMark, inquiryTaken, moveInBy, takeInquiries } from "./web-inquiry";
import { newInquiry, readInput } from "../../functions/src/webform";

const NOW = "2026-11-28T15:00:00.000Z";
const q = (id: string, x: Record<string, unknown>) => newInquiry(readInput({ orgId: "sunrise", name: "Kim Lee", email: `${id}@mail.test`, elapsed: 9000, ...x }), { id, now: NOW });

describe("website form messages", () => {
  it("put room seekers on the waitlist from the website, once", () => {
    const s = seed();
    const one = q("w1", { kind: "room", phone: "(555) 201-3344", moveIn: "Within 30 days", textOk: true, message: "Quiet house please." });
    const after = takeInquiries(s, [one], NOW);
    const person = after.people.find((p) => p.id === "p-web-w1")!;
    expect(person).toMatchObject({ name: "Kim Lee", email: "w1@mail.test", phone: "(555) 201-3344", textOk: true, roles: ["applicant"] });
    const pl = after.placements.find((p) => p.id === "pl-web-w1")!;
    expect(pl).toMatchObject({ personId: "p-web-w1", source: "website", status: "active" });
    expect(pl.fields.wantsBy).toBe(moveInBy("Within 30 days", NOW));
    const log = after.activities.find((a) => a.id === inquiryMark("w1"))!;
    expect(log.text).toMatch(/^Kim Lee applied\. Sent through the website form\. Move-in: Within 30 days\. OK to text\. “Quiet house please\.”$/);
    expect(after.activities.filter((a) => a.placementId === "pl-web-w1")).toHaveLength(1);
    expect(after.tasks.find((t) => t.id === "t-web-w1")).toMatchObject({ title: "Reply to Kim Lee (website form)", done: false, personId: "p-web-w1" });
    expect(inquiryTaken(after, "w1")).toBe(true);
    // A second team app, or the same message seen again, changes nothing.
    expect(takeInquiries(after, [one], NOW)).toBe(after);
  });

  it("add caseworkers, landlords and everyone else as people with a note", () => {
    const s = seed();
    const after = takeInquiries(s, [
      q("w2", { kind: "caseworker", name: "Ms. Ortiz", message: "I have two clients." }),
      q("w3", { kind: "landlord", name: "Sam Hill", city: "Fresno", moveIn: "Now" }),
      q("w4", { kind: "other", name: "Lee Park", message: "Do you hire?" }),
    ], NOW);
    expect(after.people.find((p) => p.id === "p-web-w2")).toMatchObject({ roles: ["caseworker"], textOk: false });
    expect(after.people.find((p) => p.id === "p-web-w3")).toMatchObject({ roles: ["owner_lead"], notes: expect.stringContaining("City: Fresno") });
    expect(after.people.find((p) => p.id === "p-web-w4")).toMatchObject({ roles: [], notes: expect.stringContaining("Do you hire?") });
    expect(after.placements.length).toBe(s.placements.length);
    expect(after.activities.find((a) => a.id === inquiryMark("w3"))!.text).toBe("Sam Hill is a landlord or homeowner. Sent through the website form. City: Fresno.");
    for (const id of ["w2", "w3", "w4"]) expect(inquiryTaken(after, id)).toBe(true);
    expect(after.tasks.find((t) => t.id === "t-web-w3")!.owner).toBe("Owner");
  });

  it("reuse someone already saved, and only ever add text consent they gave", () => {
    const s = seed();
    const known = s.people.find((p) => p.email)!;
    const after = takeInquiries(s, [q("w5", { kind: "caseworker", email: known.email, textOk: false })], NOW);
    expect(after.people.length).toBe(s.people.length);
    const p = after.people.find((x) => x.id === known.id)!;
    expect(p.roles).toContain("caseworker");
    expect(p.textOk).toBe(known.textOk);
    expect(after.activities.find((a) => a.id === inquiryMark("w5"))!.personId).toBe(known.id);
  });

  it("ignore messages for another company", () => {
    const s = seed();
    expect(takeInquiries(s, [{ ...q("w6", { kind: "other" }), orgId: "someone-else" }], NOW)).toBe(s);
  });

  it("puts a resident's application, whole, on the person it creates", () => {
    const s = seed();
    const application = {
      version: 1 as const,
      sections: [
        { title: "Personal Information", answers: [{ q: "First Name", a: "Marcus" }, { q: "Email Address", a: "marcus@mail.test" }] },
        {
          title: "Military & Health",
          answers: [
            { q: "Have you ever been diagnosed with any health problems?", a: "Yes" },
            { q: "If yes, list treatments received", a: "Outpatient counseling at Piedmont Medical, 2024; no medication." },
          ],
        },
      ],
    };
    const after = takeInquiries(s, [q("w7", { kind: "room", moveIn: "Within 30 days", application })], NOW);
    const person = after.people.find((p) => p.id === "p-web-w7")!;
    expect(person.roles).toEqual(["applicant"]);
    // The answers, as answers: every section, question and response in order, ready to show and filter.
    expect(person.application).toEqual({ at: NOW, sections: application.sections });
    // Not smeared into the free-text note as well.
    expect(person.notes).toBeUndefined();
    expect(after.activities.find((a) => a.id === inquiryMark("w7"))!.text).toMatch(/Application: 2 sections, 4 answers/);
    expect(after.tasks.find((t) => t.id === "t-web-w7")!.title).toBe("Reply to Kim Lee (website form)");
    expect(after.placements.find((p) => p.id === "pl-web-w7")!.source).toBe("website");
  });

  it("turn the move-in choice into a date to have a bed by", () => {
    expect(moveInBy("Just looking", NOW)).toBe("");
    expect(moveInBy("", NOW)).toBe("");
    expect(moveInBy("Now", NOW)).toMatch(/^2026-11-2[78]$/);
  });
});
