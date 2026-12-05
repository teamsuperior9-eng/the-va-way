import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import type { AppState } from "./types";
import { houseMembers, houseMessageFor, houseRecipients, houseTemplates } from "./house-message";
import { afterHandSend, templateChoices } from "./message-center";

const NOW = "2026-11-28T15:00:00.000Z";
const fresh = (): AppState => ({ ...seed(), workflows: [], workflowRuns: [], toSend: [] });
const fullest = (s: AppState) => [...s.houses].sort((a, b) => houseMembers(s, b.id).length - houseMembers(s, a.id).length)[0];

describe("Message the house", () => {
  it("finds everyone living in the house, once each", () => {
    const s = fresh();
    const h = fullest(s);
    const m = houseMembers(s, h.id);
    const beds = h.rooms.flatMap((r) => r.beds).filter((b) => b.memberId);
    expect(m.length).toBeGreaterThan(1);
    expect(m.length).toBe(new Set(beds.map((b) => b.memberId)).size);
    expect(houseMembers(s, "nope")).toEqual([]);
  });

  it("says why a member can't get it, and leaves out anyone who already got the template", () => {
    let s = fresh();
    const h = fullest(s);
    const [a, b] = houseMembers(s, h.id);
    s = { ...s, people: s.people.map((p) => (p.id === a.id ? { ...p, email: undefined } : p.id === b.id ? { ...p, textOk: false } : p)) };
    expect(houseRecipients(s, h.id, "email", NOW).find((r) => r.p.id === a.id)?.why).toBe("No email");
    expect(houseRecipients(s, h.id, "text", NOW).find((r) => r.p.id === b.id)?.why).toBe("No text consent");
    const key = templateChoices(undefined, "email").find((x) => x.group === "members")!.key;
    const c = houseMembers(s, h.id)[2] ?? b;
    s = afterHandSend({ ...s, messages: [...s.messages, { id: "m-x", orgId: s.org.id, personId: c.id, channel: "email", dir: "out", at: NOW, body: "x", template: key, read: true, via: "sent" }] }, c.id, key, "email", "Me", NOW);
    expect(houseRecipients(s, h.id, "email", NOW, key).find((r) => r.p.id === c.id)?.already).toMatch(/sent this by hand/);
  });

  it("offers only templates written to members", () => {
    const t = houseTemplates(undefined, "email");
    expect(t.some((x) => x.key === "house-reminder")).toBe(true);
    expect(t.some((x) => x.key === "lp-02-2")).toBe(true);
    expect(t.some((x) => x.group === "partners" || x.group === "owners" || x.key === "lp-03-1")).toBe(false);
  });

  it("fills each member's own copy from their own record", () => {
    const s = fresh();
    const h = fullest(s);
    const [a, b] = houseMembers(s, h.id);
    const m = { subject: "House meeting, {first_name}", body: "Hi {first_name}, house meeting Sunday at 6." };
    const ca = houseMessageFor(s, a, m, "email", NOW);
    const cb = houseMessageFor(s, b, m, "text", NOW);
    expect(ca.subject).toBe(`House meeting, ${a.name.split(" ")[0]}`);
    expect(ca.body).toBe(`Hi ${a.name.split(" ")[0]}, house meeting Sunday at 6.`);
    expect(cb.subject).toBeUndefined();
    expect(cb.body.startsWith(`Hi ${b.name.split(" ")[0]},`)).toBe(true);
    expect(ca.missing).toEqual([]);
    expect(houseMessageFor(s, a, { subject: "x", body: "Bring [Item to bring]" }, "email", NOW).missing).toEqual(["[Item to bring]"]);
  });
});
