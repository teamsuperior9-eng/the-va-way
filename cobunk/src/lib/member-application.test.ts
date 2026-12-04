import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import { APPLICATION_STEP, answerRows, applicationTaken, applicationUrl, applyLink, offerableHouses, takeApplications } from "./member-application";
import { peopleRows } from "./message-center";
import { snippetOf } from "./message-library";
import { BLANK_ANSWERS, type ApplicationDoc } from "../../functions/src/member-application";

const NOW = "2026-11-29T15:00:00.000Z";
const doc = (x: Partial<ApplicationDoc> = {}, a: Partial<ApplicationDoc["answers"]> = {}): ApplicationDoc => ({
  id: "a1", orgId: "sunrise", houseId: "birch", propertyName: "Birch", propertyAddress: "Birch, Riverside", caseworker: null, textOk: false, createdAt: NOW,
  ...x,
  answers: { ...BLANK_ANSWERS, fullName: "Kim Lee", phone: "(951) 555-0101", email: "kim@example.com", pets: "no", employed: "yes", employedWhere: "Acme", ack: true, signature: "Kim Lee", signedOn: "2026-11-29", ...a },
});

describe("taking in a Member Application", () => {
  it("adds a contact and a placement at the Application step, with the answers and the box ticked", () => {
    const s = takeApplications(seed(), [doc()], NOW);
    const pl = s.placements.find((p) => p.id === "pl-app-a1")!;
    const person = s.people.find((p) => p.id === pl.personId)!;
    expect(person).toMatchObject({ name: "Kim Lee", email: "kim@example.com", roles: ["applicant"] });
    expect(pl).toMatchObject({ source: "website", houseId: "birch", step: APPLICATION_STEP, checks: { applied: true } });
    expect(pl.application?.answers.employedWhere).toBe("Acme");
    expect(applicationTaken(s, "a1")).toBe(true);
    expect(s.tasks.some((t) => t.id === "t-app-a1" && /Review Kim Lee's Member Application/.test(t.title))).toBe(true);
    expect(s.tasks.some((t) => t.id === "t-appsign-a1")).toBe(false);
  });

  it("shows it in Message center › Conversations as a new message", () => {
    const s = takeApplications(seed(), [doc()], NOW);
    const row = peopleRows(s, NOW).find((r) => r.person.name === "Kim Lee")!;
    expect(row.needs).toBe(true);
    expect(row.last?.subject).toBe("Member Application");
  });

  it("is taken once, even if two team apps see it", () => {
    const once = takeApplications(seed(), [doc()], NOW);
    const twice = takeApplications(once, [doc()], NOW);
    expect(twice.placements.length).toBe(once.placements.length);
    expect(twice.messages.length).toBe(once.messages.length);
  });

  it("reuses a saved contact with the same phone or email", () => {
    const s0 = seed();
    const known = s0.people.find((p) => p.phone && p.roles.includes("applicant"));
    if (!known) return;
    const s = takeApplications(s0, [doc({}, { phone: known.phone!, email: "" })], NOW);
    expect(s.people.length).toBe(s0.people.length);
  });

  it("links the caseworker who filled it in, and asks for the client's signature when it came unsigned", () => {
    const s = takeApplications(seed(), [doc({ caseworker: { name: "Dana Ruiz", organization: "County VA", email: "dana@county.gov", phone: "" } }, { ack: false, signature: "", signedOn: "" })], NOW);
    const pl = s.placements.find((p) => p.id === "pl-app-a1")!;
    const cw = s.people.find((p) => p.id === pl.caseworkerId)!;
    expect(cw).toMatchObject({ name: "Dana Ruiz", roles: ["caseworker"], company: "County VA" });
    expect(pl.source).toBe("referral");
    expect(s.tasks.some((t) => t.id === "t-appsign-a1")).toBe(true);
    // The message comes from the caseworker, who filled it in.
    expect(s.messages.find((m) => m.id === "m-app-a1")?.personId).toBe(cw.id);
    // The same caseworker next time is the same contact.
    const again = takeApplications(s, [doc({ id: "a2", caseworker: { name: "Dana Ruiz", organization: "", email: "DANA@county.gov", phone: "" } }, { fullName: "Sam Fox", phone: "(951) 555-0199", email: "" })], NOW);
    expect(again.people.filter((p) => p.name === "Dana Ruiz").length).toBe(1);
  });

  it("ignores other companies' applications", () => {
    const s0 = seed();
    expect(takeApplications(s0, [doc({ orgId: "someone-else" })], NOW)).toBe(s0);
  });

  it("lists the answers in the application's own order and words", () => {
    const s = takeApplications(seed(), [doc()], NOW);
    const rows = answerRows(s.placements.find((p) => p.id === "pl-app-a1")!.application!);
    expect(rows[0]).toMatchObject({ label: "Full Name:", value: "Kim Lee" });
    expect(rows.find((r) => r.key === "employed")?.value).toBe("Yes");
    expect(rows.at(-1)?.label).toBe("Date");
  });
});

describe("the link", () => {
  it("is offered for houses being launched or open", () => {
    const ids = offerableHouses(seed()).map((h) => h.id);
    expect(ids).toContain("birch");
    expect(ids).toContain("pine");
    expect(ids).not.toContain("aspen");
  });

  it("is what documents give as the link to apply, unless the company set its own", () => {
    const s = seed();
    expect(applyLink(s, "https://cobunk.com")).toBe(`https://cobunk.com/apply/${s.org.id}`);
    const own = { ...s, settings: { ...s.settings, profile: { ...s.settings.profile, applicationLink: "https://apply.sunrise-homes.org" } } };
    expect(applyLink(own as typeof s, "https://cobunk.com")).toBe("https://apply.sunrise-homes.org");
  });

  it("can carry one house", () => {
    expect(applicationUrl("https://cobunk.com", "sunrise")).toBe("https://cobunk.com/apply/sunrise");
    expect(applicationUrl("https://cobunk.com", "sunrise", "birch")).toBe("https://cobunk.com/apply/sunrise?h=birch");
  });

  it("has templates to send it, in the message library", () => {
    for (const k of ["member-application", "member-application-text", "member-application-caseworker"]) expect(snippetOf(k)?.body).toContain("{application_link}");
  });
});
