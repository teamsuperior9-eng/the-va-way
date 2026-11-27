// The Stripe functions on the emulators. Run with `npm run test:functions`. With no
// STRIPE_SECRET_KEY (always so in the emulator), connecting turns on test mode and paying records
// the payment at once. The webhook is checked with the emulator's placeholder signing secret.

import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, doc, getDoc, getDocs, setDoc, type Firestore } from "firebase/firestore";

let env: RulesTestEnvironment;
const ORG = "sunrise-pay123";
const NOW = new Date().toISOString();
const pad = (n: number) => String(n).padStart(2, "0");
const d = new Date();
const TODAY = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const FIRST = `${TODAY.slice(0, 7)}-01`;
const FUNCTIONS = "http://127.0.0.1:5101/demo-cobunk/us-central1";
const AUTH = "http://127.0.0.1:9199/identitytoolkit.googleapis.com/v1";
const ORIGIN = "http://localhost:3100";
// The placeholder written by functions/scripts/emulator-secret.mjs.
const WEBHOOK_SECRET = "emulator-only";

const admin = async <T>(fn: (d: Firestore) => Promise<T>): Promise<T> => {
  let out: T | undefined;
  await env.withSecurityRulesDisabled(async (ctx) => { out = await fn(ctx.firestore() as unknown as Firestore); });
  return out as T;
};

/** A signed-in user on the Auth emulator: their uid and ID token. */
async function signUp(email: string) {
  const r = await fetch(`${AUTH}/accounts:signUp?key=demo`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password: "emulator-pass-1", returnSecureToken: true }) });
  const j = (await r.json()) as { localId: string; idToken: string };
  return { uid: j.localId, token: j.idToken };
}

/** Calls a callable function the way the app does. */
async function call(name: string, token: string | null, data: unknown) {
  const r = await fetch(`${FUNCTIONS}/${name}`, { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ data }) });
  return (await r.json()) as { result?: Record<string, unknown>; error?: { status: string; message: string } };
}

async function webhook(event: unknown, secret = WEBHOOK_SECRET) {
  const body = JSON.stringify(event);
  const t = Math.floor(Date.now() / 1000);
  const sig = createHmac("sha256", secret).update(`${t}.${body}`).digest("hex");
  return fetch(`${FUNCTIONS}/stripeWebhook`, { method: "POST", headers: { "Content-Type": "application/json", "Stripe-Signature": `t=${t},v1=${sig}` }, body });
}

const payments = () => admin(async (d) => (await getDocs(collection(d, "orgs", ORG, "payments"))).docs.map((x) => x.data()));

let owner: { uid: string; token: string };
let va: { uid: string; token: string };
let roy: { uid: string; token: string };
let stranger: { uid: string; token: string };

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-cobunk",
    firestore: { rules: readFileSync("firestore.rules", "utf8"), host: "127.0.0.1", port: 8180 },
  });
  const stamp = Date.now();
  [owner, va, roy, stranger] = await Promise.all([`ana${stamp}@example.com`, `vic${stamp}@example.com`, `roy${stamp}@example.com`, `eve${stamp}@example.com`].map(signUp));
});
afterAll(async () => env?.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await admin(async (d) => {
    await setDoc(doc(d, "orgs", ORG), { name: "Sunrise Homes", city: "Riverside", ownerName: "Ana", createdBy: owner.uid, createdAt: NOW });
    await setDoc(doc(d, "orgs", ORG, "members", owner.uid), { uid: owner.uid, email: "ana@example.com", name: "Ana", role: "owner", joinedAt: NOW });
    await setDoc(doc(d, "orgs", ORG, "members", va.uid), { uid: va.uid, email: "vic@example.com", name: "Vic", role: "va", joinedAt: NOW });
    await setDoc(doc(d, "orgs", ORG, "residents", roy.uid), { uid: roy.uid, email: "roy@example.com", name: "Roy", personId: "p-roy", joinedAt: NOW });
    await setDoc(doc(d, "orgs", ORG, "houses", "oak"), { id: "oak", orgId: ORG, address: "77 Oak Ct", city: "Riverside", _o: 0 });
    // Roy pays $900 on the 1st, starting this month: this month's rent is owed.
    await setDoc(doc(d, "orgs", ORG, "accounts", "acc-roy"), { id: "acc-roy", orgId: ORG, personId: "p-roy", houseId: "oak", plan: "monthly", amount: 900, dueDay: 1, startOn: FIRST, payer: "member", autopay: false, createdAt: NOW, _o: 0 });
    await setDoc(doc(d, "orgs", ORG, "portal", "p-roy"), { personId: "p-roy", name: "Roy", payments: [] });
  });
});

describe("connecting Stripe", () => {
  it("lets an owner connect (test mode here) and sends them back to CoBunk", async () => {
    const r = await call("connectStripe", owner.token, { orgId: ORG, origin: ORIGIN });
    expect(r.result).toMatchObject({ test: true, url: `${ORIGIN}/settings/integrations?stripe=done` });
    const acct = await admin(async (d) => (await getDoc(doc(d, "orgs", ORG, "stripe", "account"))).data());
    expect(acct).toMatchObject({ ready: true, test: true });
  });

  it("refuses anyone but an owner, and addresses that aren't CoBunk's", async () => {
    expect((await call("connectStripe", va.token, { orgId: ORG, origin: ORIGIN })).error?.status).toBe("PERMISSION_DENIED");
    expect((await call("connectStripe", stranger.token, { orgId: ORG, origin: ORIGIN })).error?.status).toBe("PERMISSION_DENIED");
    expect((await call("connectStripe", null, { orgId: ORG, origin: ORIGIN })).error?.status).toBe("UNAUTHENTICATED");
    expect((await call("connectStripe", owner.token, { orgId: ORG, origin: "https://evil.example" })).error?.status).toBe("INVALID_ARGUMENT");
  });
});

describe("paying rent", () => {
  it("won't take a payment until the house has connected Stripe", async () => {
    expect((await call("payRent", roy.token, { orgId: ORG, origin: ORIGIN, today: TODAY })).error?.status).toBe("FAILED_PRECONDITION");
  });

  it("charges what the records say is owed, records it once, and shows it in the member's app", async () => {
    await call("connectStripe", owner.token, { orgId: ORG, origin: ORIGIN });
    const r = await call("payRent", roy.token, { orgId: ORG, origin: ORIGIN, today: TODAY });
    expect(r.result).toMatchObject({ test: true, amount: 900, url: `${ORIGIN}/my/rent?paid=test` });
    const saved = await payments();
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ accountId: "acc-roy", personId: "p-roy", houseId: "oak", amount: 900, forDue: FIRST, method: "card", online: { test: true } });
    const portal = await admin(async (d) => (await getDoc(doc(d, "orgs", ORG, "portal", "p-roy"))).data());
    expect(portal?.payments).toEqual([expect.objectContaining({ amount: 900, forDue: FIRST })]);
  });

  it("is only for members of the house", async () => {
    await call("connectStripe", owner.token, { orgId: ORG, origin: ORIGIN });
    expect((await call("payRent", stranger.token, { orgId: ORG, origin: ORIGIN, today: TODAY })).error?.status).toBe("PERMISSION_DENIED");
    expect((await call("payRent", owner.token, { orgId: ORG, origin: ORIGIN, today: TODAY })).error?.status).toBe("PERMISSION_DENIED");
    expect(await payments()).toHaveLength(0);
  });
});

describe("Stripe's webhook", () => {
  const event = (account: string, id = "cs_test_1") => ({
    id: `evt_${id}`, type: "checkout.session.completed", account,
    data: { object: { object: "checkout.session", id, payment_status: "paid", metadata: { kind: "rent", orgId: ORG, personId: "p-roy", accountId: "acc-roy", parts: `${FIRST}:900` } } },
  });

  beforeEach(async () => {
    await admin((d) => setDoc(doc(d, "orgs", ORG, "stripe", "account"), { accountId: "acct_real_1", ready: true, detailsSubmitted: true, chargesEnabled: true, payoutsEnabled: true, updatedAt: NOW }));
  });

  it("turns away anything not signed with the endpoint's secret", async () => {
    expect((await webhook(event("acct_real_1"), "whsec_wrong")).status).toBe(400);
    expect(await payments()).toHaveLength(0);
  });

  it("records a paid checkout from the company's own Stripe account, once", async () => {
    expect((await webhook(event("acct_real_1"))).status).toBe(200);
    expect((await webhook(event("acct_real_1"))).status).toBe(200);
    const saved = await payments();
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ amount: 900, forDue: FIRST, method: "card", label: "Paid online", online: { session: "cs_test_1" } });
  });

  it("ignores a checkout from some other Stripe account", async () => {
    expect((await webhook(event("acct_someone_else", "cs_test_2"))).status).toBe(200);
    expect(await payments()).toHaveLength(0);
  });
});
