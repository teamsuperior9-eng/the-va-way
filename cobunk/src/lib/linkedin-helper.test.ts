// The CoBunk helper on LinkedIn, CoBunk's side: the person you clicked goes to the place, once, and Email 1 is
// logged with its follow-up.
import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import { addAgency } from "./ops-fill";
import { EMAIL_1, applyLinkedInEvent, findLinkedIn, liKey, linkedInContacts, linkedinConfig, saveLinkedInContact, type LiPerson } from "./linkedin-helper";
import type { AppState } from "./types";

const NOW = new Date("2026-11-29T15:00:00").toISOString();
const LATER = new Date("2026-11-29T17:00:00").toISOString();

const withPlace = (): { s: AppState; id: string } => {
  const r = addAgency({ ...seed(), activities: [], tasks: [] }, { name: "Baptist Health", kind: "health", contactRole: "Discharge planner" }, NOW);
  return { s: r.state, id: r.agencyId };
};
const lindsey: LiPerson = { url: "https://www.linkedin.com/in/lindsey-brown-msw/", name: "Lindsey Brown", firstName: "Lindsey", title: "Discharge Planner", workplace: "Baptist Health", headline: "Discharge Planner at Baptist Health", location: "Jacksonville, FL" };

describe("Email 1", () => {
  it("is the Launch Pack's first email for caseworkers, with its subject", () => {
    expect(EMAIL_1.subject).toBe("Housing Support Available — Let’s Connect");
    expect(EMAIL_1.body.startsWith("Hi [First Name], (if you know the first name)\nMy name is [Your Name]")).toBe(true);
    expect(EMAIL_1.body.endsWith("Warmly,\n[Your Name]\n[Phone] | [Website or Profile]")).toBe(true);
  });

  it("goes to the helper with the company's details and the places to save to", () => {
    const { s, id } = withPlace();
    const c = linkedinConfig(s);
    expect(c.template).toBe(EMAIL_1.body);
    expect(c.places).toContainEqual({ id, name: "Baptist Health" });
    expect(Object.keys(c.vars)).toEqual(["city", "contact", "website"]);
  });
});

describe("saving the person you clicked", () => {
  it("adds them as a caseworker at the place, with their title and LinkedIn profile", () => {
    const { s, id } = withPlace();
    const r = saveLinkedInContact(s, { person: lindsey, agencyId: id }, NOW);
    expect(r.outcome).toBe("added");
    const p = r.state.people.find((x) => x.id === r.personId)!;
    expect(p).toMatchObject({ name: "Lindsey Brown", title: "Discharge Planner", agencyId: id, company: "Baptist Health", linkedin: lindsey.url, roles: ["caseworker"] });
    expect(p.notes).toBe("LinkedIn: Discharge Planner at Baptist Health · Jacksonville, FL");
    expect(linkedInContacts(r.state, id).map((x) => x.name)).toEqual(["Lindsey Brown"]);
    expect(r.detail).toBe("Lindsey Brown, Discharge Planner, added to Baptist Health");
  });

  it("skips someone already there, by profile or by name at the same place", () => {
    const { s, id } = withPlace();
    const first = saveLinkedInContact(s, { person: lindsey, agencyId: id }, NOW);
    for (const again of [lindsey, { ...lindsey, url: "https://www.linkedin.com/in/LINDSEY-BROWN-MSW?trk=x" }, { ...lindsey, url: "https://www.linkedin.com/in/ACoAAB123/", name: "lindsey  brown" }]) {
      const r = saveLinkedInContact(first.state, { person: again, agencyId: id }, LATER);
      expect(r.outcome).toBe("already");
      expect(r.personId).toBe(first.personId);
      expect(r.state).toBe(first.state);
    }
    expect(findLinkedIn(first.state, { url: lindsey.url, name: "x" })?.id).toBe(first.personId);
  });

  it("asks for the place when it doesn't know it, and skips what it can't read", () => {
    const { s } = withPlace();
    expect(saveLinkedInContact(s, { person: lindsey }, NOW)).toMatchObject({ outcome: "skipped", state: s });
    expect(saveLinkedInContact(s, { person: lindsey }, NOW).detail).toMatch(/Pick the place/);
    expect(saveLinkedInContact(s, { person: { ...lindsey, url: "https://example.com/in/x/" }, agencyId: "ag-x" }, NOW).outcome).toBe("skipped");
    expect(liKey("https://www.linkedin.com/company/baptist/")).toBeNull();
  });
});

describe("Email 1 sent on LinkedIn", () => {
  it("is logged on them once, with an Email 2 follow-up 4 days on", () => {
    const { s, id } = withPlace();
    const r = applyLinkedInEvent(s, { id: "e1", site: "linkedin", kind: "message", person: lindsey, agencyId: id, text: "Hi Lindsey,\nMy name is Sam Lee…" }, NOW);
    expect(r.result.outcome).toBe("marked");
    expect(r.result.detail).toBe("Logged Email 1 to Lindsey Brown. A follow-up is set for 4 days from now.");
    const note = r.state.activities.find((a) => a.text.startsWith("Sent Email 1 on LinkedIn"));
    expect(note).toMatchObject({ personId: r.result.personId, agencyId: id });
    const t = r.state.tasks.find((x) => x.personId === r.result.personId)!;
    expect(t.title).toBe("Follow up with Lindsey: Email 2 if no answer to Email 1");
    expect(t.due).toBe("2026-12-03");
    const again = applyLinkedInEvent(r.state, { id: "e2", site: "linkedin", kind: "message", person: lindsey, agencyId: id, text: "x" }, NOW);
    expect(again.result.outcome).toBe("already");
    expect(again.state.tasks.length).toBe(r.state.tasks.length);
  });

  it("saves on a save event, and says why when it can't", () => {
    const { s, id } = withPlace();
    expect(applyLinkedInEvent(s, { id: "e1", site: "linkedin", kind: "save", person: lindsey, agencyId: id }, NOW).result).toMatchObject({ outcome: "saved" });
    expect(applyLinkedInEvent(s, { id: "e1", site: "linkedin", kind: "message", person: lindsey, text: "x" }, NOW).result.outcome).toBe("skipped");
  });
});
