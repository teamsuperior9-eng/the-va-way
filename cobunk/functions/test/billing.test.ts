// CoBunk's plans on the emulators. Run with `npm run test:functions`. With no STRIPE_SECRET_KEY
// (always so in the emulator), choosing a plan turns it on in test mode. The billing webhook is
// checked with the emulator's placeholder signing secret, using the event's own subscription.

import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { deleteDoc, doc, getDoc, setDoc, Timestamp, type Firestore } from "firebase/firestore";

let env: RulesTestEnvironment;
const ORG = "sunrise-bill123";
const NOW = new Date().toISOString();
const DAY = 86_400_000;
const FUNCTIONS = "http://127.0.0.1:5101/demo-cobunk/us-central1";
const AUTH = "http://127.0.0.1:9199/identitytoolkit.googleapis.com/v1";
const ORIGIN = "http://localhost:3100";
const WEBHOOK_SECRET = "emulator-only";

const admin = async <T>(fn: (d: Firestore) => Promise<T>): Promise<T> => {
  let out: T | undefined;
  await env.withSecurityRulesDisabled(async (ctx) => { out = await fn(ctx.firestore() as unknown as Firestore); });
  return out as T;
};

async function signUp(email: string) {
  const r = await fetch(`${AUTH}/accounts:signUp?key=demo`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password: "emulator-pass-1", returnSecureToken: true }) });
  const j = (await r.json()) as { localId: string; idToken: string };
  return { uid: j.localId, token: j.idToken };
}

async function call(name: string, token: string | null, data: unknown) {
  const r = await fetch(`${FUNCTIONS}/${name}`, { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ data }) });
  return (await r.json()) as { result?: Record<string, unknown>; error?: { status: string; message: string } };
}

async function webhook(event: unknown, secret = WEBHOOK_SECRET) {
  const body = JSON.stringify(event);
  const t = Math.floor(Date.now() / 1000);
  const sig = createHmac("sha256", secret).update(`${t}.${body}`).digest("hex");
  return fetch(`${FUNCTIONS}/billingWebhook`, { method: "POST", headers: { "Content-Type": "application/json", "Stripe-Signature": `t=${t},v1=${sig}` }, body });
}

const billing = () => admin(async (d) => (await getDoc(doc(d, "orgs", ORG, "billing", "subscription"))).data());
const beds = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `b${i}`, label: `Bed ${i}`, price: 800, status: "open" }));

let owner: { uid: string; token: string };
let va: { uid: string; token: string };

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-cobunk",
    firestore: { rules: readFileSync("firestore.rules", "utf8"), host: "127.0.0.1", port: 8180 },
  });
  const stamp = Date.now();
  [owner, va] = await Promise.all([`ana.b${stamp}@example.com`, `vic.b${stamp}@example.com`].map(signUp));
});
afterAll(async () => env?.cleanup());

/** A company whose trial started some days ago, with one house of `n` beds. */
async function company(trialDaysAgo: number, n = 6) {
  await env.clearFirestore();
  await admin(async (d) => {
    await setDoc(doc(d, "orgs", ORG), { name: "Sunrise Homes", city: "Riverside", ownerName: "Ana", createdBy: owner.uid, createdAt: NOW, trialStart: Timestamp.fromMillis(Date.now() - trialDaysAgo * DAY) });
    await setDoc(doc(d, "orgs", ORG, "members", owner.uid), { uid: owner.uid, email: "ana@example.com", name: "Ana", role: "owner", joinedAt: NOW });
    await setDoc(doc(d, "orgs", ORG, "members", va.uid), { uid: va.uid, email: "vic@example.com", name: "Vic", role: "va", joinedAt: NOW });
    await setDoc(doc(d, "orgs", ORG, "houses", "oak"), { id: "oak", orgId: ORG, address: "77 Oak Ct", rooms: [{ id: "r1", name: "Room 1", beds: beds(n) }], _o: 0 });
  });
}

describe("choosing a plan", () => {
  beforeEach(() => company(3));

  it("lets an owner choose one (test mode here) and sends them back to Billing", async () => {
    const r = await call("subscribe", owner.token, { orgId: ORG, plan: "starter", origin: ORIGIN });
    expect(r.result).toMatchObject({ test: true, url: `${ORIGIN}/settings/billing?billing=test` });
    expect(await billing()).toMatchObject({ status: "active", plan: "starter", test: true });
    // Once is enough: after that it's a plan change.
    expect((await call("subscribe", owner.token, { orgId: ORG, plan: "growth", origin: ORIGIN })).error?.status).toBe("FAILED_PRECONDITION");
  });

  it("is for owners only, from CoBunk's own addresses", async () => {
    expect((await call("subscribe", va.token, { orgId: ORG, plan: "starter", origin: ORIGIN })).error?.status).toBe("PERMISSION_DENIED");
    expect((await call("subscribe", null, { orgId: ORG, plan: "starter", origin: ORIGIN })).error?.status).toBe("UNAUTHENTICATED");
    expect((await call("subscribe", owner.token, { orgId: ORG, plan: "starter", origin: "https://evil.example" })).error?.status).toBe("INVALID_ARGUMENT");
    expect((await call("subscribe", owner.token, { orgId: ORG, plan: "free", origin: ORIGIN })).error?.status).toBe("INVALID_ARGUMENT");
    expect(await billing()).toBeUndefined();
  });

  it("won't pick a plan too small for the company's beds, counted on the server", async () => {
    await company(3, 13);
    const r = await call("subscribe", owner.token, { orgId: ORG, plan: "starter", origin: ORIGIN });
    expect(r.error).toMatchObject({ status: "FAILED_PRECONDITION", message: expect.stringMatching(/up to 12 beds, and your houses have 13/) });
    expect((await call("subscribe", owner.token, { orgId: ORG, plan: "growth", origin: ORIGIN })).result?.test).toBe(true);
    expect((await call("changePlan", owner.token, { orgId: ORG, plan: "starter" })).error?.status).toBe("FAILED_PRECONDITION");
  });

  it("switches plans, and ends a test plan", async () => {
    await call("subscribe", owner.token, { orgId: ORG, plan: "starter", origin: ORIGIN });
    expect((await call("changePlan", va.token, { orgId: ORG, plan: "portfolio" })).error?.status).toBe("PERMISSION_DENIED");
    expect((await call("changePlan", owner.token, { orgId: ORG, plan: "portfolio" })).result?.billing).toMatchObject({ plan: "portfolio", status: "active" });
    expect((await call("billingPortal", owner.token, { orgId: ORG, origin: ORIGIN })).error?.status).toBe("FAILED_PRECONDITION");
    expect((await call("billingPortal", owner.token, { orgId: ORG, endTest: true })).result).toEqual({ ended: true });
    expect(await billing()).toBeUndefined();
  });
});

describe("after the free trial", () => {
  it("stops sending email until there's a plan, and starts again with one", async () => {
    await company(15);
    const email = { orgId: ORG, mode: "new", to: [], subject: "Hi", text: "Hello", requestId: "req-trial-0001" };
    expect((await call("sendEmail", va.token, email)).error?.status).toBe("FAILED_PRECONDITION");
    await call("subscribe", owner.token, { orgId: ORG, plan: "starter", origin: ORIGIN });
    // Past the plan check now: it stops at the next question, who to send it to.
    expect((await call("sendEmail", va.token, email)).error?.message).toBe("Add who to send it to.");
  });
});

describe("Stripe's billing webhook", () => {
  const sub = (id: string, status: string, plan = "growth", customer = "cus_1") => ({
    id: `evt_${id}_${status}`, type: "customer.subscription.updated",
    data: { object: { id, object: "subscription", status, customer, cancel_at_period_end: false, metadata: { orgId: ORG, plan }, items: { data: [{ id: "si_1", current_period_end: Math.floor(Date.now() / 1000) + 30 * 86400, price: { lookup_key: `cobunk_${plan}_monthly_v1` } }] } } },
  });

  beforeEach(async () => {
    await company(20);
    await admin((d) => deleteDoc(doc(d, "orgs", ORG, "billing", "subscription")));
  });

  it("turns away anything not signed with the endpoint's secret", async () => {
    expect((await webhook(sub("sub_1", "active"), "whsec_wrong")).status).toBe(400);
    expect(await billing()).toBeUndefined();
  });

  it("keeps the company's plan matching Stripe", async () => {
    expect((await webhook(sub("sub_1", "active"))).status).toBe(200);
    expect(await billing()).toMatchObject({ status: "active", plan: "growth", subscriptionId: "sub_1", customerId: "cus_1" });
    await webhook(sub("sub_1", "past_due"));
    expect((await billing())?.status).toBe("past_due");
    await webhook({ ...sub("sub_1", "canceled"), type: "customer.subscription.deleted" });
    expect((await billing())?.status).toBe("canceled");
  });

  it("won't let an old subscription ending undo a newer one, or another customer's change it", async () => {
    await webhook(sub("sub_2", "active"));
    await webhook({ ...sub("sub_1", "canceled"), type: "customer.subscription.deleted" });
    expect(await billing()).toMatchObject({ status: "active", subscriptionId: "sub_2" });
    await webhook(sub("sub_9", "canceled", "growth", "cus_other"));
    expect(await billing()).toMatchObject({ status: "active", subscriptionId: "sub_2" });
  });

  it("ignores events from companies' own Stripe accounts", async () => {
    expect((await webhook({ ...sub("sub_1", "active"), account: "acct_someone" })).status).toBe(200);
    expect(await billing()).toBeUndefined();
  });
});
