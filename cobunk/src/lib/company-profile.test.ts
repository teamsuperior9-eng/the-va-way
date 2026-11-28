import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import { addressOf, companyBinding, companyValues, profileMissing, profileOf, profileProblem, setProfile } from "./company-profile";
import { SNIPPETS, fillSnippet } from "./starter-library";

const base = () => seed();

describe("the company profile", () => {
  it("falls back to the company record and older settings", () => {
    const s = base();
    s.settings.outreach.mailingAddress = "12 Main St, Greenville, SC 29601";
    const p = profileOf(s);
    expect(p.displayName).toBe(s.org.name);
    expect(p.legalName).toBe(s.org.name);
    expect(p.signerName).toBe(s.org.ownerName);
    expect(p.address).toBe("12 Main St, Greenville, SC 29601");
    expect(p.accent).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it("formats the address for one line and for a letterhead", () => {
    expect(addressOf({ street: "400 Oak Ave", unit: "Suite 2", city: "Columbia", state: "SC", zip: "29201" })).toEqual({ lines: ["400 Oak Ave, Suite 2", "Columbia, SC 29201"], one: "400 Oak Ave, Suite 2, Columbia, SC 29201" });
    expect(addressOf({ city: "Columbia" }).one).toBe("Columbia");
  });

  it("saves, trims, and mirrors the address and links into the older settings", () => {
    const s = setProfile(base(), { legalName: "  Sunrise Co-Living LLC ", street: "400 Oak Ave", city: "Columbia", state: "sc", zip: "29201", phone: "(803) 555-0142", payLink: "https://pay.example.test/x", email: "" });
    expect(s.settings.profile).toEqual({ legalName: "Sunrise Co-Living LLC", street: "400 Oak Ave", city: "Columbia", state: "SC", zip: "29201", phone: "(803) 555-0142", payLink: "https://pay.example.test/x" });
    expect(s.settings.outreach.mailingAddress).toBe("400 Oak Ave, Columbia, SC 29201");
    if (s.settings.automations) expect(s.settings.automations.details?.pay_link).toBe("https://pay.example.test/x");
    expect(companyBinding(s, "company.legalName")).toBe("Sunrise Co-Living LLC");
    expect(companyBinding(s, "company.address")).toBe("400 Oak Ave, Columbia, SC 29201");
  });

  it("fills CoBunk's messages from the profile", () => {
    const s = setProfile(base(), { displayName: "Sunrise Co-Living", phone: "(803) 555-0142", signerName: "Ana Ruiz" });
    const out = fillSnippet(SNIPPETS.find((x) => x.key === "late-rent")!, companyValues(s));
    expect(out.body).toContain("call (803) 555-0142 today");
    expect(out.body).toContain("Ana Ruiz, Sunrise Co-Living");
  });

  it("turns back what doesn't look right", () => {
    expect(profileProblem({ email: "hello" })).toMatch(/email/);
    expect(profileProblem({ state: "South Carolina" })).toMatch(/two-letter/);
    expect(profileProblem({ zip: "2920" })).toMatch(/ZIP/);
    expect(profileProblem({ payLink: "pay.example.test" })).toMatch(/https/);
    expect(profileProblem({ logo: { dataUrl: "data:image/svg+xml;base64,AAA", width: 1, height: 1 } })).toMatch(/logo/);
    expect(profileProblem({ email: "hello@sunrise.test", state: "SC", zip: "29201", phone: "803-555-0142", website: "sunrise.test" })).toBeNull();
  });

  it("says what's missing", () => {
    expect(profileMissing(base())).toEqual(expect.arrayContaining(["logo", "address", "who signs"]));
  });
});
