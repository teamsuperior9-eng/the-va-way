import { describe, expect, it } from "vitest";
import { answerSnippet, searchApplication } from "./application-search";
import type { PersonApplication } from "./types";

const at = "2026-12-04T23:00:58.305Z";
const app: PersonApplication = {
  at,
  sections: [
    {
      title: "Personal Information",
      answers: [
        { q: "First Name", a: "Marcus" },
        { q: "Birth Place", a: "Gastonia, NC" },
      ],
    },
    {
      title: "Military & Health",
      answers: [
        { q: "Have you ever been diagnosed with any health problems?", a: "Yes" },
        {
          q: "If yes, list treatments received",
          a: "High blood pressure, managed with medication since 2019. Outpatient counseling at Piedmont Medical for about eight months in 2024. I finished that program in November and have not needed it since.",
        },
        { q: "Do you have any food or drug allergies?", a: "Penicillin" },
      ],
    },
  ],
};

describe("searchApplication", () => {
  it("finds an applicant by a word in an answer, wherever it is", () => {
    const m = searchApplication(app, "piedmont medical");
    expect(m.count).toBe(1);
    expect(m.hits[0]).toMatchObject({ section: "Military & Health", q: "If yes, list treatments received" });
    expect(m.hits[0].snippet).toContain("Piedmont Medical");
  });

  it("ignores case and finds short answers too", () => {
    expect(searchApplication(app, "PENICILLIN").count).toBe(1);
    expect(searchApplication(app, "gastonia").hits[0].q).toBe("Birth Place");
  });

  it("finds an answer by its question as well", () => {
    const m = searchApplication(app, "allergies");
    expect(m.count).toBe(1);
    expect(m.hits[0].a).toBe("Penicillin");
  });

  it("keeps the application's order and counts every match", () => {
    const m = searchApplication(app, "yes", { max: 1 });
    expect(m.count).toBe(2); // counts every match even when only the first couple are shown
    expect(m.hits).toHaveLength(1);
  });

  it("matches nothing without an application, or without a query", () => {
    expect(searchApplication(undefined, "marcus")).toEqual({ hits: [], count: 0 });
    expect(searchApplication(app, "   ")).toEqual({ hits: [], count: 0 });
    expect(searchApplication(app, "zebra")).toEqual({ hits: [], count: 0 });
  });
});

describe("answerSnippet", () => {
  it("leaves short answers whole", () => {
    expect(answerSnippet("Penicillin", "penicillin")).toBe("Penicillin");
  });

  it("cuts a long answer around the match, with ellipses", () => {
    const long = `${"a ".repeat(120)}needle in the hay${" b".repeat(120)}`;
    const s = answerSnippet(long, "needle", 80);
    expect(s).toContain("needle in the hay");
    expect(s.startsWith("…")).toBe(true);
    expect(s.endsWith("…")).toBe(true);
    expect(s.length).toBeLessThanOrEqual(82);
  });

  it("flattens line breaks so a row stays one block", () => {
    expect(answerSnippet("one\n\ntwo", "two")).toBe("one two");
  });
});
