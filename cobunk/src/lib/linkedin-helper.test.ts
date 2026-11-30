// The CoBunk helper on LinkedIn, CoBunk's side: the person you clicked goes to the place, once. LinkedIn is only
// for finding them: Email 1 goes by email or text from Message center.
import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import { addAgency } from "./ops-fill";
import { EMAIL_1, EMAIL_1_KEY, applyLinkedInEvent, findLinkedIn, liKey, linkedInContacts, linkedinConfig, saveLinkedInContact, type LiPerson } from "./linkedin-helper";
import { snippetOf } from "./message-library";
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

  it("is Message center's Email 1 template, word for word", () => {
    expect(snippetOf(EMAIL_1_KEY)).toMatchObject({ channel: "email", subject: EMAIL_1.subject, body: EMAIL_1.body });
  });

  it("never goes to the helper: it gets only the places to save to", () => {
    const { s, id } = withPlace();
    const c = linkedinConfig(s);
    expect(Object.keys(c)).toEqual(["places"]);
    expect(c.places).toContainEqual({ id, name: "Baptist Health" });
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

describe("events from the helper", () => {
  it("an older helper's \"I sent it on LinkedIn\" only saves the person, and logs nothing", () => {
    const { s, id } = withPlace();
    const r = applyLinkedInEvent(s, { id: "e1", site: "linkedin", kind: "message", person: lindsey, agencyId: id, text: "Hi Lindsey, my name is Sam Lee…" }, NOW);
    expect(r.result.outcome).toBe("saved");
    expect(r.result.detail).toMatch(/doesn't message on LinkedIn: send Email 1 by email or text from Message center, or call\.$/);
    expect(r.state.activities.some((a) => /on LinkedIn/.test(a.text))).toBe(false);
    expect(r.state.tasks.length).toBe(s.tasks.length);
  });

  it("saves on a save event, and says why when it can't", () => {
    const { s, id } = withPlace();
    expect(applyLinkedInEvent(s, { id: "e1", site: "linkedin", kind: "save", person: lindsey, agencyId: id }, NOW).result).toMatchObject({ outcome: "saved" });
    expect(applyLinkedInEvent(s, { id: "e1", site: "linkedin", kind: "message", person: lindsey, text: "x" }, NOW).result.outcome).toBe("skipped");
  });
});
