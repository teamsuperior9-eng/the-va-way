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

  it("opens Today at the root of app.cobunk.com and leaves app pages alone", () => {
    expect(go("app.cobunk.com", "/")).toBe("/today");
    expect(go("app.cobunk.com", "/", "?a=1")).toBe("/today?a=1");
    expect(go("app.cobunk.com", "/my")).toBeNull();
  });

  it("leaves every other address alone", () => {
    expect(go("localhost", "/signin")).toBeNull();
    expect(go("localhost", "/")).toBeNull();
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
});
