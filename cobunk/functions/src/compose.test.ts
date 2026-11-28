import { describe, expect, it } from "vitest";
import { BLOCKED, DAY_LIMIT, buildEmail, canSend, mailProblem, nextCount, oneLine, senderName, validAddress } from "./compose";

describe("emails from CoBunk", () => {
  it("come from the company via CoBunk, with replies going to whoever wrote it", () => {
    const e = buildEmail({
      fromAddress: "mail@cobunk.com",
      orgName: "Sunrise Homes",
      sender: { name: "Dana Ruiz", email: "dana@sunrise.example" },
      to: "kim@example.com",
      subject: "Your room",
      text: "Hi Kim,\r\nThe room is ready.",
    });
    expect(e.from).toBe('"Sunrise Homes via CoBunk" <mail@cobunk.com>');
    expect(e.replyTo).toBe("dana@sunrise.example");
    expect(e.text).toBe("Hi Kim,\nThe room is ready.\n\n--\nSent by Dana Ruiz at Sunrise Homes using CoBunk. Reply to this email to reach Dana.");
  });

  it("can't smuggle mail headers through the subject or company name", () => {
    expect(oneLine("Hi\r\nBcc: everyone@example.com", 200)).toBe("Hi Bcc: everyone@example.com");
    expect(senderName('Evil" <boss@bank.example>\r\nX')).toBe("Evil boss@bank.example X via CoBunk");
    expect(senderName("")).toBe("Your housing team via CoBunk");
    const e = buildEmail({ fromAddress: "m@c.com", orgName: "A", sender: { name: "B", email: "b@x.com" }, to: "t@x.com", subject: "One\nTwo", text: "x" });
    expect(e.subject).toBe("One Two");
  });

  it("need a subject and a message of a sensible size", () => {
    expect(mailProblem({ subject: "Hi", text: "Hello" })).toBeNull();
    expect(mailProblem({ subject: "  ", text: "Hello" })).toMatch(/subject/);
    expect(mailProblem({ subject: "Hi", text: " \n " })).toMatch(/Write a message/);
    expect(mailProblem({ subject: "Hi", text: "x".repeat(10001) })).toMatch(/10,000/);
    expect(mailProblem({ subject: "x".repeat(201), text: "Hello" })).toMatch(/200/);
  });

  it("go only to real-looking addresses", () => {
    expect(validAddress("kim@example.com")).toBe(true);
    expect(validAddress("kim@example")).toBe(false);
    expect(validAddress("a@b.com, c@d.com")).toBe(false);
    expect(validAddress("<a@b.com>")).toBe(false);
    expect(validAddress(undefined)).toBe(false);
  });

  it("are sent by the roles that may send them", () => {
    expect(canSend("message", "bookkeeper")).toBe(true);
    expect(canSend("invite", "va")).toBe(false);
    expect(canSend("invite", "owner")).toBe(true);
    expect(canSend("memberInvite", "manager")).toBe(true);
    expect(canSend("memberInvite", "bookkeeper")).toBe(false);
    expect(canSend("partnerInvite", "manager")).toBe(true);
    expect(canSend("partnerInvite", "bookkeeper")).toBe(false);
    expect(canSend("message", undefined)).toBe(false);
  });

  it("stop at the daily limit and start again the next day", () => {
    expect(nextCount(undefined, "2026-11-27")).toBe(1);
    expect(nextCount({ day: "2026-11-27", count: 4 }, "2026-11-27")).toBe(5);
    expect(nextCount({ day: "2026-11-27", count: DAY_LIMIT }, "2026-11-27")).toBeNull();
    expect(nextCount({ day: "2026-11-26", count: DAY_LIMIT }, "2026-11-27")).toBe(1);
    expect(BLOCKED.limit).toContain(String(DAY_LIMIT));
  });
});
