import { describe, expect, it } from "vitest";
import { gateEmail, holdReason, normalizeEmail } from "./email-verify";

describe("normalizeEmail", () => {
  it("keeps the bare mailbox and lowercases it", () => {
    expect(normalizeEmail("  Ana@Example.COM ")).toBe("ana@example.com");
    expect(normalizeEmail("Ana <ana+referral@example.com>")).toBe("ana+referral@example.com");
    expect(normalizeEmail("mailto:ana@example.com.")).toBe("ana@example.com");
  });

  it("rejects addresses that cannot be mailboxes", () => {
    expect(normalizeEmail("ana")).toBe("");
    expect(normalizeEmail("@example.com")).toBe("");
    expect(normalizeEmail("ana@")).toBe("");
    expect(normalizeEmail("ana..lee@example.com")).toBe("");
    expect(normalizeEmail("ana@example")).toBe("");
    expect(normalizeEmail("ana lee@example.com")).toBe("");
    expect(normalizeEmail(123)).toBe("");
  });
});

describe("gateEmail", () => {
  it("blocks invalid addresses", () => {
    expect(gateEmail({ verdict: "invalid" })).toMatchObject({ action: "block" });
  });

  it("holds catch-all and unknown addresses", () => {
    expect(gateEmail({ verdict: "catch_all" })).toMatchObject({ action: "hold" });
    expect(gateEmail({ verdict: "unknown" })).toMatchObject({ action: "hold" });
  });

  it("allows valid, MX-unverified and unchecked addresses", () => {
    expect(gateEmail({ verdict: "valid" })).toEqual({ action: "allow" });
    expect(gateEmail({ verdict: "unverified" })).toEqual({ action: "allow" });
    expect(gateEmail(undefined)).toEqual({ action: "allow" });
  });

  it("labels blocked and held messages for automations", () => {
    expect(holdReason("bad@example.com", gateEmail({ verdict: "invalid" }))).toMatch(/^Blocked: bad@example\.com /);
    expect(holdReason("maybe@example.com", gateEmail({ verdict: "unknown" }))).toMatch(/^Held: maybe@example\.com /);
  });
});
