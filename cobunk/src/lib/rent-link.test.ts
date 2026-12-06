import { describe, expect, it } from "vitest";
import { rentLinkOk, rentLinkUrl } from "./rent-link";

describe("rentLinkUrl", () => {
  const link = "https://buy.stripe.com/test_abc123";

  it("adds the member's email and id to a Stripe Payment Link", () => {
    const u = new URL(rentLinkUrl(link, { email: "roy@example.test", memberId: "p-42_x" })!);
    expect(u.origin + u.pathname).toBe(link);
    expect(u.searchParams.get("prefilled_email")).toBe("roy@example.test");
    expect(u.searchParams.get("client_reference_id")).toBe("p-42_x");
  });

  it("leaves out what Stripe wouldn't take", () => {
    const u = new URL(rentLinkUrl(link, { email: "not an email", memberId: "has spaces!" })!);
    expect(u.searchParams.has("prefilled_email")).toBe(false);
    expect(u.searchParams.has("client_reference_id")).toBe(false);
  });

  it("keeps values the company already put in the link", () => {
    const u = new URL(rentLinkUrl(`${link}?prefilled_email=house%40example.test`, { email: "roy@example.test", memberId: "p1" })!);
    expect(u.searchParams.get("prefilled_email")).toBe("house@example.test");
    expect(u.searchParams.get("client_reference_id")).toBe("p1");
  });

  it("opens other pay links as they are", () => {
    expect(rentLinkUrl("https://pay.example.test/rent", { email: "roy@example.test", memberId: "p1" })).toBe("https://pay.example.test/rent");
  });

  it("has nothing to open without an https link", () => {
    expect(rentLinkUrl(undefined, {})).toBeNull();
    expect(rentLinkUrl("", {})).toBeNull();
    expect(rentLinkUrl("http://buy.stripe.com/x", {})).toBeNull();
    expect(rentLinkUrl("javascript:alert(1)", {})).toBeNull();
    expect(rentLinkOk("https://buy.stripe.com/x")).toBe(true);
  });
});
