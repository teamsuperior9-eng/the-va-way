// readListing on the emulators. Run with `npm run test:functions`. In the emulator it never calls
// Gemini: it answers with the instant reader's result, marked as a sample.

import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc, type Firestore } from "firebase/firestore";

let env: RulesTestEnvironment;
const ORG = "sunrise-list123";
const NOW = new Date().toISOString();
const FUNCTIONS = "http://127.0.0.1:5101/demo-cobunk/us-central1";
const AUTH = "http://127.0.0.1:9199/identitytoolkit.googleapis.com/v1";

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

async function call(token: string | null, data: unknown) {
  const r = await fetch(`${FUNCTIONS}/readListing`, { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ data }) });
  return (await r.json()) as { result?: { listing: Record<string, unknown>; sample: boolean }; error?: { status: string; message: string } };
}

const ZILLOW = `4521 Magnolia Ave, Riverside, CA 92506
$1,950/mo
3 bd 2 ba 1,420 sqft
Listed by property owner
Dana Whitlock`;

let va: { uid: string; token: string };
let stranger: { uid: string; token: string };

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-cobunk",
    firestore: { rules: readFileSync("firestore.rules", "utf8"), host: "127.0.0.1", port: 8180 },
  });
  const stamp = Date.now();
  [va, stranger] = await Promise.all([`vic.l${stamp}@example.com`, `sam.l${stamp}@example.com`].map(signUp));
  await env.clearFirestore();
  await admin(async (d) => {
    await setDoc(doc(d, "orgs", ORG), { name: "Sunrise Homes", city: "Riverside", ownerName: "Ana", createdBy: va.uid, createdAt: NOW });
    await setDoc(doc(d, "orgs", ORG, "members", va.uid), { uid: va.uid, email: "vic@example.com", name: "Vic", role: "va", joinedAt: NOW });
  });
});
afterAll(async () => env?.cleanup());

describe("reading a pasted listing", () => {
  it("reads it for a team member, as a sample in the emulator, without using the AI allowance", async () => {
    const r = await call(va.token, { orgId: ORG, text: ZILLOW, url: "https://www.zillow.com/homedetails/x/1_zpid/" });
    expect(r.error).toBeUndefined();
    expect(r.result?.sample).toBe(true);
    expect(r.result?.listing).toMatchObject({ site: "zillow", address: "4521 Magnolia Ave", city: "Riverside", rent: 1950, bedrooms: 3, who: "owner", posterName: "Dana Whitlock" });
    expect(await admin(async (d) => (await getDoc(doc(d, "aiCounts", ORG))).exists())).toBe(false);
  });

  it("is for the company's team only", async () => {
    expect((await call(null, { orgId: ORG, text: ZILLOW })).error?.status).toBe("UNAUTHENTICATED");
    expect((await call(stranger.token, { orgId: ORG, text: ZILLOW })).error?.status).toBe("PERMISSION_DENIED");
    expect((await call(va.token, { orgId: "a/b", text: ZILLOW })).error?.status).toBe("INVALID_ARGUMENT");
  });

  it("needs some text, and cuts long text", async () => {
    expect((await call(va.token, { orgId: ORG, text: "hi" })).error?.status).toBe("INVALID_ARGUMENT");
    const r = await call(va.token, { orgId: ORG, text: ZILLOW + "\n" + "x ".repeat(20000), url: "javascript:alert(1)" });
    expect(r.result?.listing).toMatchObject({ site: "other", rent: 1950 });
  });
});
