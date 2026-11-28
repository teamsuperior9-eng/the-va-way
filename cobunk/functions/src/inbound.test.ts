import { describe, expect, it } from "vitest";
import {
  INBOUND_LIMITS, cleanName, decodeEntities, gmailConfirmation, htmlToText, inboundId, okEmailId, parseAddress, relayOf, stripQuoted, toInboundDoc, unwrapForward,
} from "./inbound";

describe("addresses and ids", () => {
  it("reads addresses with or without a name", () => {
    expect(parseAddress('"Doe, Jane" <Jane.Doe@Mail.test>')).toEqual({ email: "jane.doe@mail.test", name: "Doe, Jane" });
    expect(parseAddress("jane@mail.test")).toEqual({ email: "jane@mail.test", name: "" });
    expect(parseAddress("<jane@mail.test>")).toEqual({ email: "jane@mail.test", name: "" });
    expect(parseAddress("nobody")).toEqual({ email: "", name: "" });
    expect(parseAddress(42)).toEqual({ email: "", name: "" });
  });

  it("makes Firestore-safe ids from Resend's", () => {
    expect(okEmailId("56761188-7520-42d8-8898-ff6fc54ce618")).toBe(true);
    expect(okEmailId("../x")).toBe(false);
    expect(inboundId("56761188-7520-42d8-8898-ff6fc54ce618")).toBe("e-56761188-7520-42d8-8898-ff6fc54ce618");
  });
});

describe("relays", () => {
  it("knows listing sites' relay addresses", () => {
    expect(relayOf("a1b2c3@convo.zillow.com")).toBe("zillow.com");
    expect(relayOf("x@reply.craigslist.org")).toBe("craigslist.org");
    expect(relayOf("jane@gmail.com")).toBeNull();
    expect(relayOf("x@notzillow.com")).toBeNull();
  });

  it("takes the site's words off a sender's name", () => {
    expect(cleanName("Jane Doe via Zillow")).toBe("Jane Doe");
    expect(cleanName("Jane Doe (Zillow)")).toBe("Jane Doe");
    expect(cleanName("Zillow Rentals")).toBe("");
    expect(cleanName("noreply")).toBe("");
    expect(cleanName("jane@mail.test")).toBe("");
  });
});

describe("text", () => {
  it("turns HTML into plain text without keeping any markup", () => {
    const html = `<html><head><title>x</title><style>p{color:red}</style></head><body><script>alert(1)</script>
      <p>Hi Ana,</p><p>Yes, it&rsquo;s still <b>available</b>.<br>Call me &amp; we&#39;ll talk.</p><!-- hidden --><ul><li>3 beds</li></ul>
      <img src="x" onerror="alert(1)"><a href="javascript:alert(1)">link</a> &lt;b&gt;not bold&lt;/b&gt;</body></html>`;
    const t = htmlToText(html);
    expect(t).toBe("Hi Ana,\n\nYes, it’s still available.\nCall me & we'll talk.\n\n• 3 beds\n\nlink <b>not bold</b>");
    expect(t).not.toMatch(/script|alert|onerror|style|hidden/);
    expect(htmlToText("<p>unclosed <b")).toBe("unclosed");
    expect(htmlToText("<script>never closed")).toBe("");
  });

  it("decodes numeric entities safely", () => {
    expect(decodeEntities("&#x1F3E0; &#65; &#0; &#xD800; &bogus;")).toBe("🏠 A   &bogus;");
  });

  it("cuts the quoted history from a reply", () => {
    expect(stripQuoted("Sounds good, Saturday works.\n\nOn Mon, Nov 23, 2026 at 10:00 AM Ana <ana@x.test> wrote:\n> Would Saturday work?")).toBe("Sounds good, Saturday works.");
    expect(stripQuoted("Yes.\n\nOn Mon, Nov 23, 2026 at 10:00 AM Ana Lopez <\nana@x.test> wrote:\n> Hi")).toBe("Yes.");
    expect(stripQuoted("Yes.\n-----Original Message-----\nFrom: Ana")).toBe("Yes.");
    expect(stripQuoted("Yes.\n\nFrom: Ana <ana@x.test>\nSent: Monday\nTo: Jane")).toBe("Yes.");
    expect(stripQuoted("Yes.\n> old\n>\n> older")).toBe("Yes.");
    expect(stripQuoted("> only quoted")).toBe("> only quoted");
  });

  it("finds the original sender of an email forwarded by hand", () => {
    const gmail = "FYI\n\n---------- Forwarded message ---------\nFrom: Jane Doe <a1b2@convo.zillow.com>\nDate: Mon, Nov 23, 2026 at 10:00 AM\nSubject: Re: 1450 W Elm St\nTo: <ana@gmail.com>\n\nYes, still available.";
    expect(unwrapForward(gmail, "Fwd: Re: 1450 W Elm St")).toEqual({ from: "a1b2@convo.zillow.com", fromName: "Jane Doe", subject: "Re: 1450 W Elm St", text: "Yes, still available." });
    const apple = "Begin forwarded message:\n\nFrom: Jane Doe <jane@mail.test>\nSubject: The house\nDate: November 23, 2026\nTo: Ana\n\nCall me.";
    expect(unwrapForward(apple, "Fwd: The house")?.from).toBe("jane@mail.test");
    expect(unwrapForward("Thanks!\n-----Original Message-----\nFrom: Ana <ana@x.test>\nSent: Mon\n\nHi", "Re: hi")).toBeNull();
    expect(unwrapForward("No forward here", "Hello")).toBeNull();
  });

  it("reads Gmail's forwarding confirmation code", () => {
    const text = "ana@gmail.com has requested to automatically forward mail to your email address.\nConfirmation code: 412345678\n";
    expect(gmailConfirmation("forwarding-noreply@google.com", "(#412345678) Gmail Forwarding Confirmation - Receive Mail from ana@gmail.com", text)).toEqual({ code: "412345678", for: "ana@gmail.com" });
    expect(gmailConfirmation("someone@google.com.evil.test", "(#412345678)", text)).toBeNull();
  });
});

describe("toInboundDoc", () => {
  const o = { id: "e-1", orgId: "sunrise", now: "2026-11-28T15:00:00.000Z" };

  it("saves a relayed reply as plain text, with attachment names only", () => {
    const d = toInboundDoc({
      from: "a1b2@convo.zillow.com", headerFrom: "Jane Doe via Zillow <a1b2@convo.zillow.com>", subject: "Re: 1450 W Elm St",
      html: "<p>Yes, still available.</p><p>On Mon, Ana wrote:</p><blockquote>old</blockquote>",
      attachments: [{ filename: "lease.pdf" }, { filename: "" }, { nope: 1 }], dmarc: "pass",
    }, o);
    expect(d).toEqual({ id: "e-1", orgId: "sunrise", from: "a1b2@convo.zillow.com", fromName: "Jane Doe via Zillow", subject: "Re: 1450 W Elm St", text: "Yes, still available.", attachments: ["lease.pdf"], relay: true, senderCheck: "pass", receivedAt: o.now });
  });

  it("prefers the text part, unwraps a hand forward, and caps sizes", () => {
    const d = toInboundDoc({ from: "ana@gmail.com", subject: "Fwd: hi", text: "---------- Forwarded message ---------\nFrom: Jane <jane@mail.test>\nSubject: hi\n\nHello", html: "<p>ignored</p>", dmarc: "pass" }, o);
    expect(d).toMatchObject({ from: "jane@mail.test", fromName: "Jane", subject: "hi", text: "Hello", forwardedBy: "ana@gmail.com", relay: false, senderCheck: "unknown" });
    const big = toInboundDoc({ from: "jane@mail.test", subject: "x".repeat(900), text: "y".repeat(50_000), attachments: Array.from({ length: 30 }, (_, i) => ({ filename: `f${i}.jpg` })), dmarc: "fail" }, o);
    expect(big.subject).toHaveLength(INBOUND_LIMITS.subject);
    expect(big.text).toHaveLength(INBOUND_LIMITS.text);
    expect(big.attachments).toHaveLength(INBOUND_LIMITS.attachments);
    expect(big.senderCheck).toBe("fail");
    expect(toInboundDoc({}, o)).toMatchObject({ from: "", subject: "", text: "", attachments: [], relay: false });
  });
});
