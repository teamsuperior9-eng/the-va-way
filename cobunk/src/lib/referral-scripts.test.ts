import { describe, expect, it } from "vitest";
import { EMAIL_SCRIPTS, TEXT_SCRIPTS, fillReferral, type ReferralContext } from "./referral-scripts";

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
