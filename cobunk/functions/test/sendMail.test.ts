// The sendMail function on the emulators. Run with `npm run test:functions`. With no RESEND_API_KEY
// (always so in the emulator), emails are logged and marked sent with `test: true`.

import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc, type Firestore } from "firebase/firestore";

let env: RulesTestEnvironment;
const ORG = "sunrise-abc234";
const NOW = new Date().toISOString();
const DAY = NOW.slice(0, 10);

const db = (uid: string, email: string): Firestore => env.authenticatedContext(uid, { email, email_verified: true }).firestore() as unknown as Firestore;
const admin = async (fn: (d: Firestore) => Promise<void>) => env.withSecurityRulesDisabled((ctx) => fn(ctx.firestore() as unknown as Firestore));

/** Waits for the function to finish with an email, and returns what it wrote. */
async function settled(id: string) {
  for (let i = 0; i < 60; i++) {
    let data: Record<string, unknown> | undefined;
    await admin(async (d) => { data = (await getDoc(doc(d, "orgs", ORG, "outbox", id))).data(); });
    if (data && !["queued", "sending"].includes(String(data.status))) return data;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`${id} was never sent`);
}

const mail = (id: string, extra: Record<string, unknown> = {}) => ({
  id, kind: "message", personId: "p-kim", subject: "Your room", text: "Hi Kim, it's ready.", createdBy: "vic", createdAt: NOW, status: "queued", ...extra,
});

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-cobunk",
    firestore: { rules: readFileSync("firestore.rules", "utf8"), host: "127.0.0.1", port: 8180 },
  });
});
afterAll(async () => env?.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await admin(async (d) => {
    await setDoc(doc(d, "orgs", ORG), { name: "Sunrise Homes", city: "Riverside", ownerName: "Ana", createdBy: "ana", createdAt: NOW });
    await setDoc(doc(d, "orgs", ORG, "members", "ana"), { uid: "ana", email: "ana@example.com", name: "Ana Diaz", role: "owner", joinedAt: NOW });
    await setDoc(doc(d, "orgs", ORG, "members", "vic"), { uid: "vic", email: "vic@example.com", name: "Vic Lane", role: "va", joinedAt: NOW });
    await setDoc(doc(d, "orgs", ORG, "people", "p-kim"), { id: "p-kim", orgId: ORG, name: "Kim", email: " Kim@Example.com ", _o: 0 });
    await setDoc(doc(d, "orgs", ORG, "people", "p-noemail"), { id: "p-noemail", orgId: ORG, name: "Sam", _o: 1 });
    await setDoc(doc(d, "orgs", ORG, "invites", "joy@example.com"), { email: "joy@example.com", role: "bookkeeper", orgName: "Sunrise Homes", invitedBy: "Ana", createdAt: NOW });
  });
});

describe("sendMail", () => {
  it("sends to the address on the person's record", async () => {
    await setDoc(doc(db("vic", "vic@example.com"), "orgs", ORG, "outbox", "m1"), mail("m1"));
    const done = await settled("m1");
    expect(done).toMatchObject({ status: "sent", to: "kim@example.com", test: true });
    expect(done.sentAt).toEqual(expect.any(String));
  });

  it("sends a team invite to the invited address", async () => {
    const { personId: _p, ...rest } = mail("i1", { kind: "invite", inviteEmail: "joy@example.com", createdBy: "ana" });
    void _p;
    await setDoc(doc(db("ana", "ana@example.com"), "orgs", ORG, "outbox", "i1"), rest);
    expect(await settled("i1")).toMatchObject({ status: "sent", to: "joy@example.com" });
  });

  it("holds an email for someone with no address, and says why", async () => {
    await setDoc(doc(db("vic", "vic@example.com"), "orgs", ORG, "outbox", "m2"), mail("m2", { personId: "p-noemail" }));
    expect(await settled("m2")).toMatchObject({ status: "blocked", error: expect.stringMatching(/no email address/) });
  });

  it("stops at the company's daily limit", async () => {
    await admin(async (d) => { await setDoc(doc(d, "mailCounts", ORG), { day: DAY, count: 100 }); });
    await setDoc(doc(db("vic", "vic@example.com"), "orgs", ORG, "outbox", "m3"), mail("m3"));
    expect(await settled("m3")).toMatchObject({ status: "blocked", error: expect.stringMatching(/100 emails today/) });
  });

  it("counts each email once", async () => {
    await setDoc(doc(db("vic", "vic@example.com"), "orgs", ORG, "outbox", "m4"), mail("m4"));
    await setDoc(doc(db("vic", "vic@example.com"), "orgs", ORG, "outbox", "m5"), mail("m5"));
    await settled("m4");
    await settled("m5");
    let count: unknown;
    await admin(async (d) => { count = (await getDoc(doc(d, "mailCounts", ORG))).data(); });
    expect(count).toEqual({ day: DAY, count: 2 });
  });
});
