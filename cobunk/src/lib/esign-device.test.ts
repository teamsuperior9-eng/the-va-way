import { describe, expect, it } from "vitest";
import { deviceLabel } from "./esign-types";
import { auditLines } from "./esign-pdf";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36";
const EDGE = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0";

describe("where a signer signed from", () => {
  it("names the browser and device, then the address", () => {
    expect(deviceLabel({ ip: "203.0.113.7", ua: IPHONE })).toBe("Safari on iPhone, IP 203.0.113.7");
    expect(deviceLabel({ ip: "198.51.100.2", ua: ANDROID })).toBe("Chrome on Android, IP 198.51.100.2");
    expect(deviceLabel({ ip: "192.0.2.1", ua: EDGE })).toBe("Edge on Windows, IP 192.0.2.1");
    expect(deviceLabel({ ip: "", ua: "curl/8" })).toBe("Unknown browser");
  });

  it("goes on the audit certificate", () => {
    const lines = auditLines({
      id: "d1", title: "Agreement", orgName: "Sunrise Homes", sha: "a".repeat(64), sentAt: "2030-01-01T10:00:00.000Z", fields: [], events: [],
      signers: [{ id: "s1", role: "member", name: "Dana Reyes", order: 1, token: "t", status: "signed", signedAt: "2030-01-02T10:00:00.000Z", method: "typed", devices: { signed: { ip: "203.0.113.7", ua: IPHONE } } }],
    });
    expect(lines.find((l) => l.includes("Signed:"))).toMatch(/from Safari on iPhone, IP 203\.0\.113\.7$/);
  });
});
