import { describe, expect, it } from "vitest";
import { EMAIL_SCRIPTS, TEXT_SCRIPTS, fillReferral, suggestedForAgency, type ReferralContext } from "./referral-scripts";

const full: ReferralContext = {
  orgName: "Sunrise Co-Living",
  ownerName: "Alex",
  city: "Riverside",
  phone: "(555) 010-1000",
  email: "alex@sunrise.example",
  agencyName: "Westgate VA Medical Center",
  contactName: "Ms. Alvarez",
  area: "Westgate",
  property: "9 Birch Ln",
  date: "December 4, 2026",
  openBeds: 3,
  openShared: 2,
  openPrivate: 1,
};

const bare: ReferralContext = {
  orgName: "Sunrise Co-Living",
  ownerName: "Alex",
  city: "",
  phone: "",
  email: "",
  openBeds: 0,
  openShared: 0,
  openPrivate: 0,
};

describe("referral email and text scripts", () => {
  for (const [name, ctx] of [["a full contact", full], ["a contact with no saved details", bare]] as const) {
    it(`leaves no bracket placeholders for ${name}`, () => {
      for (const script of [...EMAIL_SCRIPTS, ...TEXT_SCRIPTS]) {
        const subject = script.subject ? fillReferral(script.subject, ctx) : "";
        const body = fillReferral(script.body ?? "", ctx);
        expect(`${subject}\n${body}`, script.title).not.toMatch(/\[[^\]]+\]/);
      }
    });
  }

  it("greets an honorific by the surname and removes an empty signature pipe", () => {
    const body = fillReferral(EMAIL_SCRIPTS[0].body ?? "", full);
    expect(body.startsWith("Hi Ms. Alvarez,")).toBe(true);
    expect(body).not.toContain(" | \n");
  });

  it("writes the room text without a count placeholder", () => {
    const room = TEXT_SCRIPTS.find((s) => s.id === "text-room")!;
    expect(fillReferral(room.body ?? "", full)).toContain("we have rooms at 9 Birch Ln");
  });
});

type Suggested = Parameters<typeof suggestedForAgency>[0];
const agency = (over: Partial<Suggested> = {}): Suggested => ({ call: "not_called", providerList: "not_asked", ...over });

describe("suggestedForAgency", () => {
  it("opens the VA / government script for VA and government agencies", () => {
    expect(suggestedForAgency(agency({ kind: "government", name: "VA Homeless Programs" })).phone).toBe("va-caseworker");
    expect(suggestedForAgency(agency({ kind: "government", name: "County Social Services" })).phone).toBe("va-caseworker");
    expect(suggestedForAgency(agency({ kind: "nonprofit", name: "Hope Street SSVF" })).phone).toBe("va-caseworker");
  });

  it("opens the hospital script for a health organization or a discharge planner", () => {
    expect(suggestedForAgency(agency({ kind: "health", name: "St. Luke Hospital" })).phone).toBe("hospital");
    expect(suggestedForAgency(agency({ kind: "government", name: "County Hospital", contactRole: "Discharge planning" })).phone).toBe("hospital");
  });

  it("opens the public agency script for shelters, reentry and public defenders", () => {
    expect(suggestedForAgency(agency({ kind: "nonprofit", name: "Harbor House Family Shelter" })).phone).toBe("public-agency");
    expect(suggestedForAgency(agency({ kind: "government", name: "County Re-entry Office" })).phone).toBe("public-agency");
    expect(suggestedForAgency(agency({ kind: "government", name: "Public Defender's Office" })).phone).toBe("public-agency");
  });

  it("falls back to the key person call when the organization type says nothing", () => {
    expect(suggestedForAgency(agency({ kind: "jobs", name: "Westgate Workforce Center" })).phone).toBe("key-person");
    expect(suggestedForAgency(agency()).phone).toBe("key-person");
  });

  it("keeps the next action ahead of the organization type", () => {
    expect(suggestedForAgency(agency({ kind: "government", name: "VA", call: "partner", providerList: "approved" })).phone).toBe("weekly-check-in");
    expect(suggestedForAgency(agency({ kind: "health", name: "Hospital", call: "meeting" })).phone).toBe("meeting-confirm");
    expect(suggestedForAgency(agency({ kind: "government", name: "VA", call: "call_back" })).phone).toBe("follow-up-call");
    expect(suggestedForAgency(agency({ kind: "nonprofit", name: "Shelter", call: "talked" })).phone).toBe("follow-up-call");
  });
});
