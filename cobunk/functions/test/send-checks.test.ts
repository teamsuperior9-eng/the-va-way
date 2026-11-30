// The last look before To send sends, and the records that make a retry send once (functions/src/send-checks.ts).
// Pure: no emulators needed. Everyone here is made up for the test.

import { describe, expect, it } from "vitest";
import type { Message } from "../../src/lib/types";
import type { ToSend } from "../../src/lib/workflow-types";
import { attemptKey, emailAttempt, enrollmentAfterText, lastCheck, placeholderCheck, textAttempt, type LastCheck } from "../src/send-checks";

const NOW = "2030-05-10T15:00:00.000Z";
const HOUR = 3_600_000;
const ago = (h: number) => new Date(Date.parse(NOW) - h * HOUR).toISOString();

const item = (over: Partial<ToSend> = {}): ToSend => ({ id: "run1~s1", orgId: "o", runId: "run1", workflowId: "wf1", personId: "p-dana", channel: "text", body: "Hi Dana, your room is ready for move-in on Monday.", auto: true, status: "queued", createdAt: ago(1), ...over });
const msg = (over: Partial<Message> = {}): Message => ({ id: "m1", orgId: "o", personId: "p-dana", channel: "text", dir: "out", at: ago(0.5), body: "Hey Dana, call me back when you can.", read: true, via: "logged", ...over });
const check = (over: Partial<LastCheck> = {}): ReturnType<typeof lastCheck> => lastCheck({ item: item(), manual: false, run: { status: "active" }, workflow: { status: "live" }, contact: { messages: [], toSend: [] }, now: NOW, ...over });

describe("lastCheck", () => {
  it("lets an ordinary automatic message go", () => {
    expect(check()).toEqual({ go: true });
    expect(check({ run: undefined, workflow: undefined })).toEqual({ go: true });
  });

  it("skips a message when they were taken out of the workflow, even when a person presses Send", () => {
    expect(check({ run: { status: "exited" } })).toEqual({ go: false, outcome: "skip", note: "They were taken out of the workflow." });
    expect(check({ run: { status: "exited" }, manual: true })).toMatchObject({ outcome: "skip" });
  });

  it("still sends what a finished run left to send", () => {
    expect(check({ run: { status: "done" } })).toEqual({ go: true });
  });

  it("waits while the run or the workflow is paused, and skips an archived workflow's", () => {
    expect(check({ run: { status: "paused" } })).toEqual({ go: false, outcome: "later", note: "Waiting: their automation is paused." });
    expect(check({ workflow: { status: "paused" } })).toEqual({ go: false, outcome: "later", note: "Waiting: the workflow is paused." });
    expect(check({ workflow: { status: "archived" } })).toMatchObject({ go: false, outcome: "skip" });
  });

  it("a person pressing Send isn't held by a pause, an old date or their own messages", () => {
    expect(check({ manual: true, run: { status: "paused" }, workflow: { status: "archived" }, item: item({ createdAt: ago(200) }), contact: { messages: [msg()], toSend: [] } })).toEqual({ go: true });
  });

  it("hands a message that waited more than 3 days to a person", () => {
    expect(check({ item: item({ createdAt: ago(71) }) })).toEqual({ go: true });
    expect(check({ item: item({ createdAt: ago(73) }) })).toEqual({ go: false, outcome: "draft", note: "This waited more than 3 days. Check it still fits before sending." });
  });

  it("hands it to a person when your team contacted them by hand since it was written", () => {
    const draft = { go: false, outcome: "draft", note: "You contacted them yourself since this was written, so a person decides." };
    expect(check({ contact: { messages: [msg()], toSend: [] } })).toEqual(draft);
    expect(check({ contact: { messages: [msg({ channel: "call", body: "", via: "logged" })], toSend: [] } })).toEqual(draft);
    expect(check({ contact: { messages: [msg({ channel: "email", via: "copied", subject: "Hi" })], toSend: [] } })).toEqual(draft);
  });

  it("doesn't count what automations sent, what came in, or what was before it was written", () => {
    const sentEarlier = item({ id: "run0~s1", status: "sent", body: "Welcome to the house, Dana! Here's what to bring on move-in day." });
    const messages = [
      msg({ toSendId: "run0~s1" }),
      msg({ id: "m2", body: "[AI] Your move-in is Monday." }),
      msg({ id: "m3", dir: "in", via: "received" }),
      msg({ id: "m4", at: ago(2) }),
      // Texts sent before messages kept their To send id: matched by their words.
      msg({ id: "m5", body: sentEarlier.body, via: "sent" }),
      msg({ id: "m6", body: item().body, via: "sent" }),
      msg({ id: "m7", personId: "p-owen" }),
    ];
    expect(check({ contact: { messages, toSend: [sentEarlier] } })).toEqual({ go: true });
  });
});

describe("placeholderCheck", () => {
  it("stops anything left to fill in, in the subject or the words", () => {
    expect(placeholderCheck({ body: "Hi Dana, see you Monday." })).toEqual({ go: true });
    expect(placeholderCheck({ body: "Hi {first_name}, see you [date]." })).toEqual({ go: false, outcome: "draft", note: "Fill in {first_name} and [date] first." });
    expect(placeholderCheck({ subject: "Hello [First Name]", body: "See you soon." })).toMatchObject({ go: false, note: "Fill in [First Name] first." });
  });

  it("lets a document's signing link through, and only for a document", () => {
    expect(placeholderCheck({ body: "Please sign here: {signing_link}", docId: "d1" })).toEqual({ go: true });
    expect(placeholderCheck({ body: "Please sign here: {signing_link}" })).toMatchObject({ go: false });
  });
});

describe("sending once", () => {
  it("gives each email try its own key", () => {
    expect(attemptKey("auto-abc12345", 1)).toBe("auto-abc12345");
    expect(attemptKey("auto-abc12345", 2)).toBe("auto-abc12345-2");
  });

  it("tries again after a failed email, never after one that went", () => {
    expect(emailAttempt(undefined)).toBe("send");
    expect(emailAttempt({ status: "failed" })).toBe("next");
    expect(emailAttempt({ status: "sending", retried: true })).toBe("next");
    expect(emailAttempt({ status: "sending", emailId: "em_1" })).toBe("went");
    expect(emailAttempt({ status: "delivered" })).toBe("went");
    expect(emailAttempt({ status: "bounced" })).toBe("went");
    expect(emailAttempt({ status: "sending" })).toBe("unknown");
  });

  it("never sends a text twice, and leaves one that may have gone to a person", () => {
    expect(textAttempt(undefined, false)).toBe("send");
    expect(textAttempt({ status: "sent" }, false)).toBe("went");
    expect(textAttempt({ status: "sent" }, true)).toBe("went");
    expect(textAttempt({ status: "sending" }, false)).toBe("unknown");
    expect(textAttempt({ status: "sending" }, true)).toBe("send");
  });
});

describe("enrollmentAfterText", () => {
  it("stops active campaigns on a reply, and for good on STOP", () => {
    expect(enrollmentAfterText("active", false)).toBe("replied");
    expect(enrollmentAfterText("active", true)).toBe("unsubscribed");
    expect(enrollmentAfterText("replied", true)).toBeNull();
    expect(enrollmentAfterText("done", false)).toBeNull();
  });
});
