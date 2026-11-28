import { describe, expect, it } from "vitest";
import {
  ALL_US_ZONES, CALL_DAY_LIMIT, QUIET, STOP_LINE, TEXT_DAY_LIMIT, TEXT_MAX, areaState, bridgeTwiml, candidateUrls, credKey, credsProblem, dialTwiml, emulatorKey,
  finalText, formFields, keywordOf, localMinutes, nextDayCount, quietCheck, quietMessage, replyTwiml, seal, stateOfAddress, textProblem, toE164, toNumbers, twilioSignature, unseal,
  validSignature, zonesFor, type TwilioCreds,
} from "./twilio";

describe("phone numbers", () => {
  it("writes US numbers the way Twilio wants them", () => {
    expect(toE164("(555) 019-4410")).toBe("+15550194410");
    expect(toE164("1-213-555-0100")).toBe("+12135550100");
    expect(toE164("+44 20 7946 0958")).toBe("+442079460958");
    expect(toE164("555-0100")).toBeNull();
    expect(toE164("")).toBeNull();
  });
  it("finds the state from the area code", () => {
    expect(areaState("+12125550100")).toBe("NY");
    expect(areaState("+19515550100")).toBe("CA");
    expect(areaState("+18005550100")).toBeNull(); // toll-free
    expect(areaState("+15550194410")).toBeNull();
  });
});

describe("STOP and the other keywords", () => {
  it("treats every standard opt-out word as STOP, in any case", () => {
    for (const w of ["STOP", "stop", "Stop.", "STOPALL", "stop all", "UNSUBSCRIBE", "cancel", "END", "quit", "OptOut", "revoke"]) expect(keywordOf(w)).toBe("stop");
  });
  it("also stops on a message that starts with stop or unsubscribe", () => {
    expect(keywordOf("Stop texting me")).toBe("stop");
    expect(keywordOf("unsubscribe please")).toBe("stop");
  });
  it("doesn't read ordinary replies as keywords", () => {
    expect(keywordOf("End of the month works")).toBeNull();
    expect(keywordOf("Can we talk Thursday?")).toBeNull();
    expect(keywordOf("I'd cancel my other tenant first")).toBeNull();
  });
  it("knows START and HELP", () => {
    expect(keywordOf("START")).toBe("start");
    expect(keywordOf("unstop")).toBe("start");
    expect(keywordOf("help")).toBe("help");
    expect(keywordOf("INFO")).toBe("help");
  });
});

describe("the first text to a number", () => {
  it("names the company and adds the STOP line", () => {
    const t = finalText("Hi Paul, is your house on Cedar Rd open to a company lease?", "Sunrise Homes", true);
    expect(t.startsWith("Sunrise Homes: ")).toBe(true);
    expect(t.endsWith(STOP_LINE)).toBe(true);
  });
  it("doesn't add them twice", () => {
    const t = finalText("Hi, this is Ana with Sunrise Homes. Open to a lease? Reply STOP to opt out.", "Sunrise Homes", true);
    expect(t).toBe("Hi, this is Ana with Sunrise Homes. Open to a lease? Reply STOP to opt out.");
  });
  it("leaves later texts as written", () => {
    expect(finalText("  Thursday works.  ", "Sunrise Homes", false)).toBe("Thursday works.");
  });
  it("limits the length", () => {
    expect(textProblem("")).toBeTruthy();
    expect(textProblem("x".repeat(TEXT_MAX + 1))).toBeTruthy();
    expect(textProblem("Hello")).toBeNull();
  });
});

describe("daily caps", () => {
  it("counts up to the limit, then stops, and starts again the next day", () => {
    expect(nextDayCount(undefined, "2026-11-28", TEXT_DAY_LIMIT)).toBe(1);
    expect(nextDayCount({ day: "2026-11-28", count: 49 }, "2026-11-28", TEXT_DAY_LIMIT)).toBe(50);
    expect(nextDayCount({ day: "2026-11-28", count: 50 }, "2026-11-28", TEXT_DAY_LIMIT)).toBeNull();
    expect(nextDayCount({ day: "2026-11-27", count: 50 }, "2026-11-28", TEXT_DAY_LIMIT)).toBe(1);
    expect(nextDayCount({ day: "2026-11-28", count: CALL_DAY_LIMIT }, "2026-11-28", CALL_DAY_LIMIT)).toBeNull();
  });
});

describe("quiet hours", () => {
  it("uses the house's state and the area code together", () => {
    expect(zonesFor({ state: "CA", phone: "+19515550100" })).toEqual({ zones: ["America/Los_Angeles"], guessed: "both" });
    const z = zonesFor({ state: "CA", phone: "+12125550100" });
    expect(z.zones.sort()).toEqual(["America/Los_Angeles", "America/New_York"]);
    expect(zonesFor({ state: "TX" }).zones).toEqual(["America/Chicago", "America/Denver"]);
    expect(zonesFor({ phone: "+13125550100" })).toEqual({ zones: ["America/Chicago"], guessed: "area" });
  });
  it("reads the state from a mailing address and joins every state it knows", () => {
    expect(stateOfAddress("PO Box 12, Austin, TX 78701")).toBe("TX");
    expect(stateOfAddress("12 Main St\nPhoenix AZ 85001-1234")).toBe("AZ");
    expect(stateOfAddress("somewhere")).toBeNull();
    expect(stateOfAddress(undefined)).toBeNull();
    expect(zonesFor({ state: ["CA", null, "NY"] }).zones.sort()).toEqual(["America/Los_Angeles", "America/New_York"]);
  });
  it("assumes any US zone when it can't tell", () => {
    expect(zonesFor({ phone: "+15550194410" })).toEqual({ zones: ALL_US_ZONES, guessed: "none" });
  });
  it("reads local time in a zone", () => {
    // 2026-07-01 16:30 UTC is 12:30 in New York (EDT) and 9:30 in Los Angeles (PDT).
    const at = new Date("2026-07-01T16:30:00Z");
    expect(localMinutes("America/New_York", at)).toBe(12 * 60 + 30);
    expect(localMinutes("America/Los_Angeles", at)).toBe(9 * 60 + 30);
  });
  it("allows 8am up to 9pm only", () => {
    const ny = ["America/New_York"];
    expect(quietCheck(new Date("2026-11-28T12:59:00Z"), ny).ok).toBe(false); // 7:59am EST
    expect(quietCheck(new Date("2026-11-28T13:00:00Z"), ny).ok).toBe(true); // 8:00am
    expect(quietCheck(new Date("2026-11-29T01:59:00Z"), ny).ok).toBe(true); // 8:59pm
    expect(quietCheck(new Date("2026-11-29T02:00:00Z"), ny).ok).toBe(false); // 9:00pm
    expect(QUIET).toEqual({ from: 8, to: 21 });
  });
  it("needs every possible zone to be open, and says when it opens", () => {
    // 15:00 UTC: 10am in New York, 7am in Los Angeles, 5am in Hawaii.
    const q = quietCheck(new Date("2026-11-28T15:00:00Z"), ALL_US_ZONES);
    expect(q.ok).toBe(false);
    if (!q.ok) {
      expect(q.zone).toBe("America/Los_Angeles"); // 7am there; the first closed zone is named
      expect(q.opensAt).toBe("2026-11-28T18:00:00.000Z"); // 8am in Hawaii
    }
    expect(quietMessage(q, "America/New_York")).toMatch(/8am to 9pm their time/);
    expect(quietCheck(new Date("2026-11-28T20:00:00Z"), ALL_US_ZONES).ok).toBe(true);
  });
});

describe("credentials, encrypted", () => {
  const creds: TwilioCreds = { accountSid: `AC${"a".repeat(32)}`, keySid: `SK${"b".repeat(32)}`, keySecret: "s".repeat(32), authToken: "c".repeat(32) };
  const key = Buffer.alloc(32, 7);

  it("round-trips", () => {
    const sealed = seal(key, creds, "sunrise");
    expect(sealed.data).not.toContain("sss");
    expect(unseal<TwilioCreds>(key, sealed, "sunrise")).toEqual(creds);
  });
  it("can't be opened with another key or for another company", () => {
    const sealed = seal(key, creds, "sunrise");
    expect(() => unseal(Buffer.alloc(32, 8), sealed, "sunrise")).toThrow();
    expect(() => unseal(key, sealed, "other-co")).toThrow();
    expect(() => unseal(key, { ...sealed, data: Buffer.from("tampered").toString("base64") }, "sunrise")).toThrow();
  });
  it("uses a fresh IV every time", () => {
    expect(seal(key, creds, "x").iv).not.toBe(seal(key, creds, "x").iv);
  });
  it("reads the key from base64 or hex, and refuses anything else", () => {
    expect(credKey(Buffer.alloc(32, 1).toString("base64")).length).toBe(32);
    expect(credKey("ab".repeat(32)).length).toBe(32);
    expect(() => credKey("emulator-only")).toThrow();
    expect(emulatorKey().length).toBe(32);
  });
  it("checks the shape before asking Twilio", () => {
    expect(credsProblem(creds)).toBeNull();
    expect(credsProblem({ ...creds, accountSid: "AC123" })).toMatch(/Account SID/);
    expect(credsProblem({ ...creds, keySid: creds.accountSid })).toMatch(/API key/);
    expect(credsProblem({ ...creds, authToken: "x" })).toMatch(/Auth Token/);
  });
});

describe("Twilio's webhook signature", () => {
  // The example from https://www.twilio.com/docs/usage/security (Auth Token 12345).
  const url = "https://example.com/myapp.php?foo=1&bar=2";
  const params = { Digits: "1234", To: "+18005551212", From: "+14158675310", Caller: "+14158675310", CallSid: "CA1234567890ABCDE" };

  it("matches Twilio's documented example", () => {
    expect(twilioSignature("12345", url, params)).toBe("L/OH5YylLD5NRKLltdqwSvS0BnU=");
  });
  it("accepts the right signature on any of the candidate URLs, and nothing else", () => {
    expect(validSignature("12345", "L/OH5YylLD5NRKLltdqwSvS0BnU=", ["https://other.example/x", url], params)).toBe(true);
    expect(validSignature("12346", "L/OH5YylLD5NRKLltdqwSvS0BnU=", [url], params)).toBe(false);
    expect(validSignature("12345", "L/OH5YylLD5NRKLltdqwSvS0BnU=", [url], { ...params, Digits: "1235" })).toBe(false);
    expect(validSignature("12345", undefined, [url], params)).toBe(false);
    expect(validSignature("12345", "short", [url], params)).toBe(false);
  });
  it("builds the URLs to try", () => {
    expect(candidateUrls(["https://a.example/", "", "https://a.example"], "/twilioInbound", "c=1")).toEqual(["https://a.example/twilioInbound?c=1"]);
    expect(formFields({ A: "1", B: ["2", "3"], C: undefined })).toEqual({ A: "1", B: "2", C: "" });
  });
});

describe("TwiML", () => {
  it("rings the team member first and only dials the owner when they press 1", () => {
    const t = bridgeTwiml({ ownerName: "Paul <R.>", action: "https://x.example/twilioVoice?c=abc&d=1" });
    expect(t).toContain('<Gather numDigits="1"');
    expect(t).toContain("action=\"https://x.example/twilioVoice?c=abc&amp;d=1\"");
    expect(t).not.toContain("<Dial");
    expect(t).not.toContain("<R.>");
  });
  it("dials the owner from the company's number, without recording", () => {
    const t = dialTwiml({ to: "+12135550100", callerId: "+19515550100" });
    expect(t).toContain('callerId="+19515550100"');
    expect(t).toContain("<Number>+12135550100</Number>");
    expect(t.toLowerCase()).not.toContain("record");
  });
  it("escapes replies", () => {
    expect(replyTwiml("A & B")).toContain("<Message>A &amp; B</Message>");
    expect(replyTwiml()).toBe('<?xml version="1.0" encoding="UTF-8"?><Response></Response>');
  });
  it("lists the account's numbers", () => {
    const n = toNumbers({ incoming_phone_numbers: [
      { phone_number: "+19515550100", sid: `PN${"1".repeat(32)}`, friendly_name: "Main", capabilities: { sms: true, voice: true } },
      { phone_number: "bad", sid: "PNx" },
    ] });
    expect(n).toEqual([{ phone: "+19515550100", sid: `PN${"1".repeat(32)}`, name: "Main", sms: true, voice: true }]);
  });
});
