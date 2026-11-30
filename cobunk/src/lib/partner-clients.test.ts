import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import type { AppState, Placement } from "./types";
import type { PayLink } from "./pay-links";
import { buildPartnerPage, partnerWrites } from "./partner";
import { giveNotice } from "./membership-end";
import { addPartnerMessage, clientNeeds, clientTrack, partnerClients, partnerMessage, partnerNotices, partnerThread, partnerTodos, streetOnly } from "./partner-clients";

const NOW = "2026-11-29T15:00:00.000Z";
const TODAY = "2026-11-29";

const pl = (x: Partial<Placement>): Placement => ({
  id: "pl-t", orgId: "org", personId: "p-t", source: "referral", step: 0, completed: [], checks: {}, fields: {}, screen: {}, status: "active", createdAt: NOW, savedAt: NOW, ...x,
});

const link = (s: AppState, x: Partial<PayLink>): PayLink => ({
  token: "tok-1", orgId: s.org.id, kind: "hold", personId: "p-derrick", placementId: "pl-derrick", houseId: "pine", amount: 250, orgName: s.org.name, houseAddress: "418 Pine St", payerName: "Derrick H.", createdAt: NOW, ...x,
});

describe("the client tracker", () => {
  it("fills up to the step they're on", () => {
    expect(clientTrack(pl({ step: 2, completed: [0, 1] }))).toEqual(["done", "done", "now", "next", "next", "next"]);
    expect(clientTrack(pl({ step: 0 }))).toEqual(["now", "next", "next", "next", "next", "next"]);
    // Approved is past Screening, as Members shows it, even before the step is moved on.
    expect(clientTrack(pl({ step: 3, completed: [0, 1, 2], decision: "approved" }))).toEqual(["done", "done", "done", "done", "now", "next"]);
  });

  it("is all done once they've moved in, and stops where a no or a withdrawal came", () => {
    expect(clientTrack(pl({ status: "moved_in", step: 5 }))).toEqual(Array(6).fill("done"));
    expect(clientTrack(pl({ status: "declined", decision: "declined", step: 3, completed: [0, 1, 2] }))).toEqual(["done", "done", "done", "stopped", "next", "next"]);
    expect(clientTrack(pl({ status: "withdrawn", step: 1, completed: [0] }))).toEqual(["done", "stopped", "next", "next", "next", "next"]);
  });

  it("lists what's still missing, in order, and nothing once it's closed", () => {
    expect(clientNeeds(pl({ step: 0 }))).toEqual(["Member Application"]);
    expect(clientNeeds(pl({ step: 2, checks: { applied: true, id: true }, fields: { moveIn: "2026-12-20" } }))).toEqual(["Proof of income", "Background check consent"]);
    expect(clientNeeds(pl({ step: 4, checks: { applied: true, id: true, income: true, consent: true, agreement: true }, fields: { moveIn: "2026-12-20" } }))).toEqual(["Deposit"]);
    expect(clientNeeds(pl({ status: "moved_in", step: 5 }))).toEqual([]);
  });
});

describe("a caseworker's clients", () => {
  it("are only the placements they referred, with no house numbers", () => {
    const s = seed();
    const clients = partnerClients(s, "p-alvarez", [], NOW);
    expect(clients.map((c) => c.id).sort()).toEqual(s.placements.filter((p) => p.caseworkerId === "p-alvarez").map((p) => p.id).sort());
    const derrick = clients.find((c) => c.id === "pl-derrick")!;
    expect(derrick.near).toBe(`${streetOnly("418 Pine St")}, ${s.houses.find((h) => h.id === "pine")!.city}`);
    expect(JSON.stringify(clients)).not.toContain("418 Pine");
    expect(derrick.track[4]).toBe("now");
  });

  it("carry the pay links for that placement: open ones, and paid ones for 60 days as receipts", () => {
    const s = seed();
    const links = [
      link(s, { token: "a" }),
      link(s, { token: "b", kind: "deposit", paidAt: "2026-11-20T10:00:00.000Z" }),
      link(s, { token: "c", paidAt: "2026-08-01T10:00:00.000Z" }),
      link(s, { token: "d", cancelledAt: NOW }),
      link(s, { token: "e", placementId: "pl-marcus" }),
    ];
    const derrick = partnerClients(s, "p-alvarez", links, NOW).find((c) => c.id === "pl-derrick")!;
    expect(derrick.pay.map((x) => x.token).sort()).toEqual(["a", "b"]);
  });

  it("show where the client's documents stand, without their signing links", () => {
    const s = seed();
    const withDoc: AppState = { ...s, docs: [...s.docs, { id: "d-x", orgId: s.org.id, title: "Membership Agreement", template: "agreement", personId: "p-derrick", status: "sent", sentOn: "2026-11-28", token: "secret-token", body: "", createdAt: NOW } as AppState["docs"][number]] };
    const derrick = partnerClients(withDoc, "p-alvarez", [], NOW).find((c) => c.id === "pl-derrick")!;
    expect(derrick.docs).toContainEqual({ title: "Membership Agreement", sentOn: "2026-11-28", signed: false });
    expect(JSON.stringify(derrick)).not.toContain("secret-token");
  });
});

describe("the rest of the partner page", () => {
  it("shows memberships ending for members they placed, and no one else's", () => {
    const s = seed();
    const MEMBER = "p-oak-1a";
    const base: AppState = {
      ...s,
      settings: { ...s.settings, notice: { days: 30 } },
      placements: [{ ...pl({ id: "pl-x", personId: MEMBER, caseworkerId: "p-alvarez", status: "moved_in", step: 5 }), orgId: s.org.id }, ...s.placements],
    };
    const given = giveNotice(base, { personId: MEMBER, by: "company", reason: "ongoing late payments", givenOn: TODAY, moveOutOn: "2026-12-29" }, NOW).state;
    expect(partnerNotices(given, "p-alvarez")).toEqual([expect.objectContaining({ name: s.people.find((p) => p.id === MEMBER)!.name, moveOutOn: "2026-12-29", by: "company" })]);
    expect(partnerNotices(given, "p-ortiz")).toEqual([]);
    // Their client list agrees with Members: housed, then moving out once notice is given (with the client's OK to share).
    const ok = (st: AppState): AppState => ({ ...st, placements: st.placements.map((p) => (p.id === "pl-x" ? { ...p, release: { at: NOW, how: "signed form" as const } } : p)) });
    expect(partnerClients(ok(base), "p-alvarez", [], NOW).find((c) => c.id === "pl-x")).toMatchObject({ stage: "housed", status: "Housed" });
    expect(partnerClients(ok(given), "p-alvarez", [], NOW).find((c) => c.id === "pl-x")).toMatchObject({ stage: "housed", status: "Moving out" });
    expect(JSON.stringify(partnerNotices(given, "p-alvarez"))).not.toMatch(/late payments/);
  });

  it("keeps their conversation with the team, and a message they send lands unread in the Message center", () => {
    const s = seed();
    const next = addPartnerMessage(s, "p-alvarez", "  Is the Pine room still open? ", NOW);
    const m = next.messages.at(-1)!;
    expect(m).toMatchObject({ personId: "p-alvarez", channel: "app", dir: "in", read: false, via: "received", body: "Is the Pine room still open?" });
    expect(partnerThread(next, "p-alvarez").at(-1)!.body).toBe("Is the Pine room still open?");
    // Only caseworkers, and never an empty message.
    expect(addPartnerMessage(s, "p-derrick", "Hi", NOW)).toBe(s);
    expect(addPartnerMessage(s, "p-alvarez", "  ", NOW)).toBe(s);
    expect(Object.keys(partnerMessage("org", "p-alvarez", "Hi", NOW)).sort()).toEqual(["at", "body", "channel", "dir", "id", "orgId", "personId", "read", "via"]);
  });

  it("puts what's past due first in Needs you", () => {
    const s = seed();
    const page = buildPartnerPage(s, "p-alvarez", [link(s, { token: "late", dueOn: "2026-11-20" }), link(s, { token: "soon", dueOn: "2026-12-10" })], NOW)!;
    const todos = partnerTodos({ ...page, toSign: [{ token: "t1", title: "Partner agreement", sentOn: TODAY }] }, TODAY);
    expect(todos[0]).toMatchObject({ key: "p-late", tone: "r", href: "/pay/late" });
    expect(todos.map((t) => t.kind)).toContain("sign");
  });

  it("saves a page that compares equal to itself, so team apps don't keep rewriting it", () => {
    const s = seed();
    const links = [link(s, {})];
    const page = buildPartnerPage(s, "p-alvarez", links, NOW)!;
    expect(partnerWrites(s, ["p-alvarez"], new Map([["p-alvarez", page]]), links)).toHaveLength(0);
    expect(partnerWrites(s, ["p-alvarez"], new Map([["p-alvarez", page]]), [])).toHaveLength(1);
  });
});
