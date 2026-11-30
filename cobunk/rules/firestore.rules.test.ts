// Tests for firestore.rules. Run with `npm run test:rules` (starts the Firestore emulator).

import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, collectionGroup, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, Timestamp, updateDoc, where, writeBatch, type Firestore } from "firebase/firestore";

let env: RulesTestEnvironment;
const ORG = "sunrise-abc234";
const NOW = "2026-11-27T18:00:00.000Z";

type Who = { uid: string; email: string; verified?: boolean };
const ANA: Who = { uid: "ana", email: "ana@example.com", verified: true }; // owner
const VIC: Who = { uid: "vic", email: "vic@example.com", verified: true }; // VA
const MAX: Who = { uid: "max", email: "max@example.com", verified: true }; // house manager
const JOY: Who = { uid: "joy", email: "joy@example.com", verified: true }; // invited as bookkeeper
const EVE: Who = { uid: "eve", email: "eve@example.com", verified: true }; // not on the team

const db = (w: Who): Firestore => env.authenticatedContext(w.uid, { email: w.email, email_verified: !!w.verified }).firestore() as unknown as Firestore;
const member = (w: Who, role: string) => ({ uid: w.uid, email: w.email, name: w.uid, role, joinedAt: NOW });

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-cobunk",
    firestore: { rules: readFileSync("firestore.rules", "utf8"), host: "127.0.0.1", port: 8180 },
  });
});
afterAll(async () => env?.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const d = ctx.firestore() as unknown as Firestore;
    await setDoc(doc(d, "orgs", ORG), { name: "Sunrise", city: "Riverside", ownerName: "Ana", createdBy: ANA.uid, createdAt: NOW });
    await setDoc(doc(d, "orgs", ORG, "members", ANA.uid), member(ANA, "owner"));
    await setDoc(doc(d, "orgs", ORG, "members", VIC.uid), member(VIC, "va"));
    await setDoc(doc(d, "orgs", ORG, "members", MAX.uid), member(MAX, "manager"));
    await setDoc(doc(d, "orgs", ORG, "invites", JOY.email), { email: JOY.email, role: "bookkeeper", orgName: "Sunrise", invitedBy: "Ana", createdAt: NOW });
    await setDoc(doc(d, "orgs", ORG, "houses", "oak"), { id: "oak", orgId: ORG, address: "77 Oak Ct", _o: 0 });
    await setDoc(doc(d, "orgs", ORG, "meta", "settings"), { version: 4, settings: { deposit: 300 } });
  });
});

describe("creating a company", () => {
  it("lets you create one with yourself as owner, then fill it", async () => {
    const d = db(EVE);
    const b = writeBatch(d);
    b.set(doc(d, "orgs", "eve-co"), { name: "Eve Co", city: "", ownerName: "Eve", createdBy: EVE.uid, createdAt: NOW, trialStart: serverTimestamp() });
    b.set(doc(d, "orgs", "eve-co", "members", EVE.uid), member(EVE, "owner"));
    await assertSucceeds(b.commit());
    await assertSucceeds(setDoc(doc(d, "orgs", "eve-co", "meta", "settings"), { version: 4, settings: {} }));
    await assertSucceeds(setDoc(doc(d, "orgs", "eve-co", "houses", "h1"), { id: "h1", orgId: "eve-co", _o: 0 }));
  });

  it("won't let you join an existing company by creating it again", async () => {
    const d = db(EVE);
    const b = writeBatch(d);
    b.set(doc(d, "orgs", ORG), { name: "Mine now", city: "", ownerName: "Eve", createdBy: EVE.uid, createdAt: NOW });
    b.set(doc(d, "orgs", ORG, "members", EVE.uid), member(EVE, "owner"));
    await assertFails(b.commit());
    await assertFails(setDoc(doc(d, "orgs", ORG, "members", EVE.uid), member(EVE, "owner")));
  });

  it("needs the founder to be the owner", async () => {
    const d = db(EVE);
    const b = writeBatch(d);
    b.set(doc(d, "orgs", "eve-co"), { name: "Eve Co", city: "", ownerName: "Eve", createdBy: EVE.uid, createdAt: NOW, trialStart: serverTimestamp() });
    b.set(doc(d, "orgs", "eve-co", "members", EVE.uid), member(EVE, "va"));
    await assertFails(b.commit());
  });

  it("starts the free trial by the server's clock, not the app's", async () => {
    const d = db(EVE);
    for (const trialStart of [undefined, Timestamp.fromMillis(Date.now() + 365 * 86_400_000)]) {
      const b = writeBatch(d);
      b.set(doc(d, "orgs", "eve-co"), { name: "Eve Co", city: "", ownerName: "Eve", createdBy: EVE.uid, createdAt: NOW, ...(trialStart ? { trialStart } : {}) });
      b.set(doc(d, "orgs", "eve-co", "members", EVE.uid), member(EVE, "owner"));
      await assertFails(b.commit());
    }
  });
});

describe("company data", () => {
  it("is hidden from people outside the company", async () => {
    const d = db(EVE);
    await assertFails(getDoc(doc(d, "orgs", ORG)));
    await assertFails(getDoc(doc(d, "orgs", ORG, "houses", "oak")));
    await assertFails(setDoc(doc(d, "orgs", ORG, "houses", "x"), { id: "x", orgId: ORG }));
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore() as unknown as Firestore, "orgs", ORG, "houses", "oak")));
  });

  it("can be read and changed by anyone on the team, inside their own company", async () => {
    const d = db(MAX);
    await assertSucceeds(getDoc(doc(d, "orgs", ORG, "houses", "oak")));
    await assertSucceeds(setDoc(doc(d, "orgs", ORG, "tasks", "t1"), { id: "t1", orgId: ORG, title: "Smoke alarm" }));
    await assertSucceeds(deleteDoc(doc(d, "orgs", ORG, "tasks", "t1")));
    await assertFails(setDoc(doc(d, "orgs", ORG, "tasks", "t2"), { id: "t2", orgId: "other-co" }));
  });

  it("lets the team edit, copy and delete documents to send, and nobody else", async () => {
    // What the Documents editor writes: the whole source document, its fields and signers in it.
    const field = { id: "f1", type: "signature", page: 1, x: 12, y: 40, w: 30, h: 3.3, label: "Member signature", required: true, role: "member", binding: "none", prefill: "editable" };
    const src = { id: "src1", orgId: ORG, title: "Pet agreement", category: "members", body: "# Pet agreement\n\nPets are welcome.", fields: [field], extraPages: 0, roles: ["member", "company"], inOrder: true, createdAt: NOW, updatedAt: NOW, _o: 0 };
    for (const w of [ANA, VIC, MAX]) {
      const d = db(w);
      await assertSucceeds(setDoc(doc(d, "orgs", ORG, "docSources", "src1"), src));
      await assertSucceeds(setDoc(doc(d, "orgs", ORG, "docSources", "src1"), { ...src, fields: [{ ...field, x: 20 }], updatedAt: "2026-11-28T10:00:00.000Z" }));
      await assertSucceeds(setDoc(doc(d, "orgs", ORG, "docSources", "src2"), { ...src, id: "src2", title: "Pet agreement (copy)", _o: 1 }));
      await assertSucceeds(deleteDoc(doc(d, "orgs", ORG, "docSources", "src2")));
    }
    await assertFails(setDoc(doc(db(ANA), "orgs", ORG, "docSources", "src3"), { ...src, id: "src3", orgId: "other-co" }));
    const eve = db(EVE);
    await assertFails(getDoc(doc(eve, "orgs", ORG, "docSources", "src1")));
    await assertFails(setDoc(doc(eve, "orgs", ORG, "docSources", "src1"), { ...src, title: "Mine" }));
    await assertFails(deleteDoc(doc(eve, "orgs", ORG, "docSources", "src1")));
  });

  it("keeps settings to owners and VAs", async () => {
    await assertSucceeds(setDoc(doc(db(VIC), "orgs", ORG, "meta", "settings"), { version: 4, settings: { deposit: 350 } }));
    await assertFails(setDoc(doc(db(MAX), "orgs", ORG, "meta", "settings"), { version: 4, settings: { deposit: 1 } }));
    await assertSucceeds(getDoc(doc(db(MAX), "orgs", ORG, "meta", "settings")));
  });

  it("keeps the company details to owners", async () => {
    await assertSucceeds(setDoc(doc(db(ANA), "orgs", ORG), { name: "Sunrise Homes", city: "Riverside", ownerName: "Ana", createdBy: ANA.uid, createdAt: NOW }));
    await assertFails(setDoc(doc(db(VIC), "orgs", ORG), { name: "VA Co", city: "", ownerName: "Ana", createdBy: ANA.uid, createdAt: NOW }));
  });
});

describe("the team", () => {
  it("lets only owners invite people", async () => {
    const i = { email: "new@example.com", role: "va", orgName: "Sunrise", invitedBy: "Ana", createdAt: NOW };
    await assertSucceeds(setDoc(doc(db(ANA), "orgs", ORG, "invites", i.email), i));
    await assertFails(setDoc(doc(db(VIC), "orgs", ORG, "invites", "x@example.com"), { ...i, email: "x@example.com" }));
  });

  it("can't be changed through the general record rules", async () => {
    await assertFails(setDoc(doc(db(VIC), "orgs", ORG, "members", VIC.uid), member(VIC, "owner")));
    await assertFails(setDoc(doc(db(VIC), "orgs", ORG, "invites", EVE.email), { email: EVE.email, role: "owner", orgName: "x", invitedBy: "x", createdAt: NOW }));
  });

  it("lets the invited person join with their role, using up the invite", async () => {
    const d = db(JOY);
    const b = writeBatch(d);
    b.set(doc(d, "orgs", ORG, "members", JOY.uid), member(JOY, "bookkeeper"));
    b.delete(doc(d, "orgs", ORG, "invites", JOY.email));
    await assertSucceeds(b.commit());
    await assertSucceeds(getDoc(doc(d, "orgs", ORG, "houses", "oak")));
  });

  it("won't let anyone join with a different role, a kept invite, someone else's invite or an unconfirmed email", async () => {
    const tries: [Who, string, boolean][] = [
      [JOY, "owner", true],
      [EVE, "bookkeeper", true],
      [{ ...JOY, verified: false }, "bookkeeper", true],
    ];
    for (const [w, role, useUp] of tries) {
      const d = db(w);
      const b = writeBatch(d);
      b.set(doc(d, "orgs", ORG, "members", w.uid), member(w, role));
      if (useUp) b.delete(doc(d, "orgs", ORG, "invites", JOY.email));
      await assertFails(b.commit());
    }
    await assertFails(setDoc(doc(db(JOY), "orgs", ORG, "members", JOY.uid), member(JOY, "bookkeeper")));
  });

  it("lets owners change roles and remove people, but not themselves", async () => {
    await assertSucceeds(setDoc(doc(db(ANA), "orgs", ORG, "members", MAX.uid), member(MAX, "bookkeeper")));
    await assertFails(setDoc(doc(db(ANA), "orgs", ORG, "members", ANA.uid), member(ANA, "va")));
    await assertFails(setDoc(doc(db(VIC), "orgs", ORG, "members", MAX.uid), member(MAX, "owner")));
    await assertFails(setDoc(doc(db(VIC), "orgs", ORG, "members", VIC.uid), member(VIC, "owner")));
    await assertSucceeds(setDoc(doc(db(VIC), "orgs", ORG, "members", VIC.uid), { ...member(VIC, "va"), name: "Victor" }));
    await assertFails(deleteDoc(doc(db(ANA), "orgs", ORG, "members", ANA.uid)));
    await assertSucceeds(deleteDoc(doc(db(MAX), "orgs", ORG, "members", MAX.uid)));
    await assertSucceeds(deleteDoc(doc(db(ANA), "orgs", ORG, "members", VIC.uid)));
  });

  it("lets you find your own companies and invites, and nobody else's", async () => {
    await assertSucceeds(getDocs(query(collectionGroup(db(VIC), "members"), where("uid", "==", VIC.uid))));
    await assertFails(getDocs(query(collectionGroup(db(EVE), "members"), where("uid", "==", VIC.uid))));
    await assertSucceeds(getDocs(query(collectionGroup(db(JOY), "invites"), where("email", "==", JOY.email))));
    await assertFails(getDocs(query(collectionGroup(db(EVE), "invites"), where("email", "==", JOY.email))));
  });
});

describe("the member app", () => {
  const ROY: Who = { uid: "roy", email: "roy@example.com", verified: true }; // a member with access
  const LEE: Who = { uid: "lee", email: "lee@example.com", verified: true }; // invited to the member app
  const resident = (w: Who, personId: string) => ({ uid: w.uid, email: w.email, name: w.uid, personId, joinedAt: NOW });
  const repair = (id: string, extra: Record<string, unknown> = {}) => ({
    id, orgId: ORG, houseId: "oak", title: "Sink drips", where: "Kitchen", from: "member", whose: "ours", status: "new",
    memberId: "p-roy", reportedBy: ROY.uid, createdAt: NOW, _o: -1, ...extra,
  });

  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const d = ctx.firestore() as unknown as Firestore;
      await setDoc(doc(d, "orgs", ORG, "residents", ROY.uid), resident(ROY, "p-roy"));
      await setDoc(doc(d, "orgs", ORG, "residentInvites", LEE.email), { email: LEE.email, personId: "p-lee", name: "Lee", orgName: "Sunrise", invitedBy: "Max", createdAt: NOW });
      await setDoc(doc(d, "orgs", ORG, "portal", "p-roy"), { personId: "p-roy", name: "Roy", house: { id: "oak", address: "77 Oak Ct" } });
      await setDoc(doc(d, "orgs", ORG, "portal", "p-lee"), { personId: "p-lee", name: "Lee", house: { id: "elm", address: "12 Elm St" } });
    });
  });

  it("shows a member their own page and the company's name, and nothing else", async () => {
    const d = db(ROY);
    await assertSucceeds(getDoc(doc(d, "orgs", ORG)));
    await assertSucceeds(getDoc(doc(d, "orgs", ORG, "portal", "p-roy")));
    await assertFails(getDoc(doc(d, "orgs", ORG, "portal", "p-lee")));
    await assertFails(getDoc(doc(d, "orgs", ORG, "houses", "oak")));
    await assertFails(getDoc(doc(d, "orgs", ORG, "meta", "settings")));
    await assertFails(getDoc(doc(d, "orgs", ORG, "members", ANA.uid)));
    await assertFails(setDoc(doc(d, "orgs", ORG, "portal", "p-roy"), { personId: "p-roy", name: "Roy", house: { id: "oak" }, payHow: "free" }));
    await assertFails(setDoc(doc(d, "orgs", ORG, "tasks", "t9"), { id: "t9", orgId: ORG }));
  });

  it("shows the team and members whether rent can be paid online, and lets only the server change it", async () => {
    const ok = { accountId: "acct_1", ready: true, detailsSubmitted: true, chargesEnabled: true, payoutsEnabled: true, updatedAt: NOW };
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore() as unknown as Firestore, "orgs", ORG, "stripe", "account"), ok);
    });
    await assertSucceeds(getDoc(doc(db(ROY), "orgs", ORG, "stripe", "account")));
    await assertSucceeds(getDoc(doc(db(MAX), "orgs", ORG, "stripe", "account")));
    await assertFails(getDoc(doc(db(EVE), "orgs", ORG, "stripe", "account")));
    await assertFails(setDoc(doc(db(ANA), "orgs", ORG, "stripe", "account"), { ...ok, accountId: "acct_mine" }));
    await assertFails(setDoc(doc(db(ROY), "orgs", ORG, "stripe", "account"), ok));
    await assertFails(deleteDoc(doc(db(ANA), "orgs", ORG, "stripe", "account")));
  });

  it("lets a member send a repair request for their own house only", async () => {
    const d = db(ROY);
    await assertSucceeds(setDoc(doc(d, "orgs", ORG, "repairs", "r1"), repair("r1", { note: "Under the sink" })));
    const bad: Record<string, unknown>[] = [
      { houseId: "elm" },
      { memberId: "p-lee" },
      { reportedBy: "someone" },
      { status: "done" },
      { whose: "landlord" },
      { cost: 500 },
      { title: "" },
    ];
    for (const extra of bad) await assertFails(setDoc(doc(d, "orgs", ORG, "repairs", "r2"), repair("r2", extra)));
    // Can't read or change repairs once sent; the portal shows their status.
    await assertFails(getDoc(doc(d, "orgs", ORG, "repairs", "r1")));
    await assertFails(setDoc(doc(d, "orgs", ORG, "repairs", "r1"), repair("r1", { title: "Changed" })));
    await assertFails(deleteDoc(doc(d, "orgs", ORG, "repairs", "r1")));
    await assertFails(setDoc(doc(db(EVE), "orgs", ORG, "repairs", "r3"), repair("r3", { reportedBy: EVE.uid })));
  });

  it("lets a member message the team as themselves, and not read or change messages", async () => {
    const msg = (id: string, extra: Record<string, unknown> = {}) => ({
      id, orgId: ORG, personId: "p-roy", channel: "app", dir: "in", at: NOW, body: "Is the washer fixed?", houseId: "oak", read: false, via: "received", _o: 1, ...extra,
    });
    const d = db(ROY);
    await assertSucceeds(setDoc(doc(d, "orgs", ORG, "messages", "m1"), msg("m1")));
    const bad: Record<string, unknown>[] = [
      { personId: "p-lee" },
      { channel: "text" },
      { dir: "out" },
      { read: true },
      { via: "sent" },
      { houseId: "elm" },
      { body: "" },
      { body: "x".repeat(2001) },
      { template: "lp-01" },
      { notice: { moveOutOn: "Dec 31", reason: "" } },
      { notice: { moveOutOn: "2026-12-31", reason: "x".repeat(201) } },
      { notice: { moveOutOn: "2026-12-31", reason: "", noticeId: "nt1" } },
      { notice: "2026-12-31" },
    ];
    for (const extra of bad) await assertFails(setDoc(doc(d, "orgs", ORG, "messages", "m2"), msg("m2", extra)));
    // Their written notice from the member app: a move-out date and a short reason.
    await assertSucceeds(setDoc(doc(d, "orgs", ORG, "messages", "m4"), msg("m4", { notice: { moveOutOn: "2026-12-31", reason: "moving closer to work" } })));
    await assertFails(getDoc(doc(d, "orgs", ORG, "messages", "m1")));
    await assertFails(setDoc(doc(d, "orgs", ORG, "messages", "m1"), msg("m1", { body: "Changed" })));
    await assertFails(deleteDoc(doc(d, "orgs", ORG, "messages", "m1")));
    await assertFails(setDoc(doc(db(EVE), "orgs", ORG, "messages", "m3"), msg("m3")));
  });

  it("lets a member read their own saved card, and only the server change it", async () => {
    const card = { personId: "p-roy", autopay: true, card: { brand: "visa", last4: "4242", expMonth: 12, expYear: 2029 }, updatedAt: NOW };
    await env.withSecurityRulesDisabled(async (ctx) => {
      const f = ctx.firestore() as unknown as Firestore;
      await setDoc(doc(f, "orgs", ORG, "memberPay", "p-roy"), card);
      await setDoc(doc(f, "orgs", ORG, "memberPay", "p-lee"), { ...card, personId: "p-lee" });
    });
    const d = db(ROY);
    await assertSucceeds(getDoc(doc(d, "orgs", ORG, "memberPay", "p-roy")));
    await assertFails(getDoc(doc(d, "orgs", ORG, "memberPay", "p-lee")));
    await assertFails(setDoc(doc(d, "orgs", ORG, "memberPay", "p-roy"), { ...card, autopay: false }));
    await assertFails(deleteDoc(doc(d, "orgs", ORG, "memberPay", "p-roy")));
    await assertSucceeds(getDoc(doc(db(MAX), "orgs", ORG, "memberPay", "p-roy")));
    await assertFails(setDoc(doc(db(MAX), "orgs", ORG, "memberPay", "p-roy"), { ...card, autopay: false }));
    await assertFails(getDoc(doc(db(EVE), "orgs", ORG, "memberPay", "p-roy")));
  });

  it("lets a member add up to 3 photos from their own folder", async () => {
    const d = db(ROY);
    const mine = (n: number) => `orgs/${ORG}/fromMembers/${ROY.uid}/f${n}/sink.jpg`;
    await assertSucceeds(setDoc(doc(d, "orgs", ORG, "repairs", "r4"), repair("r4", { photos: [mine(1), mine(2), mine(3)] })));
    await assertFails(setDoc(doc(d, "orgs", ORG, "repairs", "r5"), repair("r5", { photos: [mine(1), mine(2), mine(3), mine(4)] })));
    await assertFails(setDoc(doc(d, "orgs", ORG, "repairs", "r6"), repair("r6", { photos: [`orgs/${ORG}/office/f1/id.pdf`] })));
    await assertFails(setDoc(doc(d, "orgs", ORG, "repairs", "r7"), repair("r7", { photos: [`orgs/${ORG}/fromMembers/lee/f1/x.jpg`] })));
    await assertFails(setDoc(doc(d, "orgs", ORG, "repairs", "r8"), repair("r8", { photos: "not a list" })));
  });

  it("lets owners, VAs and house managers invite members, not bookkeepers or members", async () => {
    const i = (email: string) => ({ email, personId: "p-x", name: "X", orgName: "Sunrise", invitedBy: "Max", createdAt: NOW });
    await assertSucceeds(setDoc(doc(db(MAX), "orgs", ORG, "residentInvites", "x@example.com"), i("x@example.com")));
    await env.withSecurityRulesDisabled(async (ctx) => setDoc(doc(ctx.firestore() as unknown as Firestore, "orgs", ORG, "members", JOY.uid), member(JOY, "bookkeeper")));
    await assertFails(setDoc(doc(db(JOY), "orgs", ORG, "residentInvites", "y@example.com"), i("y@example.com")));
    await assertFails(setDoc(doc(db(ROY), "orgs", ORG, "residentInvites", "z@example.com"), i("z@example.com")));
    // Team invites stay owner-only, and the generic rule can't make residents.
    await assertFails(setDoc(doc(db(MAX), "orgs", ORG, "residents", EVE.uid), resident(EVE, "p-roy")));
  });

  it("lets the invited member join as their own person, using up the invite", async () => {
    const d = db(LEE);
    const wrong = writeBatch(d);
    wrong.set(doc(d, "orgs", ORG, "residents", LEE.uid), resident(LEE, "p-roy"));
    wrong.delete(doc(d, "orgs", ORG, "residentInvites", LEE.email));
    await assertFails(wrong.commit());
    await assertFails(setDoc(doc(d, "orgs", ORG, "residents", LEE.uid), resident(LEE, "p-lee")));
    const unconfirmed = db({ ...LEE, verified: false });
    const u = writeBatch(unconfirmed);
    u.set(doc(unconfirmed, "orgs", ORG, "residents", LEE.uid), resident(LEE, "p-lee"));
    u.delete(doc(unconfirmed, "orgs", ORG, "residentInvites", LEE.email));
    await assertFails(u.commit());
    const b = writeBatch(d);
    b.set(doc(d, "orgs", ORG, "residents", LEE.uid), resident(LEE, "p-lee"));
    b.delete(doc(d, "orgs", ORG, "residentInvites", LEE.email));
    await assertSucceeds(b.commit());
    await assertSucceeds(getDoc(doc(d, "orgs", ORG, "portal", "p-lee")));
    // A member never becomes part of the team.
    await assertFails(getDoc(doc(d, "orgs", ORG, "houses", "oak")));
  });

  it("lets a member find their homes and invites, and the team remove access", async () => {
    await assertSucceeds(getDocs(query(collectionGroup(db(ROY), "residents"), where("uid", "==", ROY.uid))));
    await assertFails(getDocs(query(collectionGroup(db(EVE), "residents"), where("uid", "==", ROY.uid))));
    await assertSucceeds(getDocs(query(collectionGroup(db(LEE), "residentInvites"), where("email", "==", LEE.email))));
    await assertFails(getDocs(query(collectionGroup(db(EVE), "residentInvites"), where("email", "==", LEE.email))));
    await assertFails(deleteDoc(doc(db(EVE), "orgs", ORG, "residents", ROY.uid)));
    await assertSucceeds(deleteDoc(doc(db(MAX), "orgs", ORG, "residents", ROY.uid)));
    await assertFails(getDoc(doc(db(ROY), "orgs", ORG, "portal", "p-roy")));
  });
});

describe("the partner portal", () => {
  const CAL: Who = { uid: "cal", email: "cal@agency.example", verified: true }; // a caseworker with access
  const DEE: Who = { uid: "dee", email: "dee@agency.example", verified: true }; // invited to the partner portal
  const cw = (w: Who, personId: string) => ({ uid: w.uid, email: w.email, name: w.uid, personId, joinedAt: NOW });
  const referral = (id: string, extra: Record<string, unknown> = {}) => ({
    id, orgId: ORG, caseworkerId: "p-cal", sentBy: CAL.uid, first: "Dana", last: "K", phone: "(555) 010-2233",
    by: "2026-12-15", income: "VA benefits", amount: "1450", note: "", createdAt: NOW, ...extra,
  });
  const invite = (email: string, personId = "p-x") => ({ email, personId, name: "X", orgName: "Sunrise", invitedBy: "Max", createdAt: NOW });

  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const d = ctx.firestore() as unknown as Firestore;
      await setDoc(doc(d, "orgs", ORG, "caseworkers", CAL.uid), cw(CAL, "p-cal"));
      await setDoc(doc(d, "orgs", ORG, "caseworkerInvites", DEE.email), invite(DEE.email, "p-dee"));
      await setDoc(doc(d, "orgs", ORG, "partnerPages", "p-cal"), { personId: "p-cal", name: "Cal", orgName: "Sunrise", beds: [], referrals: [] });
      await setDoc(doc(d, "orgs", ORG, "partnerPages", "p-dee"), { personId: "p-dee", name: "Dee", orgName: "Sunrise", beds: [], referrals: [] });
      await setDoc(doc(d, "orgs", ORG, "portal", "p-roy"), { personId: "p-roy", name: "Roy" });
    });
  });

  it("shows a caseworker their own page and the company's name, and nothing else", async () => {
    const d = db(CAL);
    await assertSucceeds(getDoc(doc(d, "orgs", ORG)));
    await assertSucceeds(getDoc(doc(d, "orgs", ORG, "partnerPages", "p-cal")));
    await assertFails(getDoc(doc(d, "orgs", ORG, "partnerPages", "p-dee")));
    await assertFails(getDoc(doc(d, "orgs", ORG, "portal", "p-roy")));
    await assertFails(getDoc(doc(d, "orgs", ORG, "houses", "oak")));
    await assertFails(getDoc(doc(d, "orgs", ORG, "meta", "settings")));
    await assertFails(setDoc(doc(d, "orgs", ORG, "partnerPages", "p-cal"), { personId: "p-cal", name: "Cal", beds: [] }));
    await assertFails(setDoc(doc(d, "orgs", ORG, "people", "p9"), { id: "p9", orgId: ORG }));
    await assertFails(getDoc(doc(db(EVE), "orgs", ORG, "partnerPages", "p-cal")));
  });

  it("lets a caseworker send a short referral as themselves, which only the team reads", async () => {
    const d = db(CAL);
    await assertSucceeds(setDoc(doc(d, "orgs", ORG, "partnerReferrals", "r1"), referral("r1")));
    const bad: Record<string, unknown>[] = [
      { id: "other" },
      { caseworkerId: "p-dee" },
      { sentBy: "someone" },
      { orgId: "another-org" },
      { first: "" },
      { last: "Kim" },
      { phone: "123" },
      { note: "x".repeat(1001) },
      { diagnosis: "anything" },
    ];
    for (const extra of bad) await assertFails(setDoc(doc(d, "orgs", ORG, "partnerReferrals", "r2"), referral("r2", extra)));
    await assertFails(getDoc(doc(d, "orgs", ORG, "partnerReferrals", "r1")));
    await assertFails(setDoc(doc(d, "orgs", ORG, "partnerReferrals", "r1"), referral("r1", { first: "Changed" })));
    await assertFails(deleteDoc(doc(d, "orgs", ORG, "partnerReferrals", "r1")));
    // Strangers and invited-but-not-joined caseworkers can't send one.
    await assertFails(setDoc(doc(db(EVE), "orgs", ORG, "partnerReferrals", "r3"), referral("r3", { sentBy: EVE.uid })));
    await assertFails(setDoc(doc(db(DEE), "orgs", ORG, "partnerReferrals", "r4"), referral("r4", { sentBy: DEE.uid, caseworkerId: "p-dee" })));
    // The team takes it onto the waitlist and removes it.
    await assertSucceeds(getDoc(doc(db(MAX), "orgs", ORG, "partnerReferrals", "r1")));
    await assertSucceeds(deleteDoc(doc(db(MAX), "orgs", ORG, "partnerReferrals", "r1")));
  });

  it("lets owners, VAs and house managers invite caseworkers, and keeps pages to the team", async () => {
    await assertSucceeds(setDoc(doc(db(MAX), "orgs", ORG, "caseworkerInvites", "x@agency.example"), invite("x@agency.example")));
    await assertFails(setDoc(doc(db(MAX), "orgs", ORG, "caseworkerInvites", "Y@agency.example"), invite("Y@agency.example")));
    await assertFails(setDoc(doc(db(CAL), "orgs", ORG, "caseworkerInvites", "z@agency.example"), invite("z@agency.example")));
    await env.withSecurityRulesDisabled(async (ctx) => setDoc(doc(ctx.firestore() as unknown as Firestore, "orgs", ORG, "members", JOY.uid), member(JOY, "bookkeeper")));
    await assertFails(setDoc(doc(db(JOY), "orgs", ORG, "caseworkerInvites", "w@agency.example"), invite("w@agency.example")));
    await assertSucceeds(setDoc(doc(db(VIC), "orgs", ORG, "partnerPages", "p-cal"), { personId: "p-cal", name: "Cal", orgName: "Sunrise", beds: [], referrals: [] }));
    await assertFails(setDoc(doc(db(MAX), "orgs", ORG, "caseworkers", EVE.uid), cw(EVE, "p-cal")));
  });

  it("lets the invited caseworker join as the person they were invited as, using up the invite", async () => {
    const d = db(DEE);
    const wrong = writeBatch(d);
    wrong.set(doc(d, "orgs", ORG, "caseworkers", DEE.uid), cw(DEE, "p-cal"));
    wrong.delete(doc(d, "orgs", ORG, "caseworkerInvites", DEE.email));
    await assertFails(wrong.commit());
    await assertFails(setDoc(doc(d, "orgs", ORG, "caseworkers", DEE.uid), cw(DEE, "p-dee")));
    const unconfirmed = db({ ...DEE, verified: false });
    const u = writeBatch(unconfirmed);
    u.set(doc(unconfirmed, "orgs", ORG, "caseworkers", DEE.uid), cw(DEE, "p-dee"));
    u.delete(doc(unconfirmed, "orgs", ORG, "caseworkerInvites", DEE.email));
    await assertFails(u.commit());
    const b = writeBatch(d);
    b.set(doc(d, "orgs", ORG, "caseworkers", DEE.uid), cw(DEE, "p-dee"));
    b.delete(doc(d, "orgs", ORG, "caseworkerInvites", DEE.email));
    await assertSucceeds(b.commit());
    await assertSucceeds(getDoc(doc(d, "orgs", ORG, "partnerPages", "p-dee")));
    await assertFails(getDoc(doc(d, "orgs", ORG, "houses", "oak")));
  });

  it("lets a caseworker find their portals and invites, and the team remove access", async () => {
    await assertSucceeds(getDocs(query(collectionGroup(db(CAL), "caseworkers"), where("uid", "==", CAL.uid))));
    await assertFails(getDocs(query(collectionGroup(db(EVE), "caseworkers"), where("uid", "==", CAL.uid))));
    await assertSucceeds(getDocs(query(collectionGroup(db(DEE), "caseworkerInvites"), where("email", "==", DEE.email))));
    await assertFails(getDocs(query(collectionGroup(db(EVE), "caseworkerInvites"), where("email", "==", DEE.email))));
    await assertFails(deleteDoc(doc(db(EVE), "orgs", ORG, "caseworkers", CAL.uid)));
    await assertSucceeds(deleteDoc(doc(db(MAX), "orgs", ORG, "caseworkers", CAL.uid)));
    await assertFails(getDoc(doc(db(CAL), "orgs", ORG, "partnerPages", "p-cal")));
    await assertFails(setDoc(doc(db(CAL), "orgs", ORG, "partnerReferrals", "r5"), referral("r5")));
  });

  it("lets a caseworker message the team as themselves, and read none of the messages", async () => {
    const m = (id: string, extra: Record<string, unknown> = {}) => ({ id, orgId: ORG, personId: "p-cal", channel: "app", dir: "in", at: NOW, body: "Is the Oak room still open?", read: false, via: "received", _o: 1, ...extra });
    const d = db(CAL);
    await assertSucceeds(setDoc(doc(d, "orgs", ORG, "messages", "pm1"), m("pm1")));
    const bad: Record<string, unknown>[] = [
      { personId: "p-dee" }, { personId: "p-roy" }, { dir: "out" }, { read: true }, { channel: "email" }, { via: "logged" },
      { body: "" }, { body: "x".repeat(2001) }, { houseId: "oak" }, { orgId: "another-org" }, { id: "other" }, { subject: "Hi" },
    ];
    for (const extra of bad) await assertFails(setDoc(doc(d, "orgs", ORG, "messages", "pm2"), m("pm2", extra)));
    await assertFails(getDoc(doc(d, "orgs", ORG, "messages", "pm1")));
    await assertFails(setDoc(doc(d, "orgs", ORG, "messages", "pm1"), m("pm1", { body: "Changed" })));
    await assertFails(deleteDoc(doc(d, "orgs", ORG, "messages", "pm1")));
    // Invited but not joined, and strangers, can't.
    await assertFails(setDoc(doc(db(DEE), "orgs", ORG, "messages", "pm3"), m("pm3", { personId: "p-dee" })));
    await assertFails(setDoc(doc(db(EVE), "orgs", ORG, "messages", "pm4"), m("pm4")));
    await assertSucceeds(getDoc(doc(db(MAX), "orgs", ORG, "messages", "pm1")));
  });

  it("lets house managers email a partner portal invite that exists", async () => {
    const m = { id: "i1", kind: "partnerInvite", subject: "Our open beds", text: "Sign in.", createdBy: MAX.uid, createdAt: NOW, status: "queued", inviteEmail: DEE.email };
    await assertSucceeds(setDoc(doc(db(MAX), "orgs", ORG, "outbox", "i1"), m));
    await assertFails(setDoc(doc(db(MAX), "orgs", ORG, "outbox", "i2"), { ...m, id: "i2", inviteEmail: "nobody@example.com" }));
    await assertFails(setDoc(doc(db(CAL), "orgs", ORG, "outbox", "i3"), { ...m, id: "i3", createdBy: CAL.uid }));
  });
});

describe("the website contact form", () => {
  const anyone = () => env.unauthenticatedContext().firestore() as unknown as Firestore;
  const form = (extra: Record<string, unknown> = {}) => ({ orgId: ORG, orgName: "Sunrise", enabled: true, privacyUrl: "https://sunrise.test/privacy", termsUrl: "", accent: "#1d4634", updatedAt: NOW, ...extra });
  const inquiry = { id: "w1", orgId: ORG, kind: "room", name: "Kim", email: "kim@example.com", phone: "", moveIn: "", city: "", message: "", textOk: false, createdAt: NOW };

  it("lets only an owner set the form up, with https links and a hex colour", async () => {
    await assertSucceeds(setDoc(doc(db(ANA), "publicForms", ORG), form()));
    await assertSucceeds(setDoc(doc(db(ANA), "publicForms", ORG), form({ enabled: false, privacyUrl: "" })));
    for (const bad of [{ privacyUrl: "http://sunrise.test" }, { termsUrl: "javascript:alert(1)" }, { accent: "red" }, { orgId: "other" }, { enabled: "yes" }, { extra: 1 }]) {
      await assertFails(setDoc(doc(db(ANA), "publicForms", ORG), form(bad)));
    }
    await assertFails(setDoc(doc(db(VIC), "publicForms", ORG), form()));
    await assertFails(setDoc(doc(db(EVE), "publicForms", ORG), form()));
    await assertFails(setDoc(doc(anyone(), "publicForms", ORG), form()));
    await assertFails(setDoc(doc(db(ANA), "publicForms", "someone-else"), form({ orgId: "someone-else" })));
  });

  it("lets anyone read the form's settings, so the page can show them", async () => {
    await assertSucceeds(setDoc(doc(db(ANA), "publicForms", ORG), form()));
    await assertSucceeds(getDoc(doc(anyone(), "publicForms", ORG)));
    await assertFails(deleteDoc(doc(db(EVE), "publicForms", ORG)));
    await assertSucceeds(deleteDoc(doc(db(ANA), "publicForms", ORG)));
  });

  it("keeps messages for the team: only the function writes them", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore() as unknown as Firestore, "orgs", ORG, "webInquiries", "w1"), inquiry); });
    await assertFails(setDoc(doc(anyone(), "orgs", ORG, "webInquiries", "w2"), { ...inquiry, id: "w2" }));
    await assertFails(setDoc(doc(db(ANA), "orgs", ORG, "webInquiries", "w2"), { ...inquiry, id: "w2" }));
    await assertFails(updateDoc(doc(db(ANA), "orgs", ORG, "webInquiries", "w1"), { name: "Changed" }));
    await assertFails(getDoc(doc(db(EVE), "orgs", ORG, "webInquiries", "w1")));
    await assertFails(getDoc(doc(anyone(), "orgs", ORG, "webInquiries", "w1")));
    await assertSucceeds(getDoc(doc(db(MAX), "orgs", ORG, "webInquiries", "w1")));
    await assertSucceeds(deleteDoc(doc(db(MAX), "orgs", ORG, "webInquiries", "w1")));
  });

  it("never lets the app touch the function's limits", async () => {
    for (const path of [["webFormCounts", ORG], ["webFormIps", "abc"], ["webFormSalt", "current"]] as const) {
      await assertFails(getDoc(doc(db(ANA), path[0], path[1])));
      await assertFails(setDoc(doc(db(ANA), path[0], path[1]), { window: "x", count: 0 }));
    }
  });
});

describe("the Member Application link", () => {
  const anyone = () => env.unauthenticatedContext().firestore() as unknown as Firestore;
  const link = (extra: Record<string, unknown> = {}) => ({ orgId: ORG, orgName: "Sunrise", enabled: true, houses: [{ id: "oak", name: "77 Oak Ct", address: "77 Oak Ct, Riverside" }], updatedAt: NOW, ...extra });
  const app = { id: "a1", orgId: ORG, houseId: "oak", propertyName: "77 Oak Ct", propertyAddress: "77 Oak Ct, Riverside", answers: { fullName: "Kim Lee" }, caseworker: null, textOk: false, createdAt: NOW };

  it("lets the owner or VA turn the link on, in the right shape", async () => {
    await assertSucceeds(setDoc(doc(db(ANA), "publicApplications", ORG), link()));
    await assertSucceeds(setDoc(doc(db(VIC), "publicApplications", ORG), link({ enabled: false, houses: [] })));
    for (const bad of [{ orgId: "other" }, { enabled: "yes" }, { houses: "oak" }, { houses: Array.from({ length: 51 }, (_, i) => ({ id: `h${i}` })) }, { extra: 1 }]) {
      await assertFails(setDoc(doc(db(ANA), "publicApplications", ORG), link(bad)));
    }
    await assertFails(setDoc(doc(db(MAX), "publicApplications", ORG), link()));
    await assertFails(setDoc(doc(db(EVE), "publicApplications", ORG), link()));
    await assertFails(setDoc(doc(anyone(), "publicApplications", ORG), link()));
    await assertFails(setDoc(doc(db(ANA), "publicApplications", "someone-else"), link({ orgId: "someone-else" })));
  });

  it("lets anyone read the link's settings, so the page can show them", async () => {
    await assertSucceeds(setDoc(doc(db(ANA), "publicApplications", ORG), link()));
    await assertSucceeds(getDoc(doc(anyone(), "publicApplications", ORG)));
    await assertFails(deleteDoc(doc(db(VIC), "publicApplications", ORG)));
    await assertSucceeds(deleteDoc(doc(db(ANA), "publicApplications", ORG)));
  });

  it("keeps applications for the team: only the function writes them", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore() as unknown as Firestore, "orgs", ORG, "applications", "a1"), app); });
    await assertFails(setDoc(doc(anyone(), "orgs", ORG, "applications", "a2"), { ...app, id: "a2" }));
    await assertFails(setDoc(doc(db(ANA), "orgs", ORG, "applications", "a2"), { ...app, id: "a2" }));
    await assertFails(updateDoc(doc(db(ANA), "orgs", ORG, "applications", "a1"), { propertyName: "Changed" }));
    await assertFails(getDoc(doc(db(EVE), "orgs", ORG, "applications", "a1")));
    await assertFails(getDoc(doc(anyone(), "orgs", ORG, "applications", "a1")));
    await assertSucceeds(getDoc(doc(db(MAX), "orgs", ORG, "applications", "a1")));
    await assertSucceeds(deleteDoc(doc(db(VIC), "orgs", ORG, "applications", "a1")));
  });

  it("never lets the app touch the function's limits", async () => {
    for (const path of [["applicationCounts", ORG], ["applicationIps", "abc"]] as const) {
      await assertFails(getDoc(doc(db(ANA), path[0], path[1])));
      await assertFails(setDoc(doc(db(ANA), path[0], path[1]), { window: "x", count: 0 }));
    }
  });
});

describe("e-signing links", () => {
  const TOKEN = "Ab3dEfGhJkLmNpQrStUvWxYz23456789";
  const HASH = "a".repeat(64);
  const req = (extra: Record<string, unknown> = {}) => ({
    token: TOKEN, orgId: ORG, docId: "doc-1", title: "Company lease", orgName: "Sunrise", signerName: "Lou Landlord",
    body: "The whole lease text goes here, word for word.", hash: HASH, both: true, createdAt: NOW, ...extra,
  });
  const at = (d: Firestore) => doc(d, "signing", TOKEN);
  const anyone = () => env.unauthenticatedContext().firestore() as unknown as Firestore;

  it("lets the team make a link with a long key, and nobody else", async () => {
    await assertSucceeds(setDoc(at(db(MAX)), req()));
    await assertFails(setDoc(doc(db(MAX), "signing", "short"), req({ token: "short" })));
    await assertFails(setDoc(doc(db(EVE), "signing", "Zb3dEfGhJkLmNpQrStUvWxYz23456789"), req({ token: "Zb3dEfGhJkLmNpQrStUvWxYz23456789" })));
    await assertFails(setDoc(doc(db(MAX), "signing", "Yb3dEfGhJkLmNpQrStUvWxYz23456789"), req({ token: "Yb3dEfGhJkLmNpQrStUvWxYz23456789", signedName: "Lou", signedAt: NOW })));
    await assertFails(setDoc(doc(db(MAX), "signing", "Xb3dEfGhJkLmNpQrStUvWxYz23456789"), req({ token: "Xb3dEfGhJkLmNpQrStUvWxYz23456789", hash: "not a hash" })));
  });

  it("lets anyone with the link read it and sign it once, by the server's clock, and change nothing else", async () => {
    await assertSucceeds(setDoc(at(db(MAX)), req()));
    const d = anyone();
    await assertSucceeds(getDoc(at(d)));
    await assertFails(getDocs(query(collection(d, "signing"), where("orgId", "==", ORG))));
    await assertFails(updateDoc(at(d), { openedAt: Timestamp.fromDate(new Date("2020-01-01")) }));
    await assertSucceeds(updateDoc(at(d), { openedAt: serverTimestamp() }));
    await assertFails(updateDoc(at(d), { openedAt: serverTimestamp() }));
    await assertFails(updateDoc(at(d), { signedName: "Lou Landlord", signedAt: serverTimestamp(), agreed: false }));
    await assertFails(updateDoc(at(d), { signedName: "Lou Landlord", signedAt: serverTimestamp(), agreed: true, body: "Something else entirely, signed." }));
    await assertFails(updateDoc(at(d), { signedName: "L", signedAt: serverTimestamp(), agreed: true }));
    await assertSucceeds(updateDoc(at(d), { signedName: "Lou Landlord", signedAt: serverTimestamp(), agreed: true }));
    await assertFails(updateDoc(at(d), { signedName: "Someone Else", signedAt: serverTimestamp(), agreed: true }));
    await assertFails(deleteDoc(at(db(MAX))));
  });

  it("lets the team countersign once, only after the other side", async () => {
    await assertSucceeds(setDoc(at(db(MAX)), req()));
    await assertFails(updateDoc(at(db(ANA)), { teamName: "Ana Owner", teamSignedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(at(anyone()), { signedName: "Lou Landlord", signedAt: serverTimestamp(), agreed: true }));
    await assertFails(updateDoc(at(db(EVE)), { teamName: "Eve Stranger", teamSignedAt: serverTimestamp() }));
    await assertFails(updateDoc(at(anyone()), { teamName: "Lou Again", teamSignedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(at(db(ANA)), { teamName: "Ana Owner", teamSignedAt: serverTimestamp() }));
    await assertFails(updateDoc(at(db(VIC)), { teamName: "Vic", teamSignedAt: serverTimestamp() }));
  });

  describe("documents with fields", () => {
    const B = "Bb3dEfGhJkLmNpQrStUvWxYz23456789";
    const field = { id: "f1", type: "signature", page: 1, x: 8, y: 80, w: 30, h: 6, label: "Signature", required: true, role: "member", binding: "none", prefill: "editable" };
    const withFields = (extra: Record<string, unknown> = {}) => req({ both: false, fields: [field], pages: 2, role: "member", step: 1, of: 1, consent: true, sigTypes: ["typed", "drawn"], ...extra });
    const signs = (extra: Record<string, unknown> = {}) => ({ signedName: "Lou Landlord", signedAt: serverTimestamp(), agreed: true, ...extra });
    const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

    it("takes the fields, page count and signing order, and checks their shape", async () => {
      await assertSucceeds(setDoc(at(db(MAX)), withFields()));
      await assertFails(setDoc(doc(db(MAX), "signing", B), withFields({ token: B, pages: 0 })));
      await assertFails(setDoc(doc(db(MAX), "signing", B), withFields({ token: B, role: "boss" })));
      await assertFails(setDoc(doc(db(MAX), "signing", B), withFields({ token: B, expiresAt: "2030-01-01" })));
      await assertFails(setDoc(doc(db(MAX), "signing", B), withFields({ token: B, after: B })));
      await assertFails(setDoc(doc(db(MAX), "signing", B), withFields({ token: B, values: { f1: "already filled" } })));
    });

    it("names an uploaded PDF only at the company's own signing path, with its SHA-256", async () => {
      const pdfPath = `signingFiles/${ORG}/Kb3dEfGhJkLmNpQrStUvWxYz23456789/document.pdf`;
      await assertSucceeds(setDoc(at(db(MAX)), withFields({ pdfPath, pdfHash: HASH })));
      await assertFails(setDoc(doc(db(MAX), "signing", B), withFields({ token: B, pdfPath: "signingFiles/other-co/Kb3dEfGhJkLmNpQrStUvWxYz23456789/document.pdf", pdfHash: HASH })));
      await assertFails(setDoc(doc(db(MAX), "signing", B), withFields({ token: B, pdfPath: `orgs/${ORG}/team/f1/secret.pdf` })));
      await assertFails(setDoc(doc(db(MAX), "signing", B), withFields({ token: B, pdfPath, pdfHash: "nope" })));
    });

    it("carries the company's letterhead and the signers, which nobody can change afterwards", async () => {
      const brand = { displayName: "Acme Homes", legalName: "Acme Homes LLC", addressLines: ["9 Birch Ln", "Columbia, SC 29201"], phone: "(803) 555-0100", email: "hi@acme.test", website: "acme.test", accent: "#1f4d3a", logo: { dataUrl: PNG, width: 120, height: 40 } };
      await assertSucceeds(setDoc(at(db(MAX)), withFields({ brand, roles: ["member", "company"], pdfLetterhead: false })));
      await assertFails(updateDoc(at(anyone()), { brand: { ...brand, displayName: "Someone Else" } }));
      await assertFails(updateDoc(at(anyone()), signs({ roles: ["member"] })));
      await assertFails(setDoc(doc(db(MAX), "signing", B), withFields({ token: B, brand: { ...brand, logo: { ...brand.logo, dataUrl: "https://evil.test/x.png" } } })));
      await assertFails(setDoc(doc(db(MAX), "signing", B), withFields({ token: B, brand: { ...brand, accent: "red" } })));
      await assertFails(setDoc(doc(db(MAX), "signing", B), withFields({ token: B, brand: { ...brand, script: "x" } })));
      await assertFails(setDoc(doc(db(MAX), "signing", B), withFields({ token: B, brand: { ...brand, logo: { ...brand.logo, dataUrl: "data:image/png;base64," + "A".repeat(220001) } } })));
      await assertFails(setDoc(doc(db(MAX), "signing", B), withFields({ token: B, roles: ["member", "company", "witness", "landlord", "member"] })));
      await assertFails(setDoc(doc(db(MAX), "signing", B), withFields({ token: B, pdfLetterhead: "yes" })));
    });

    it("saves what the signer filled in and a drawn signature, once", async () => {
      await assertSucceeds(setDoc(at(db(MAX)), withFields()));
      const d = anyone();
      await assertFails(updateDoc(at(d), signs({ method: "drawn", signature: "javascript:alert(1)" })));
      await assertFails(updateDoc(at(d), signs({ method: "pencil" })));
      await assertSucceeds(updateDoc(at(d), signs({ method: "drawn", signature: PNG, values: { f2: "Yes" } })));
      await assertFails(updateDoc(at(d), { values: { f2: "No" } }));
    });

    it("lets the signer decline once, and then nobody can sign", async () => {
      await assertSucceeds(setDoc(at(db(MAX)), withFields()));
      const d = anyone();
      await assertFails(updateDoc(at(d), { declinedAt: Timestamp.fromDate(new Date("2020-01-01")) }));
      await assertSucceeds(updateDoc(at(d), { declinedAt: serverTimestamp(), declineReason: "The dates are wrong." }));
      await assertFails(updateDoc(at(d), { declinedAt: serverTimestamp() }));
      await assertFails(updateDoc(at(d), signs()));
    });

    it("waits for the signer before, when signing in order", async () => {
      await assertSucceeds(setDoc(at(db(MAX)), withFields({ of: 2 })));
      await assertSucceeds(setDoc(doc(db(MAX), "signing", B), withFields({ token: B, role: "company", step: 2, of: 2, after: TOKEN })));
      const d = anyone();
      await assertFails(updateDoc(doc(d, "signing", B), signs({ signedName: "Ana Owner" })));
      await assertSucceeds(updateDoc(at(d), signs()));
      await assertSucceeds(updateDoc(doc(d, "signing", B), signs({ signedName: "Ana Owner" })));
    });

    it("won't take a signature after the link's last day", async () => {
      await assertSucceeds(setDoc(at(db(MAX)), withFields({ expiresAt: Timestamp.fromDate(new Date("2020-01-01")) })));
      await assertFails(updateDoc(at(anyone()), signs()));
      await assertSucceeds(setDoc(doc(db(MAX), "signing", B), withFields({ token: B, expiresAt: Timestamp.fromDate(new Date("2099-01-01")) })));
      await assertSucceeds(updateDoc(doc(anyone(), "signing", B), signs()));
    });
  });

  it("lets only the team list their links, and withdraw unsigned ones", async () => {
    await assertSucceeds(setDoc(at(db(MAX)), req()));
    await assertSucceeds(getDocs(query(collection(db(VIC), "signing"), where("orgId", "==", ORG))));
    await assertFails(getDocs(query(collection(db(EVE), "signing"), where("orgId", "==", ORG))));
    await assertFails(deleteDoc(at(db(EVE))));
    await assertSucceeds(deleteDoc(at(db(VIC))));
  });
});

describe("pay links", () => {
  const TOKEN = "Pa3dEfGhJkLmNpQrStUvWxYz23456789";
  const link = (extra: Record<string, unknown> = {}) => ({
    token: TOKEN, orgId: ORG, kind: "deposit", personId: "p-1", placementId: "pl-1", houseId: "oak", amount: 300, dueOn: "2026-12-15",
    orgName: "Sunrise", houseAddress: "77 Oak Ct", payerName: "Dee Member", createdAt: NOW, ...extra,
  });
  const at = (d: Firestore) => doc(d, "payLinks", TOKEN);
  const anyone = () => env.unauthenticatedContext().firestore() as unknown as Firestore;

  it("lets the team make a link with a long key, and nobody else, never already paid", async () => {
    await assertSucceeds(setDoc(at(db(VIC)), link()));
    await assertFails(setDoc(doc(db(EVE), "payLinks", "Zb3dEfGhJkLmNpQrStUvWxYz23456789"), link({ token: "Zb3dEfGhJkLmNpQrStUvWxYz23456789" })));
    await assertFails(setDoc(doc(db(VIC), "payLinks", "short"), link({ token: "short" })));
    await assertFails(setDoc(doc(db(VIC), "payLinks", "Yb3dEfGhJkLmNpQrStUvWxYz23456789"), link({ token: "Yb3dEfGhJkLmNpQrStUvWxYz23456789", paidAt: NOW })));
    await assertFails(setDoc(doc(db(VIC), "payLinks", "Xb3dEfGhJkLmNpQrStUvWxYz23456789"), link({ token: "Xb3dEfGhJkLmNpQrStUvWxYz23456789", amount: 0 })));
    await assertFails(setDoc(doc(db(VIC), "payLinks", "Wb3dEfGhJkLmNpQrStUvWxYz23456789"), link({ token: "Wb3dEfGhJkLmNpQrStUvWxYz23456789", kind: "rent" })));
  });

  it("lets anyone with the link read it, but only the team list them, and nobody but the server mark it paid online", async () => {
    await assertSucceeds(setDoc(at(db(VIC)), link()));
    await assertSucceeds(getDoc(at(anyone())));
    await assertFails(getDocs(query(collection(anyone(), "payLinks"), where("orgId", "==", ORG))));
    await assertSucceeds(getDocs(query(collection(db(MAX), "payLinks"), where("orgId", "==", ORG))));
    await assertFails(updateDoc(at(anyone()), { paidAt: serverTimestamp(), paidBy: "online", method: "card" }));
    await assertFails(updateDoc(at(db(VIC)), { paidAt: serverTimestamp(), paidBy: "online", method: "card" }));
    await assertFails(updateDoc(at(db(VIC)), { amount: 1 }));
  });

  it("lets the team mark it paid by hand once, or take it back while it's unpaid", async () => {
    await assertSucceeds(setDoc(at(db(VIC)), link()));
    await assertFails(updateDoc(at(db(EVE)), { paidAt: serverTimestamp(), paidBy: "hand", method: "cash" }));
    await assertFails(updateDoc(at(db(VIC)), { paidAt: Timestamp.fromDate(new Date("2020-01-01")), paidBy: "hand", method: "cash" }));
    await assertSucceeds(updateDoc(at(db(VIC)), { paidAt: serverTimestamp(), paidBy: "hand", method: "cashapp" }));
    await assertFails(updateDoc(at(db(VIC)), { cancelledAt: serverTimestamp() }));
    await assertFails(deleteDoc(at(db(VIC))));
    const other = doc(db(VIC), "payLinks", "Qb3dEfGhJkLmNpQrStUvWxYz23456789");
    await assertSucceeds(setDoc(other, link({ token: "Qb3dEfGhJkLmNpQrStUvWxYz23456789" })));
    await assertSucceeds(updateDoc(other, { cancelledAt: serverTimestamp() }));
    await assertFails(updateDoc(other, { paidAt: serverTimestamp(), paidBy: "hand", method: "cash" }));
  });
});

describe("email", () => {
  const mail = (id: string, by: Who, extra: Record<string, unknown> = {}) => ({
    id, kind: "message", personId: "p-kim", subject: "Your room", text: "It's ready.", createdBy: by.uid, createdAt: NOW, status: "queued", ...extra,
  });
  const out = (d: Firestore, id: string) => doc(d, "orgs", ORG, "outbox", id);

  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const d = ctx.firestore() as unknown as Firestore;
      await setDoc(doc(d, "orgs", ORG, "people", "p-kim"), { id: "p-kim", orgId: ORG, name: "Kim", email: "kim@example.com", _o: 0 });
      await setDoc(doc(d, "orgs", ORG, "residentInvites", "lee@example.com"), { email: "lee@example.com", personId: "p-lee", name: "Lee", orgName: "Sunrise", invitedBy: "Max", createdAt: NOW });
    });
  });

  it("lets anyone on the team send a message to a person in their records", async () => {
    await assertSucceeds(setDoc(out(db(MAX), "m1"), mail("m1", MAX)));
    await assertSucceeds(getDoc(out(db(VIC), "m1")));
    await assertFails(setDoc(out(db(EVE), "m2"), mail("m2", EVE)));
    await assertFails(getDoc(out(db(EVE), "m1")));
  });

  it("never lets the app choose the address, the sender or the outcome", async () => {
    const d = db(VIC);
    await assertFails(setDoc(out(d, "m1"), mail("m1", VIC, { to: "anyone@example.com" })));
    await assertFails(setDoc(out(d, "m1"), mail("m1", ANA)));
    await assertFails(setDoc(out(d, "m1"), mail("m1", VIC, { status: "sent" })));
    await assertFails(setDoc(out(d, "m1"), mail("m1", VIC, { personId: "p-nobody" })));
    await assertFails(setDoc(out(d, "m1"), mail("m1", VIC, { subject: "" })));
    await assertFails(setDoc(out(d, "m1"), mail("m1", VIC, { text: "x".repeat(10001) })));
    await assertSucceeds(setDoc(out(d, "m1"), mail("m1", VIC)));
    await assertFails(setDoc(out(d, "m1"), { ...mail("m1", VIC), status: "queued", text: "changed" }));
    await assertFails(deleteDoc(out(d, "m1")));
  });

  it("lets only owners email a team invite, and managers a member app invite", async () => {
    const team = (by: Who) => mail("i1", by, { kind: "invite", personId: undefined, inviteEmail: JOY.email });
    const { personId: _p, ...teamInvite } = team(ANA);
    void _p;
    await assertFails(setDoc(out(db(VIC), "i1"), { ...teamInvite, createdBy: VIC.uid }));
    await assertSucceeds(setDoc(out(db(ANA), "i1"), teamInvite));
    await assertFails(setDoc(out(db(ANA), "i2"), { ...teamInvite, id: "i2", inviteEmail: "nobody@example.com" }));
    const memberInvite = { ...teamInvite, id: "i3", kind: "memberInvite", inviteEmail: "lee@example.com", createdBy: MAX.uid };
    await assertSucceeds(setDoc(out(db(MAX), "i3"), memberInvite));
  });

  it("keeps the daily count out of the app's reach", async () => {
    await assertFails(getDoc(doc(db(ANA), "mailCounts", ORG)));
    await assertFails(setDoc(doc(db(ANA), "mailCounts", ORG), { day: "2026-11-27", count: 0 }));
  });
});

describe("CoBunk's plans", () => {
  const DAY = 86_400_000;
  const ROY: Who = { uid: "roy", email: "roy@example.com", verified: true }; // a member with access
  const setup = async (trialDaysAgo: number, status?: string) => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const d = ctx.firestore() as unknown as Firestore;
      await setDoc(doc(d, "orgs", ORG), { name: "Sunrise", city: "Riverside", ownerName: "Ana", createdBy: ANA.uid, createdAt: NOW, trialStart: Timestamp.fromMillis(Date.now() - trialDaysAgo * DAY) });
      if (status) await setDoc(doc(d, "orgs", ORG, "billing", "subscription"), { status, plan: "growth", updatedAt: NOW });
      await setDoc(doc(d, "orgs", ORG, "residents", ROY.uid), { uid: ROY.uid, email: ROY.email, name: "roy", personId: "p-roy", joinedAt: NOW });
      await setDoc(doc(d, "orgs", ORG, "portal", "p-roy"), { personId: "p-roy", name: "Roy", house: { id: "oak", address: "77 Oak Ct" } });
      await setDoc(doc(d, "orgs", ORG, "people", "p-kim"), { id: "p-kim", orgId: ORG, name: "Kim" });
    });
  };
  const task = (w: Who, id = "t1") => setDoc(doc(db(w), "orgs", ORG, "tasks", id), { id, orgId: ORG, title: "Smoke alarm" });

  it("lets the team work during the 14-day free trial", async () => {
    await setup(13);
    await assertSucceeds(task(VIC));
    await assertSucceeds(setDoc(doc(db(VIC), "orgs", ORG, "meta", "settings"), { version: 4, settings: { deposit: 1 } }));
  });

  it("keeps everything readable but unchanged once the trial ends without a plan", async () => {
    await setup(15);
    await assertFails(task(ANA));
    await assertFails(deleteDoc(doc(db(ANA), "orgs", ORG, "houses", "oak")));
    await assertFails(setDoc(doc(db(ANA), "orgs", ORG, "meta", "settings"), { version: 4, settings: {} }));
    await assertFails(setDoc(doc(db(ANA), "orgs", ORG, "invites", "new@example.com"), { email: "new@example.com", role: "va", orgName: "Sunrise", invitedBy: "Ana", createdAt: NOW }));
    await assertFails(setDoc(doc(db(MAX), "orgs", ORG, "residentInvites", "lee@example.com"), { email: "lee@example.com", personId: "p-lee", name: "Lee", orgName: "Sunrise", invitedBy: "Max", createdAt: NOW }));
    await assertFails(setDoc(doc(db(VIC), "orgs", ORG, "outbox", "m1"), { id: "m1", kind: "message", personId: "p-kim", subject: "Hi", text: "Hello", createdBy: VIC.uid, createdAt: NOW, status: "queued" }));
    await assertSucceeds(getDoc(doc(db(MAX), "orgs", ORG, "houses", "oak")));
    // Members aren't held back by the company's plan.
    await assertSucceeds(setDoc(doc(db(ROY), "orgs", ORG, "repairs", "r1"), {
      id: "r1", orgId: ORG, houseId: "oak", title: "Sink drips", from: "member", whose: "ours", status: "new", memberId: "p-roy", reportedBy: ROY.uid, createdAt: NOW, _o: -1,
    }));
  });

  it("won't let an owner restart or remove the trial", async () => {
    await setup(15);
    await assertFails(updateDoc(doc(db(ANA), "orgs", ORG), { trialStart: serverTimestamp() }));
    await assertFails(setDoc(doc(db(ANA), "orgs", ORG), { name: "Sunrise", city: "Riverside", ownerName: "Ana", createdBy: ANA.uid, createdAt: NOW }));
    await assertSucceeds(updateDoc(doc(db(ANA), "orgs", ORG), { name: "Sunrise Homes" }));
  });

  it("lets the team work again with a plan in good standing, while Stripe retries a card too", async () => {
    for (const status of ["active", "trialing", "past_due"]) {
      await setup(40, status);
      await assertSucceeds(task(MAX, `t-${status}`));
    }
    for (const status of ["canceled", "unpaid", "incomplete", "none"]) {
      await setup(40, status);
      await assertFails(task(MAX, `t-${status}`));
    }
  });

  it("still takes the app's biggest batch of changes in one go", async () => {
    await setup(40, "active");
    const d = db(VIC);
    const b = writeBatch(d);
    for (let i = 0; i < 450; i++) b.set(doc(d, "orgs", ORG, "tasks", `t${i}`), { id: `t${i}`, orgId: ORG, title: "x", _o: i });
    await assertSucceeds(b.commit());
  });

  it("shows the team the plan, and lets only the server change it", async () => {
    await setup(40, "active");
    await assertSucceeds(getDoc(doc(db(MAX), "orgs", ORG, "billing", "subscription")));
    await assertFails(getDoc(doc(db(ROY), "orgs", ORG, "billing", "subscription")));
    await assertFails(getDoc(doc(db(EVE), "orgs", ORG, "billing", "subscription")));
    await assertFails(setDoc(doc(db(ANA), "orgs", ORG, "billing", "subscription"), { status: "active", plan: "portfolio", updatedAt: NOW }));
    await assertFails(deleteDoc(doc(db(ANA), "orgs", ORG, "billing", "subscription")));
  });
});

describe("texts and calls (Twilio)", () => {
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const d = ctx.firestore() as unknown as Firestore;
      await setDoc(doc(d, "twilioAccounts", ORG), { sealed: { v: 1, iv: "x", tag: "y", data: "z" }, phone: "+19515550100" });
      await setDoc(doc(d, "twilioNumbers", "+19515550100"), { orgId: ORG });
      await setDoc(doc(d, "aiCounts", ORG), { day: "2026-11-28", count: 3 });
      await setDoc(doc(d, "twilioCalls", "c1"), { orgId: ORG, to: "+12135550100" });
      await setDoc(doc(d, "orgs", ORG, "twilio", "status"), { connected: true, phone: "+19515550100" });
      await setDoc(doc(d, "orgs", ORG, "twilio", "counts"), { day: "2026-11-28", texts: 4, calls: 1 });
      await setDoc(doc(d, "orgs", ORG, "smsContacts", "+12135550100"), { phone: "+12135550100", optedOut: true });
    });
  });

  it("never lets anyone read or write the credentials, the number index, calls or the AI count", async () => {
    for (const w of [ANA, VIC, EVE]) {
      for (const [c, id] of [["twilioAccounts", ORG], ["twilioNumbers", "+19515550100"], ["aiCounts", ORG], ["twilioCalls", "c1"]]) {
        await assertFails(getDoc(doc(db(w), c, id)));
        await assertFails(setDoc(doc(db(w), c, id), { orgId: ORG }));
        await assertFails(deleteDoc(doc(db(w), c, id)));
      }
    }
  });

  it("lets the team read the status, today's counts and opt-outs, but never change them", async () => {
    for (const w of [ANA, VIC, MAX]) {
      await assertSucceeds(getDoc(doc(db(w), "orgs", ORG, "twilio", "status")));
      await assertSucceeds(getDoc(doc(db(w), "orgs", ORG, "twilio", "counts")));
      await assertSucceeds(getDoc(doc(db(w), "orgs", ORG, "smsContacts", "+12135550100")));
      await assertFails(setDoc(doc(db(w), "orgs", ORG, "twilio", "counts"), { day: "2026-11-28", texts: 0, calls: 0 }));
      await assertFails(updateDoc(doc(db(w), "orgs", ORG, "smsContacts", "+12135550100"), { optedOut: false }));
      await assertFails(deleteDoc(doc(db(w), "orgs", ORG, "smsContacts", "+12135550100")));
      await assertFails(setDoc(doc(db(w), "orgs", ORG, "twilio", "status"), { connected: true, phone: "+15550000000" }));
    }
    await assertFails(getDoc(doc(db(EVE), "orgs", ORG, "twilio", "status")));
    await assertFails(getDoc(doc(db(EVE), "orgs", ORG, "smsContacts", "+12135550100")));
  });

  it("lets each person set their own phone for calls, and nobody else's", async () => {
    await assertSucceeds(setDoc(doc(db(VIC), "orgs", ORG, "members", VIC.uid), { ...member(VIC, "va"), phone: "(951) 555-0101" }));
    await assertFails(setDoc(doc(db(VIC), "orgs", ORG, "members", VIC.uid), { ...member(VIC, "va"), phone: "x".repeat(31) }));
    await assertFails(setDoc(doc(db(VIC), "orgs", ORG, "members", VIC.uid), { ...member(VIC, "va"), phone: 9515550101 }));
    // An owner still changes roles, but can't point someone else's calls at another phone.
    await assertFails(setDoc(doc(db(ANA), "orgs", ORG, "members", MAX.uid), { ...member(MAX, "manager"), phone: "(951) 555-0199" }));
    await assertSucceeds(setDoc(doc(db(ANA), "orgs", ORG, "members", MAX.uid), member(MAX, "va")));
  });
});

describe("contact lookup (Hunter, Apollo, Clay)", () => {
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const d = ctx.firestore() as unknown as Firestore;
      await setDoc(doc(d, "contactLookupAccounts", ORG), { hunter: { sealed: { v: 1, iv: "x", tag: "y", data: "z" } } });
      await setDoc(doc(d, "orgs", ORG, "lookup", "status"), { hunter: { connected: true, keyEnd: "…abcd" } });
      await setDoc(doc(d, "orgs", ORG, "lookup", "counts"), { day: "2026-11-29", count: 3 });
    });
  });

  it("never lets anyone read or write the keys", async () => {
    for (const w of [ANA, VIC, EVE]) {
      await assertFails(getDoc(doc(db(w), "contactLookupAccounts", ORG)));
      await assertFails(setDoc(doc(db(w), "contactLookupAccounts", ORG), { orgId: ORG }));
    }
  });

  it("lets the team read which services are connected and today's count, but never change them", async () => {
    for (const w of [ANA, VIC, MAX]) {
      await assertSucceeds(getDoc(doc(db(w), "orgs", ORG, "lookup", "status")));
      await assertSucceeds(getDoc(doc(db(w), "orgs", ORG, "lookup", "counts")));
      await assertFails(setDoc(doc(db(w), "orgs", ORG, "lookup", "counts"), { day: "2026-11-29", count: 0 }));
      await assertFails(setDoc(doc(db(w), "orgs", ORG, "lookup", "status"), { apollo: { connected: true } }));
    }
    await assertFails(getDoc(doc(db(EVE), "orgs", ORG, "lookup", "status")));
  });
});

describe("email through the company's own Resend account", () => {
  const email = { id: "e-1", orgId: ORG, from: "a1@convo.zillow.com", fromName: "Lou via Zillow", subject: "Re: 77 Oak Ct", text: "Still available.", attachments: [], relay: true, senderCheck: "pass", receivedAt: NOW };
  const thread = { id: "t-0123456789ab", orgId: ORG, subject: "Re: 77 Oak Ct", folder: "inbox", unread: 1, count: 1, lastAt: NOW, lastFrom: "a1@convo.zillow.com", snippet: "Still available.", people: ["a1@convo.zillow.com"] };
  const anyone = () => env.unauthenticatedContext().firestore() as unknown as Firestore;
  const seed = () => env.withSecurityRulesDisabled(async (ctx) => {
    const d = ctx.firestore() as unknown as Firestore;
    await setDoc(doc(d, "orgs", ORG, "inboundEmails", "e-1"), email);
    await setDoc(doc(d, "orgs", ORG, "mail", "status"), { connected: true, keyEnd: "abcd", domains: [] });
    await setDoc(doc(d, "orgs", ORG, "mailboxes", "mb-1"), { id: "mb-1", kind: "identity", address: "ana@sunrise.test", domain: "sunrise.test", createdAt: NOW });
    await setDoc(doc(d, "orgs", ORG, "emailThreads", thread.id), thread);
    await setDoc(doc(d, "orgs", ORG, "emailMessages", "in-1"), { id: "in-1", orgId: ORG, threadId: thread.id, dir: "in", from: "a1@convo.zillow.com", to: [], subject: "Re: 77 Oak Ct", text: "Still available.", attachments: [], at: NOW });
    await setDoc(doc(d, "resendAccounts", ORG), { orgId: ORG, keyEnd: "abcd" });
    await setDoc(doc(d, "resendEvents", `${ORG}_msg_1`), { orgId: ORG, status: "done" });
  });

  it("lets the team read and remove received emails for the lead's thread, and nobody write them", async () => {
    await seed();
    await assertSucceeds(getDoc(doc(db(MAX), "orgs", ORG, "inboundEmails", "e-1")));
    await assertSucceeds(getDocs(collection(db(VIC), "orgs", ORG, "inboundEmails")));
    await assertFails(getDoc(doc(db(EVE), "orgs", ORG, "inboundEmails", "e-1")));
    await assertFails(getDoc(doc(anyone(), "orgs", ORG, "inboundEmails", "e-1")));
    await assertFails(setDoc(doc(db(ANA), "orgs", ORG, "inboundEmails", "e-2"), { ...email, id: "e-2" }));
    await assertFails(updateDoc(doc(db(ANA), "orgs", ORG, "inboundEmails", "e-1"), { text: "Changed" }));
    await assertFails(deleteDoc(doc(db(EVE), "orgs", ORG, "inboundEmails", "e-1")));
    await assertSucceeds(deleteDoc(doc(db(MAX), "orgs", ORG, "inboundEmails", "e-1")));
  });

  it("lets the team read the status, mailboxes and emails, and only the functions write them", async () => {
    await seed();
    for (const path of [["mail", "status"], ["mailboxes", "mb-1"], ["emailMessages", "in-1"]] as const) {
      await assertSucceeds(getDoc(doc(db(VIC), "orgs", ORG, path[0], path[1])));
      await assertFails(getDoc(doc(db(EVE), "orgs", ORG, path[0], path[1])));
      await assertFails(setDoc(doc(db(ANA), "orgs", ORG, path[0], path[1]), { changed: true }, { merge: true }));
      await assertFails(deleteDoc(doc(db(ANA), "orgs", ORG, path[0], path[1])));
    }
    await assertFails(setDoc(doc(db(ANA), "orgs", ORG, "mailboxes", "mb-2"), { id: "mb-2", kind: "identity", address: "x@evil.test", domain: "evil.test", createdAt: NOW }));
    await assertFails(setDoc(doc(db(ANA), "orgs", ORG, "emailMessages", "out-1"), { id: "out-1", threadId: thread.id, dir: "out" }));
  });

  it("lets the team move a conversation, mark it read and link it to a lead, and nothing else", async () => {
    await seed();
    const t = (w: Who) => doc(db(w), "orgs", ORG, "emailThreads", thread.id);
    await assertSucceeds(getDocs(collection(db(MAX), "orgs", ORG, "emailThreads")));
    await assertSucceeds(updateDoc(t(VIC), { folder: "done", unread: 0 }));
    await assertSucceeds(updateDoc(t(MAX), { personId: "p-1", leadId: "l-1" }));
    await assertFails(updateDoc(t(VIC), { folder: "archive" }));
    await assertFails(updateDoc(t(VIC), { unread: -1 }));
    await assertFails(updateDoc(t(VIC), { subject: "Changed" }));
    await assertFails(updateDoc(t(EVE), { folder: "spam" }));
    await assertFails(setDoc(doc(db(ANA), "orgs", ORG, "emailThreads", "t-new000000000"), { ...thread, id: "t-new000000000" }));
    await assertFails(deleteDoc(t(ANA)));
  });

  it("never lets the app touch the sealed account or the event log", async () => {
    await seed();
    for (const path of [["resendAccounts", ORG], ["resendEvents", `${ORG}_msg_1`], ["emulatorResend", "x"]] as const) {
      await assertFails(getDoc(doc(db(ANA), path[0], path[1])));
      await assertFails(setDoc(doc(db(ANA), path[0], path[1]), { orgId: ORG }));
      await assertFails(getDoc(doc(anyone(), path[0], path[1])));
    }
  });
});
