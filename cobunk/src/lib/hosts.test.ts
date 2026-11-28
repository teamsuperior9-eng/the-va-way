import { describe, expect, it } from "vitest";
import { APP_HOST, SITE_HOSTS, hostRedirect, hostScript } from "./hosts";

const go = (host: string, path: string, rest = "") => hostRedirect(host, path, rest, SITE_HOSTS, APP_HOST);

describe("hostRedirect", () => {
  it("keeps the public home page on cobunk.com", () => {
    expect(go("cobunk.com", "/")).toBeNull();
    expect(go("www.cobunk.com", "/")).toBeNull();
  });

  it("sends app pages on cobunk.com to app.cobunk.com, keeping the query and hash", () => {
    expect(go("cobunk.com", "/signin")).toBe("https://app.cobunk.com/signin");
    expect(go("cobunk.com", "/sign/abc123", "?view=team")).toBe("https://app.cobunk.com/sign/abc123?view=team");
    expect(go("COBUNK.COM", "/today", "#x")).toBe("https://app.cobunk.com/today#x");
  });

  it("keeps the privacy policy, terms and website forms on cobunk.com", () => {
    expect(go("cobunk.com", "/privacy")).toBeNull();
    expect(go("cobunk.com", "/terms/")).toBeNull();
    expect(go("www.cobunk.com", "/form/fortwell-a1b2", "?accent=%231d4634")).toBeNull();
    expect(go("cobunk.com", "/form")).toBeNull();
    // Only those paths: look-alikes still belong to the app.
    expect(go("cobunk.com", "/privacy-settings")).toBe("https://app.cobunk.com/privacy-settings");
    expect(go("cobunk.com", "/formulas")).toBe("https://app.cobunk.com/formulas");
    expect(go("cobunk.com", "/settings/terms")).toBe("https://app.cobunk.com/settings/terms");
  });

  it("sends public pages opened on app.cobunk.com to cobunk.com", () => {
    expect(go("app.cobunk.com", "/privacy")).toBe("https://cobunk.com/privacy");
    expect(go("app.cobunk.com", "/terms", "#refunds")).toBe("https://cobunk.com/terms#refunds");
    expect(go("app.cobunk.com", "/form/fortwell-a1b2", "?bg=%23f5efe4")).toBe("https://cobunk.com/form/fortwell-a1b2?bg=%23f5efe4");
  });

  it("opens Today at the root of app.cobunk.com and leaves app pages alone", () => {
    expect(go("app.cobunk.com", "/")).toBe("/today");
    expect(go("app.cobunk.com", "/", "?a=1")).toBe("/today?a=1");
    expect(go("app.cobunk.com", "/my")).toBeNull();
  });

  it("leaves every other address alone", () => {
    expect(go("localhost", "/signin")).toBeNull();
    expect(go("localhost", "/")).toBeNull();
    expect(go("localhost", "/form/sunrise")).toBeNull();
    expect(go("cobunk-app.web.app", "/today")).toBeNull();
    expect(go("notcobunk.com", "/today")).toBeNull();
  });
});

describe("hostScript", () => {
  it("is plain JavaScript that runs on its own", () => {
    const calls: string[] = [];
    const location = { hostname: "cobunk.com", pathname: "/signin", search: "", hash: "", replace: (u: string) => calls.push(u) };
    new Function("location", hostScript())(location);
    expect(calls).toEqual(["https://app.cobunk.com/signin"]);
  });

  it("leaves the website form where it is, so the iframe on a company's site keeps working", () => {
    const calls: string[] = [];
    const location = { hostname: "cobunk.com", pathname: "/form/fortwell-a1b2", search: "?accent=%231d4634", hash: "", replace: (u: string) => calls.push(u) };
    new Function("location", hostScript())(location);
    expect(calls).toEqual([]);
  });
});
