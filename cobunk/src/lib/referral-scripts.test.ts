import { describe, expect, it } from "vitest";
import {
  EMAIL_SCRIPTS,
  PHONE_SCRIPTS,
  REFERRAL_SEQUENCES,
  TEXT_SCRIPTS,
  scriptById,
  fillReferral,
  suggestedForAgency,
  unfilledReferralSlots,
  type ReferralContext,
  type ReferralScript,
} from "./referral-scripts";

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

const scriptText = (s: ReferralScript) =>
  [s.subject, s.body, ...(s.steps ?? []).map((st) => st.say), ...(s.qa ?? []).flatMap((qa) => [qa.q, qa.a]), ...(s.checklist ?? [])]
    .filter(Boolean)
    .join("\n");

describe("referral script placeholders", () => {
  it("gives every placeholder in every script a fill value", () => {
    for (const script of [...PHONE_SCRIPTS, ...EMAIL_SCRIPTS, ...TEXT_SCRIPTS]) {
      expect(unfilledReferralSlots(scriptText(script)), script.title).toEqual([]);
    }
  });

  it("reads the public agency opener as a sentence", () => {
    const open = fillReferral(PHONE_SCRIPTS.find((s) => s.id === "public-agency")!.steps![0].say, full);
    expect(open).toContain("we provide shared, room-based housing in Westgate for adults");
    expect(open).not.toContain("type of housing");
  });

  it("answers the VA criteria, capacity and cost questions as written", () => {
    const answers = (PHONE_SCRIPTS.find((s) => s.id === "va-qa")!.qa ?? []).map((qa) => fillReferral(qa.a, full)).join("\n");
    expect(answers).toContain("Our current criteria are available in writing on request.");
    expect(answers).toContain("Current capacity is 3 rooms (shared and private), and availability as of the date we confirm is current.");
    expect(answers).toContain("The room cost is our approved monthly rate, including utilities, Wi-Fi, and furnished rooms.");
  });

  it("names the meeting place once", () => {
    const line = fillReferral(PHONE_SCRIPTS.find((s) => s.id === "meeting-confirm")!.steps![0].say, full);
    expect(line).toContain("at 9 Birch Ln.");
    expect(line).not.toContain("at our home at");
  });

  it("reads the VA close instead of bare slot words", () => {
    const close = fillReferral(PHONE_SCRIPTS.find((s) => s.id === "va-caseworker")!.steps!.at(-1)!.say, full);
    expect(close).toContain("I will send our program overview to the right contact by the date we confirm.");
    expect(close).not.toMatch(/item to person\/channel/);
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

describe("the playbook order", () => {
  it("never promises no deposit in the intro email", () => {
    expect(fillReferral(EMAIL_SCRIPTS[0].body ?? "", full)).not.toMatch(/no deposit/i);
  });

  it("follows the weeks: call, then letter, email and fax, then a call, a visit and the bed email", () => {
    const plan = REFERRAL_SEQUENCES.find((s) => s.id === "first-contact")!;
    expect(plan.steps.map((s) => s.channel).slice(0, 6)).toEqual(["phone", "mail", "email", "fax", "phone", "visit"]);
    expect(plan.steps.map((s) => s.scriptId)).toContain("weekly-beds");
  });

  it("points every plan step at a script that exists", () => {
    for (const plan of REFERRAL_SEQUENCES) for (const step of plan.steps) expect(scriptById(step.scriptId), step.title).toBeDefined();
  });

  it("marks the letter and the fax as sent by hand, not from the Message center", () => {
    expect(scriptById("letter")?.delivery).toBe("mail");
    expect(scriptById("fax")?.delivery).toBe("fax");
  });

  it("asks for the mailing address and fax number on the Key Person call", () => {
    const list = scriptById("key-person")?.checklist?.join(" ") ?? "";
    expect(list).toMatch(/mailing address/i);
    expect(list).toMatch(/fax/i);
  });
});
