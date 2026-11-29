// The CoBunk helper's server: keys and codes are kept only as SHA-256 hashes, the Bearer header,
// rate limits, the business's time zone and what a report may carry.
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { seed } from "../../src/lib/seed";
import { CODE_ALPHABET, okKey, readCode } from "../../src/lib/helper-core";
import { RATES, bearer, businessZone, newCode, newKey, rateOf, rateWindow, readReport, sha256 } from "./helper-fn";

describe("pairing hashes", () => {
  it("makes a 32-byte key and stores only its SHA-256", () => {
    const key = newKey();
    expect(Buffer.from(key, "base64url")).toHaveLength(32);
    expect(okKey(key)).toBe(true);
    const h = sha256(key);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(h).toBe(createHash("sha256").update(key).digest("hex"));
    expect(h).not.toContain(key);
    expect(newKey()).not.toBe(key);
  });

  it("makes codes that read back, and hashes them the same way", () => {
    const code = newCode();
    expect(code).toHaveLength(8);
    for (const c of code) expect(CODE_ALPHABET).toContain(c);
    expect(readCode(`${code.slice(0, 4).toLowerCase()}-${code.slice(4)}`)).toBe(code);
    expect(sha256(readCode(code)!)).toBe(sha256(code));
  });
});

describe("the Bearer header", () => {
  it("takes only a well-formed key", () => {
    const key = newKey();
    expect(bearer(`Bearer ${key}`)).toBe(key);
    expect(bearer(`bearer ${key}`)).toBeNull();
    expect(bearer("Bearer short")).toBeNull();
    expect(bearer(`Bearer ${key}!`)).toBeNull();
    expect(bearer(undefined)).toBeNull();
  });
});

describe("rate limits", () => {
  it("counts pairing apart from the menu and the rest, in 10-minute windows", () => {
    expect(rateOf("pair")).toBe(RATES.pair);
    expect(rateOf("post-action")).toBe(120);
    expect(rateOf("next")).toBe(600);
    expect(rateWindow(new Date("2026-11-30T15:00:00Z"))).toBe(rateWindow(new Date("2026-11-30T15:09:59Z")));
    expect(rateWindow(new Date("2026-11-30T15:00:00Z"))).not.toBe(rateWindow(new Date("2026-11-30T15:10:00Z")));
  });
});

describe("the business's time zone", () => {
  it("comes from the company profile's state", () => {
    const s = seed();
    expect(businessZone({ ...s, settings: { ...s.settings, profile: { ...s.settings.profile, state: "ca" } } })).toBe("America/Los_Angeles");
    expect(businessZone({ ...s, settings: { ...s.settings, profile: { ...s.settings.profile, state: "TX" } } })).toBe("America/Chicago");
    expect(businessZone({ ...s, settings: { ...s.settings, profile: { ...s.settings.profile, state: "" } } })).toBe("America/New_York");
  });
});

describe("a report", () => {
  it("keeps what the helper read, small, and says maybe-sent only when it says so", () => {
    const r = readReport({ jobId: "j1", outcome: "posted", detail: "x".repeat(900), result: { postUrl: "https://www.facebook.com/groups/1/posts/2/" }, maybeSent: "yes" });
    expect(r).toMatchObject({ jobId: "j1", outcome: "posted", maybeSent: false, result: { postUrl: "https://www.facebook.com/groups/1/posts/2/" } });
    expect(r.detail).toHaveLength(500);
    expect(readReport({ jobId: "j1", outcome: "read", result: { big: "x".repeat(130_000) } }).result).toBeUndefined();
    expect(readReport({}).outcome).toBe("failed");
  });
});
