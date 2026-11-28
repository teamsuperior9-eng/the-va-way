import { describe, expect, it } from "vitest";
import {
  WEBHOOK_EVENTS, baseAddress, checklist, findMailbox, friendlyResend, isRootDomain, messageIdsIn, nextStatus, normalizeMessageId, okResendKey, okSigningSecret,
  receivingName, receivingRecords, replyHeaders, replySubject, replyToFor, retryDelay, sendingRecords, suspicious, tagged, threadTokenOf, toDomain, verifyTokenIn,
  webhookEndpoint, webhookPlan, composeProblem, forwardSubject, newThreadId, quoteOf, replyRecipients, splitAddresses, type MailboxDoc,
} from "./mail-model";

const box = (x: Partial<MailboxDoc>): MailboxDoc => ({ id: "mb-1", kind: "identity", address: "ana@sunrise.test", domain: "sunrise.test", createdAt: "2026-11-28T00:00:00.000Z", ...x });

describe("keys and domains", () => {
  it("checks a key's shape before asking Resend", () => {
    expect(okResendKey("re_123456789abcdefghijk")).toBe(true);
    expect(okResendKey(" re_123456789abcdefghijk ")).toBe(true);
    expect(okResendKey("sk_123456789abcdefghijk")).toBe(false);
    expect(okResendKey("re_short")).toBe(false);
    expect(okSigningSecret("whsec_plJ3nmyCDGBKInavdOK15jsl")).toBe(true);
    expect(okSigningSecret("plJ3nmyCDGBKInavdOK15jsl")).toBe(false);
  });

  it("keeps a domain's records, and tells receiving's MX from sending's", () => {
    const d = toDomain({
      id: "d1", name: "Mail.Sunrise.test", status: "verified", capabilities: { sending: "enabled", receiving: "enabled" },
      records: [
        { record: "SPF", name: "send", type: "MX", value: "feedback-smtp.us-east-1.amazonses.com", priority: 10, status: "verified" },
        { record: "DKIM", name: "resend._domainkey", type: "TXT", value: "p=abc" },
        { record: "Receiving", name: "mail", type: "MX", value: "inbound-smtp.us-east-1.amazonaws.com", priority: 10 },
      ],
    })!;
    expect(d.name).toBe("mail.sunrise.test");
    expect(receivingRecords(d).map((r) => r.record)).toEqual(["Receiving"]);
    expect(sendingRecords(d).map((r) => r.record)).toEqual(["SPF", "DKIM"]);
    expect(toDomain({ id: "", name: "x.test" })).toBeNull();
    expect(toDomain({ id: "d2", name: "x.test" })).toMatchObject({ sending: "enabled", receiving: "disabled", records: [] });
  });

  it("warns about the root domain and makes receiving subdomains", () => {
    expect(isRootDomain("sunrise.test")).toBe(true);
    expect(isRootDomain("sunrise.co.uk")).toBe(true);
    expect(isRootDomain("mail.sunrise.test")).toBe(false);
    expect(receivingName("mail", "sunrise.test")).toBe("mail.sunrise.test");
    expect(receivingName("Mail.Sunrise.test", "sunrise.test")).toBe("mail.sunrise.test");
    expect(receivingName("", "sunrise.test")).toBeNull();
    expect(receivingName("bad name", "sunrise.test")).toBeNull();
  });

  it("puts the company in the webhook address and keeps, fixes or makes the webhook", () => {
    const ep = webhookEndpoint("https://us-central1-p.cloudfunctions.net/", "sunrise-1");
    expect(ep).toBe("https://us-central1-p.cloudfunctions.net/inboundEmail?org=sunrise-1");
    expect(webhookPlan([], ep)).toEqual({ action: "create" });
    expect(webhookPlan([{ id: "w1", endpoint: "https://other.test", events: [...WEBHOOK_EVENTS] }], ep)).toEqual({ action: "create" });
    expect(webhookPlan([{ id: "w1", endpoint: ep, events: [...WEBHOOK_EVENTS], status: "enabled" }], ep)).toEqual({ action: "keep", id: "w1" });
    expect(webhookPlan([{ id: "w1", endpoint: ep, events: ["email.received"], status: "enabled" }], ep)).toEqual({ action: "update", id: "w1" });
    expect(webhookPlan([{ id: "w1", endpoint: ep, events: [...WEBHOOK_EVENTS], status: "disabled" }], ep)).toEqual({ action: "update", id: "w1" });
  });

  it("says Resend's errors plainly", () => {
    expect(friendlyResend(403, "validation_error", "You have reached the maximum number of domains on your plan")).toBe("Your Resend plan is at its domain limit: upgrade in Resend or use your resend.app address.");
    expect(friendlyResend(401, "restricted_api_key", "This API key is restricted to only send emails")).toMatch(/Full access/);
    expect(friendlyResend(401, "validation_error", "API key is invalid")).toMatch(/didn't accept that key/);
    expect(friendlyResend(500, "application_error", "boom")).toMatch(/didn't answer/);
  });
});

describe("the checklist", () => {
  it("walks from the key to the mailboxes", () => {
    expect(checklist(null, []).filter((s) => s.done)).toEqual([]);
    const status = { connected: true, keyEnd: "abcd", domains: [toDomain({ id: "d1", name: "sunrise.test", status: "verified", capabilities: { sending: "enabled", receiving: "disabled" } })!], webhook: { state: "on" as const } };
    const route = box({ id: "mb-2", kind: "receiving", address: "in@abc123.resend.app", domain: "abc123.resend.app", verifyToken: "CB-VERIFY-0123456789AB", verifiedAt: "2026-11-28T00:00:00.000Z" });
    const steps = checklist(status, [box({}), route]);
    expect(steps.map((s) => [s.id, s.done])).toEqual([["key", true], ["domain", true], ["dns", true], ["sending", true], ["receiving", true], ["webhook", true], ["mailboxes", true]]);
    expect(checklist(status, [box({})]).find((s) => s.id === "receiving")?.done).toBe(false);
  });
});

describe("threading", () => {
  it("reads Message-IDs", () => {
    expect(normalizeMessageId("<abc@x.test>")).toBe("abc@x.test");
    expect(normalizeMessageId(" abc@x.test ")).toBe("abc@x.test");
    expect(normalizeMessageId("nonsense")).toBe("");
    expect(messageIdsIn("<a@x> <b@y>\n <a@x>")).toEqual(["a@x", "b@y"]);
  });

  it("finds the thread tag and the mailbox", () => {
    expect(threadTokenOf(["Ana <in+t_t-0123456789ab@abc.resend.app>"])).toBe("t-0123456789ab");
    expect(threadTokenOf(["in@abc.resend.app"])).toBeNull();
    expect(baseAddress("Ana <Ana+x@Sunrise.test>")).toBe("ana@sunrise.test");
    expect(tagged("in@abc.resend.app", "t-0123456789ab")).toBe("in+t_t-0123456789ab@abc.resend.app");
    const ident = box({});
    const route = box({ id: "mb-2", kind: "receiving", address: "in@abc.resend.app", domain: "abc.resend.app" });
    expect(findMailbox([ident, route], ["ana+zillow@sunrise.test"])?.id).toBe("mb-1");
    expect(findMailbox([ident, route], ["anything@abc.resend.app"])?.id).toBe("mb-2");
    expect(findMailbox([ident, route], ["x@other.test"])).toBeNull();
  });

  it("sends Reply-To through the receiving route unless the address receives itself", () => {
    const route = box({ id: "mb-2", kind: "receiving", address: "in@abc.resend.app", domain: "abc.resend.app", verifiedAt: "x" });
    expect(replyToFor(box({}), [box({}), route], [], "t-0123456789ab")).toBe("in+t_t-0123456789ab@abc.resend.app");
    expect(replyToFor(box({ receivesAt: "x" }), [route], [], "t-0123456789ab")).toBeUndefined();
    expect(replyToFor(box({}), [route], ["sunrise.test"], "t-0123456789ab")).toBeUndefined();
    expect(replyToFor(box({}), [box({})], [], "t-0123456789ab")).toBeUndefined();
  });

  it("builds In-Reply-To and References from the stored email", () => {
    expect(replyHeaders({ messageId: "c@x", references: ["a@x", "b@x"] })).toEqual({ "In-Reply-To": "<c@x>", References: "<a@x> <b@x> <c@x>" });
    expect(replyHeaders({ messageId: "c@x", references: Array.from({ length: 30 }, (_, i) => `${i}@x`) }).References.split(" ")).toHaveLength(20);
    expect(replyHeaders({})).toEqual({});
    expect(replySubject("RE: Fwd: 77 Oak Ct")).toBe("Re: 77 Oak Ct");
  });
});

describe("spam, verify codes, delivery, retries", () => {
  it("calls it spam on DMARC failing, or SPF and DKIM both failing", () => {
    expect(suspicious({ spf: "pass", dkim: "pass", dmarc: "fail" })).toBe(true);
    expect(suspicious({ spf: "fail", dkim: "fail", dmarc: "gray" })).toBe(true);
    expect(suspicious({ spf: "fail", dkim: "pass", dmarc: "pass" })).toBe(false);
    expect(suspicious(null)).toBe(false);
  });

  it("reads a receiving test's code", () => {
    expect(verifyTokenIn("CoBunk receiving test CB-VERIFY-0123456789AB", "")).toBe("CB-VERIFY-0123456789AB");
    expect(verifyTokenIn("hello", "cb-verify-0123456789ab")).toBeNull();
  });

  it("moves delivery status forward only", () => {
    expect(nextStatus("sending", "email.sent")).toBe("sent");
    expect(nextStatus("delivered", "email.sent")).toBeNull();
    expect(nextStatus("sent", "email.bounced")).toBe("bounced");
    expect(nextStatus("bounced", "email.delivered")).toBeNull();
    expect(nextStatus(undefined, "email.opened")).toBeNull();
  });

  it("backs off, then gives up", () => {
    expect([1, 2, 3, 4, 5].map(retryDelay)).toEqual([60_000, 300_000, 1_800_000, 7_200_000, 21_600_000]);
    expect(retryDelay(6)).toBeNull();
  });
});

describe("writing email: Compose, Reply, Reply all, Forward", () => {
  const parent = {
    from: "lou@owner.test", replyTo: "", to: ["team@sunrise.test", "pat@partner.test"], cc: ["in+t_t-abc12345@abc123.resend.app", "kim@owner.test"],
    fromName: "Lou", subject: "Re: 77 Oak Ct", text: "Saturday works.\nBring the lease.", at: "2026-11-28T15:00:00.000Z",
  };
  it("splits typed addresses, keeps the good ones once and names the bad ones", () => {
    expect(splitAddresses("a@x.test, b@x.test;A@X.test  nope")).toEqual({ ok: ["a@x.test", "b@x.test"], bad: ["nope"] });
    expect(splitAddresses(["Lou <lou@owner.test>"]).ok).toEqual(["lou@owner.test"]);
    expect(splitAddresses("")).toEqual({ ok: [], bad: [] });
  });
  it("replies to the sender, or to everyone but the company's own addresses", () => {
    const ours = ["team@sunrise.test"];
    expect(replyRecipients(parent, "reply", ours, ["abc123.resend.app"])).toEqual({ to: ["lou@owner.test"], cc: [] });
    expect(replyRecipients(parent, "replyAll", ours, ["abc123.resend.app"])).toEqual({ to: ["lou@owner.test"], cc: ["pat@partner.test", "kim@owner.test"] });
    expect(replyRecipients({ ...parent, replyTo: "a1b2@convo.zillow.com" }, "reply", ours, []).to).toEqual(["a1b2@convo.zillow.com"]);
  });
  it("quotes the earlier email under a reply, and adds it under a forward", () => {
    expect(quoteOf(parent, "reply")).toContain("Lou <lou@owner.test> wrote:\n> Saturday works.\n> Bring the lease.");
    expect(quoteOf(parent, "forward")).toContain("---------- Forwarded message ----------\nFrom: Lou <lou@owner.test>");
    expect(quoteOf(parent, "new")).toBe("");
    expect(forwardSubject("Re: 77 Oak Ct")).toBe("Fwd: 77 Oak Ct");
  });
  it("makes one conversation per Send press", () => {
    const id = newThreadId("3F2a-9C1d-ffff-0000");
    expect(id).toBe(newThreadId("3F2a-9C1d-ffff-0000"));
    expect(id).toMatch(/^t-[a-z0-9]{8,40}$/);
    expect(newThreadId("ab-12")).toMatch(/^t-[a-z0-9]{8,40}$/);
  });
  it("says why it can't be sent yet", () => {
    const c = { mode: "new" as const, to: ["a@x.test"], cc: [], bcc: [], subject: "Lease", text: "Hi" };
    expect(composeProblem(c)).toBeNull();
    expect(composeProblem({ ...c, to: [] })).toBe("Add who to send it to.");
    expect(composeProblem({ ...c, subject: " " })).toBe("Add a subject.");
    expect(composeProblem({ ...c, text: "" })).toBe("Write your message first.");
    expect(composeProblem({ ...c, mode: "forward", text: "" })).toBeNull();
    expect(composeProblem(c, ["nope"])).toBe("Not an email address: nope");
    expect(composeProblem({ ...c, to: Array.from({ length: 11 }, (_, i) => `p${i}@x.test`) })).toBe("Send to 10 people at most.");
  });
});
