import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import { inboundMark, takeInboundEmails } from "./inbound-email";
import { sampleBoxes, sampleMail, sampleReply, sampleStatus } from "./resend-sample";
import { checklist } from "../../functions/src/mail-model";

const NOW = "2026-11-28T15:00:00.000Z";

describe("Sample email", () => {
  it("starts with a Sample connection that's set up, all labelled Sample", () => {
    const st = sampleStatus(NOW);
    const boxes = sampleBoxes(NOW);
    expect(st).toMatchObject({ connected: true, sample: true, keyEnd: "Sample" });
    expect(boxes.every((b) => b.sample)).toBe(true);
    expect(checklist(st, boxes).every((s) => s.done)).toBe(true);
  });

  it("has a reply on a lead, an alert in Other, spam and a done one, and only the first two reach the records", () => {
    const s = seed();
    const m = sampleMail(s, NOW);
    expect(m.threads.map((t) => t.folder)).toEqual(["inbox", "other", "spam", "done"]);
    expect([...m.threads, ...m.messages].every((x) => x.sample)).toBe(true);
    expect(m.intake.map((q) => q.id)).toEqual(["e-sample-reply", "e-sample-alert"]);
    const after = takeInboundEmails(s, m.intake, NOW);
    expect(after.messages.find((x) => x.id === inboundMark("e-sample-reply"))).toMatchObject({ simulated: true, via: "received" });
    expect(after.posts.filter((p) => p.alertId === "e-sample-alert").length).toBeGreaterThan(0);
  });

  it("records a Sample reply without sending it", () => {
    const m = sampleMail(seed(), NOW);
    const r = sampleReply(m.threads[0], sampleBoxes(NOW)[0], "lou@mail.test", "Saturday works.", NOW, "abc12345");
    expect(r).toMatchObject({ id: "out-abc12345", dir: "out", to: ["lou@mail.test"], sample: true, subject: `Re: ${m.threads[0].subject.replace(/^Re:\s*/i, "")}` });
  });
});
