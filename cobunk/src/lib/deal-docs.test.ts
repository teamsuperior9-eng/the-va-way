import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import { addDoc, setDocStatus } from "./ops-run";
import { signedDealDoc, tickDealFromDoc } from "./deal-docs";
import type { AppState } from "./types";

const NOW = "2026-11-30T15:00:00.000Z";

/** A fresh lease deal with nothing signed and no documents for its house. */
function open(): { s: AppState; dealId: string; houseId: string; ownerId: string } {
  const base = seed();
  const d = base.deals[0];
  const s: AppState = {
    ...base,
    deals: base.deals.map((x) => (x.id === d.id ? { ...x, mode: "lease", status: "active", fields: { ...x.fields, leaseSigned: "", permissionSigned: "" } } : x)),
    docs: base.docs.filter((x) => x.houseId !== d.houseId && x.dealId !== d.id),
  };
  return { s, dealId: d.id, houseId: d.houseId, ownerId: d.ownerId };
}

const deal = (s: AppState, id: string) => s.deals.find((x) => x.id === id)!;

describe("deal documents signed in CoBunk", () => {
  it("ticks the lease when the landlord signs it, and logs why", () => {
    const { s, dealId, houseId, ownerId } = open();
    const r = addDoc(s, { template: "lease", title: "Company lease", personId: ownerId, houseId, status: "sent" }, NOW);
    const next = setDocStatus(r.state, r.docId, "signed", NOW);
    expect(deal(next, dealId).fields.leaseSigned).toBe("Yes");
    expect(deal(next, dealId).fields.permissionSigned).toBe("");
    expect(next.activities.some((a) => a.dealId === dealId && a.text.includes("signed in CoBunk"))).toBe(true);
  });

  it("ticks the permission letter sent from the deal", () => {
    const { s, dealId, houseId, ownerId } = open();
    const r = addDoc(s, { template: "permission", personId: ownerId, houseId, dealId, status: "sent" }, NOW);
    expect(deal(setDocStatus(r.state, r.docId, "signed", NOW), dealId).fields.permissionSigned).toBe("Yes");
  });

  it("leaves the deal alone for other documents, other landlords and unsigned ones", () => {
    const { s, dealId, houseId, ownerId } = open();
    const other = addDoc(s, { template: "custom", title: "Welcome letter", personId: ownerId, houseId, status: "signed" }, NOW);
    expect(deal(tickDealFromDoc(other.state, other.docId, NOW), dealId).fields.leaseSigned).toBe("");
    const someoneElse = addDoc(s, { template: "lease", personId: "p-nobody", houseId, status: "signed" }, NOW);
    expect(deal(tickDealFromDoc(someoneElse.state, someoneElse.docId, NOW), dealId).fields.leaseSigned).toBe("");
    const opened = addDoc(s, { template: "lease", personId: ownerId, houseId, status: "opened" }, NOW);
    expect(deal(tickDealFromDoc(opened.state, opened.docId, NOW), dealId).fields.leaseSigned).toBe("");
  });

  it("keeps a paper lease ticked by hand, and never adds a second log line", () => {
    const { s, dealId, houseId, ownerId } = open();
    const ticked = { ...s, deals: s.deals.map((x) => (x.id === dealId ? { ...x, fields: { ...x.fields, leaseSigned: "Yes" } } : x)) };
    const r = addDoc(ticked, { template: "lease", personId: ownerId, houseId, status: "signed" }, NOW);
    const next = tickDealFromDoc(r.state, r.docId, NOW);
    expect(next).toBe(r.state);
  });

  it("finds the signed lease for the deal", () => {
    const { s, dealId, houseId, ownerId } = open();
    const r = addDoc(s, { template: "lease", personId: ownerId, houseId, status: "signed_both" }, NOW);
    expect(signedDealDoc(r.state, deal(r.state, dealId), "lease")?.id).toBe(r.docId);
    expect(signedDealDoc(r.state, deal(r.state, dealId), "permission")).toBeUndefined();
  });
});
