import { describe, expect, it } from "vitest";
import { backTarget, inAppPathFor } from "./native-app";

describe("links that open the member app", () => {
  it("opens member screens as they are", () => {
    expect(inAppPathFor("https://app.cobunk.com/my")).toBe("/my");
    expect(inAppPathFor("https://app.cobunk.com/my/rent?paid=cs_1")).toBe("/my/rent?paid=cs_1");
    expect(inAppPathFor("https://app.cobunk.com/my/repairs/")).toBe("/my/repairs");
  });

  it("moves a pay or signing link's token into the query", () => {
    expect(inAppPathFor("https://app.cobunk.com/pay/abcdef123456")).toBe("/pay?token=abcdef123456");
    expect(inAppPathFor("https://app.cobunk.com/pay/abcdef123456?paid=cancelled")).toBe("/pay?token=abcdef123456&paid=cancelled");
    expect(inAppPathFor("https://app.cobunk.com/sign/abcdef123456?packet=t2.t3")).toBe("/sign?token=abcdef123456&packet=t2.t3");
  });

  it("comes back from Stripe through the app's own scheme", () => {
    expect(inAppPathFor("com.cobunk.member://open?to=%2Fmy%2Frent%3Fpaid%3Dcs_9")).toBe("/my/rent?paid=cs_9");
    expect(inAppPathFor("com.cobunk.member://open?to=https%3A%2F%2Fevil.example")).toBe("/my");
    expect(inAppPathFor("com.cobunk.member://anything")).toBe("/my");
    expect(inAppPathFor("com.cobunk.member://open?to=%2Fmy%2Frent%3Fcard%3Dcs_2")).toBe("/my/rent?card=cs_2");
  });

  it("leaves other sites and the team's pages alone", () => {
    expect(inAppPathFor("https://evil.example/my")).toBeNull();
    expect(inAppPathFor("https://app.cobunk.com/today")).toBeNull();
    expect(inAppPathFor("https://app.cobunk.com/pay/x")).toBeNull();
    expect(inAppPathFor("not a url")).toBeNull();
    expect(inAppPathFor("https://app.cobunk.com/signin")).toBe("/signin");
  });

  it("only goes back to member pages after paying", () => {
    const q = (s: string) => new URLSearchParams(s);
    expect(backTarget("/my/rent", q("paid=cs_1"))).toBe("/my/rent?paid=cs_1");
    expect(backTarget("/my/rent", q("card=cancelled&other=x"))).toBe("/my/rent?card=cancelled");
    expect(backTarget("//evil.example", q(""))).toBe("/my");
    expect(backTarget("/today", q("paid=x"))).toBe("/my?paid=x");
    expect(backTarget(null, q("paid=<script>"))).toBe("/my");
  });
});

describe("links in the partner app", () => {
  const go = (url: string) => inAppPathFor(url, "partner");

  it("opens partner screens, and a client's page by its id", () => {
    expect(go("https://app.cobunk.com/partner")).toBe("/partner");
    expect(go("https://app.cobunk.com/partner/refer?h=house-1")).toBe("/partner/refer?h=house-1");
    expect(go("https://app.cobunk.com/partner/clients")).toBe("/partner/clients");
    expect(go("https://app.cobunk.com/partner/clients/pl-abc123")).toBe("/partner/client?id=pl-abc123");
    expect(go("https://app.cobunk.com/partner/clients/abc")).toBe("/partner/client?id=abc");
  });

  it("keeps pay and signing links, and its own scheme opens Home", () => {
    expect(go("https://app.cobunk.com/pay/abcdef123456")).toBe("/pay?token=abcdef123456");
    expect(go("https://app.cobunk.com/sign/abcdef123456")).toBe("/sign?token=abcdef123456");
    expect(go("com.cobunk.partner://open?to=%2Fmy")).toBe("/partner");
    expect(go("https://app.cobunk.com/pay?token=abcdef123456")).toBe("/pay?token=abcdef123456");
    expect(inAppPathFor("https://app.cobunk.com/sign?token=abcdef123456&copy=1", "member")).toBe("/sign?token=abcdef123456&copy=1");
    expect(go("https://app.cobunk.com/pay?token=x")).toBeNull();
  });

  it("leaves the member screens and the other app's scheme alone", () => {
    expect(go("https://app.cobunk.com/my/rent")).toBeNull();
    expect(go("com.cobunk.member://open?to=%2Fmy")).toBeNull();
    expect(go("https://app.cobunk.com/apply/org-1")).toBeNull();
    expect(inAppPathFor("https://app.cobunk.com/partner", "member")).toBeNull();
    expect(inAppPathFor("https://app.cobunk.com/partner/clients/abc", "member")).toBeNull();
  });
});
