// Tests for firestore.rules. Run with `npm run test:rules` (starts the Firestore emulator).

import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { collectionGroup, deleteDoc, doc, getDoc, getDocs, query, setDoc, where, writeBatch, type Firestore } from "firebase/firestore";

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
    b.set(doc(d, "orgs", "eve-co"), { name: "Eve Co", city: "", ownerName: "Eve", createdBy: EVE.uid, createdAt: NOW });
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
    b.set(doc(d, "orgs", "eve-co"), { name: "Eve Co", city: "", ownerName: "Eve", createdBy: EVE.uid, createdAt: NOW });
    b.set(doc(d, "orgs", "eve-co", "members", EVE.uid), member(EVE, "va"));
    await assertFails(b.commit());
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
