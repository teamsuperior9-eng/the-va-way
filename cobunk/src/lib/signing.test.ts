import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import { docDraft } from "./doc-drafts";
import { buildPortal } from "./portal";
import { applySignatures, bodyProblem, fingerprint, needsCountersign, newToken, sendForSigning, signRequestFor, signatureProblem, signingMessage, type SignRequest } from "./signing";
import type { AppState } from "./types";

const NOW = "2026-11-27T15:00:00.000Z";
const LATER = "2026-11-28T16:30:00.000Z";

function memberWithRent(s: AppState) {
  const a = s.accounts.find((x) => x.personId && x.payer === "member" && !x.endOn)!;
  return { personId: a.personId!, houseId: a.houseId };
}

async function sent(template: string, who?: { personId: string; houseId?: string }) {
  const s = seed();
  const w = who ?? memberWithRent(s);
  const body = docDraft(s, template, s.people.find((p) => p.id === w.personId), s.houses.find((h) => h.id === w.houseId));
  const input = { docId: "doc-1", template, personId: w.personId, houseId: w.houseId, body, hash: await fingerprint(body), token: newToken() };
  const state = sendForSigning(s, input, NOW);
  const doc = state.docs[0];
  return { state, doc, req: signRequestFor(state, doc, NOW) };
}

describe("document drafts", () => {
  it("fill in the member's fee, the house and the company's fees", () => {
    const s = seed();
    const w = memberWithRent(s);
    const p = s.people.find((x) => x.id === w.personId)!;
    const h = s.houses.find((x) => x.id === w.houseId)!;
    const a = s.accounts.find((x) => x.personId === w.personId && !x.endOn)!;
    const text = docDraft(s, "membership", p, h);
    expect(text).toContain(p.name);
    expect(text).toContain(h.address);
    expect(text).toContain(`$${a.amount.toLocaleString("en-US")}`);
    expect(text).toContain(`$${s.settings.money.lateFee}`);
    expect(text).toContain(s.org.name);
  });

  it("has a draft for every document you can send, and the house rules that are on", () => {
    const s = seed();
    for (const key of ["membership", "rules", "inspection", "consent", "application", "lease", "permission"]) {
      expect(bodyProblem(docDraft(s, key))).toBeNull();
    }
    const on = s.settings.houseRules.filter((r) => r.on);
    expect(docDraft(s, "rules")).toContain(on[0].t);
  });
});

describe("e-signing", () => {
  it("makes a long random link key and a fingerprint that changes with the text", async () => {
    const a = newToken();
    expect(a).toMatch(/^[A-Za-z0-9]{32}$/);
    expect(newToken()).not.toBe(a);
    expect(await fingerprint("Agreement")).toMatch(/^[0-9a-f]{64}$/);
    expect(await fingerprint("Agreement")).not.toBe(await fingerprint("Agreement."));
  });

  it("checks a typed signature", () => {
    expect(signatureProblem("Dana Kim", true)).toBeNull();
    expect(signatureProblem("D", true)).toMatch(/full name/);
    expect(signatureProblem("12345", true)).toMatch(/full name/);
    expect(signatureProblem("Dana Kim", false)).toMatch(/agree/);
  });

  it("sends the exact text with its fingerprint, for the person it's for", async () => {
    const { state, doc, req } = await sent("membership");
    expect(doc.status).toBe("sent");
    expect(req).toMatchObject({ token: doc.token, docId: doc.id, orgId: state.org.id, body: doc.body, hash: doc.hash, both: false });
    expect(req.signerName).toBe(state.people.find((p) => p.id === doc.personId)!.name);
    expect(await fingerprint(req.body)).toBe(req.hash);
  });

  it("shows it in the member's app until it's signed", async () => {
    const { state, doc } = await sent("membership");
    expect(buildPortal(state, doc.personId!)!.toSign).toEqual([{ token: doc.token, title: doc.title, sentOn: "2026-11-27" }]);
    const signed = applySignatures(state, [{ ...signRequestFor(state, doc, NOW), signedName: "Dana Kim", signedAt: LATER, agreed: true }], LATER);
    expect(buildPortal(signed, doc.personId!)!.toSign).toBeUndefined();
  });

  it("marks it opened, then signed with their name and the server's time, once", async () => {
    const { state, doc, req } = await sent("membership");
    const opened = applySignatures(state, [{ ...req, openedAt: NOW }], NOW);
    expect(opened.docs[0].status).toBe("opened");
    const r: SignRequest = { ...req, openedAt: NOW, signedName: "Dana Kim", signedAt: LATER, agreed: true };
    const signed = applySignatures(opened, [r], LATER);
    expect(signed.docs[0]).toMatchObject({ status: "signed", signedName: "Dana Kim", signedAt: LATER, signedOn: "2026-11-28" });
    expect(signed.activities[0].id).toBe(`a-sign-${doc.id}`);
    expect(applySignatures(signed, [r], LATER)).toBe(signed);
  });

  it("ignores a request that doesn't match the document's link", async () => {
    const { state, req } = await sent("membership");
    expect(applySignatures(state, [{ ...req, token: "someone-elses", signedName: "X Y", signedAt: LATER }], LATER)).toBe(state);
  });

  it("waits for the team to countersign a lease, then it's signed by both", async () => {
    const s = seed();
    const landlord = s.people.find((p) => p.roles.includes("landlord"))!;
    const { state, req } = await sent("lease", { personId: landlord.id });
    expect(req.both).toBe(true);
    const theirs = applySignatures(state, [{ ...req, signedName: landlord.name, signedAt: LATER, agreed: true }], LATER);
    expect(theirs.docs[0].status).toBe("signed");
    expect(needsCountersign(theirs.docs[0])).toBe(true);
    const both = applySignatures(theirs, [{ ...req, signedName: landlord.name, signedAt: LATER, agreed: true, teamName: "Alex Rivera", teamSignedAt: LATER }], LATER);
    expect(both.docs[0]).toMatchObject({ status: "signed_both", teamName: "Alex Rivera" });
    expect(needsCountersign(both.docs[0])).toBe(false);
  });

  it("writes a message with the link", async () => {
    const { state, doc } = await sent("membership");
    const msg = signingMessage(state, doc, "Ms. Alvarez", "https://app.example/sign/abc", { memberApp: true });
    expect(msg).toContain("Hi Ms. Alvarez,");
    expect(msg).toContain("https://app.example/sign/abc");
    expect(msg).toContain("member app");
  });
});
