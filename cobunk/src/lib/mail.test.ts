import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import { callName, caseworkerUpdate, incomeReminder } from "./mail-text";
import { logMessage } from "./ops-run";
import { mailState } from "./mail";
import type { OutboxDoc } from "./mail";

const NOW = "2026-11-27T15:00:00.000Z";

describe("ready-made emails", () => {
  it("tell the caseworker what's still needed, with the client's last initial only", () => {
    const s = seed();
    const pl = s.placements.find((p) => p.id === "pl-rob")!;
    const person = { ...s.people.find((p) => p.id === pl.personId)!, name: "Robert James Miller" };
    const cw = s.people.find((p) => p.id === pl.caseworkerId)!;
    const u = caseworkerUpdate(s, pl, person, cw);
    expect(u.subject).toBe(`Update on Robert M. from ${s.org.name}`);
    expect(u.text).toContain(`Hi ${cw.name.split(" ")[0]},`);
    expect(u.text).toContain("a photo ID, proof of income and the signed background check consent");
  });

  it("follow the application as it moves", () => {
    const s = seed();
    const pl = s.placements.find((p) => p.id === "pl-derrick")!;
    const person = s.people.find((p) => p.id === pl.personId)!;
    const cw = s.people.find((p) => p.id === pl.caseworkerId)!;
    expect(caseworkerUpdate(s, pl, person, cw).text).toMatch(/is approved/);
    expect(caseworkerUpdate(s, { ...pl, status: "moved_in" }, person, cw).text).toMatch(/has moved in/);
    expect(caseworkerUpdate(s, { ...pl, status: "declined" }, person, cw).text).toMatch(/weren't able to approve/);
    expect(incomeReminder(s, person).text).toContain(s.org.name);
    expect(caseworkerUpdate(s, pl, person, { ...cw, name: "Ms. Rosa Alvarez" }).text).toMatch(/^Hi Ms\. Alvarez,/);
    expect(callName({ ...cw, name: "Dana Ruiz" })).toBe("Dana");
    expect(callName({ ...cw, name: "Dr." })).toBe("Dr.");
  });
});

describe("sent emails on the inbox thread", () => {
  it("are marked as sent from CoBunk, with the email they belong to", () => {
    const s = seed();
    const p = s.people.find((x) => x.email)!;
    const next = logMessage(s, { personId: p.id, channel: "email", dir: "out", at: NOW, subject: "Hi", body: "Hello", via: "sent", mailId: "mail-1" });
    expect(next.messages.at(-1)).toMatchObject({ via: "sent", mailId: "mail-1", read: true });
    expect(next.activities.some((a) => a.text === `Email to ${p.name} (sent from CoBunk): Hello`)).toBe(true);
  });

  it("say how each email did, and never call a sample or test email delivered", () => {
    const base: OutboxDoc = { id: "m", kind: "message", subject: "s", text: "t", createdBy: "u", createdAt: NOW, status: "queued" };
    expect(mailState(undefined, "cloud").text).toBe("Sending…");
    expect(mailState({ ...base, status: "sent" }, "cloud")).toEqual({ text: "Sent", tone: "g" });
    expect(mailState({ ...base, status: "sent", test: true }, "cloud").text).toMatch(/not delivered/);
    expect(mailState({ ...base, status: "sent", test: true }, "local").text).toMatch(/Sample/);
    expect(mailState({ ...base, status: "blocked", error: "x" }, "cloud").tone).toBe("r");
  });
});
