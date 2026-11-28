// The website contact form's function on the emulators. Run with `npm run test:functions`.

import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, doc, getDoc, getDocs, setDoc, type Firestore } from "firebase/firestore";

let env: RulesTestEnvironment;
const ORG = "fortwell-form123";
const NOW = new Date().toISOString();
const URL_ = "http://127.0.0.1:5101/demo-cobunk/us-central1/webForm";
const ORIGIN = "http://localhost:3100";

const admin = async <T>(fn: (d: Firestore) => Promise<T>): Promise<T> => {
  let out: T | undefined;
  await env.withSecurityRulesDisabled(async (ctx) => { out = await fn(ctx.firestore() as unknown as Firestore); });
  return out as T;
};
const inbox = () => admin(async (d) => (await getDocs(collection(d, "orgs", ORG, "webInquiries"))).docs.map((x) => x.data()));
const good = (x: Record<string, unknown> = {}) => ({ orgId: ORG, kind: "room", name: " Kim Lee ", email: "kim@mail.test", phone: "", moveIn: "Now", city: "Fresno", message: "Hi", textOk: false, website: "", elapsed: 8000, ...x });
const send = (body: unknown, origin: string | null = ORIGIN) =>
  fetch(URL_, { method: "POST", headers: { "Content-Type": "application/json", ...(origin ? { Origin: origin } : {}) }, body: JSON.stringify(body) });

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
    await setDoc(doc(d, "orgs", ORG), { name: "Fortwell Living", city: "Fresno", ownerName: "Ana", createdBy: "ana", createdAt: NOW });
    await setDoc(doc(d, "publicForms", ORG), { orgId: ORG, orgName: "Fortwell Living", enabled: true, privacyUrl: "", termsUrl: "", accent: "", updatedAt: NOW });
  });
});

describe("webForm", () => {
  it("saves a cleaned message for the team, and answers the form page's preflight", async () => {
    const pre = await fetch(URL_, { method: "OPTIONS", headers: { Origin: ORIGIN, "Access-Control-Request-Method": "POST" } });
    expect(pre.status).toBe(204);
    expect(pre.headers.get("access-control-allow-origin")).toBe(ORIGIN);
    const r = await send(good());
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true });
    const [q] = await inbox();
    expect(q).toMatchObject({ orgId: ORG, kind: "room", name: "Kim Lee", email: "kim@mail.test", moveIn: "Now", city: "", message: "Hi", textOk: false });
    expect(typeof q.id).toBe("string");
  });

  it("quietly drops a filled-in honeypot, and turns back forms sent too fast or wrong", async () => {
    expect(await (await send(good({ website: "http://spam.test" }))).json()).toEqual({ ok: true });
    const quick = await send(good({ elapsed: 300 }));
    expect(quick.status).toBe(400);
    const bad = await send(good({ email: "", phone: "" }));
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as { error: string }).error).toMatch(/email or a phone/);
    expect(await inbox()).toEqual([]);
  });

  it("only takes posts from CoBunk's own form page", async () => {
    expect((await send(good(), "https://elsewhere.test")).status).toBe(403);
    expect((await send(good(), null)).status).toBe(403);
    expect(await inbox()).toEqual([]);
  });

  it("is closed until the company turns it on", async () => {
    await admin((d) => setDoc(doc(d, "publicForms", ORG), { orgId: ORG, orgName: "Fortwell Living", enabled: false, privacyUrl: "", termsUrl: "", accent: "", updatedAt: NOW }));
    const r = await send(good());
    expect(r.status).toBe(403);
    expect(((await r.json()) as { error: string }).error).toMatch(/isn't taking messages/);
    expect((await send(good({ orgId: "no-such-company" }))).status).toBe(403);
    expect(await inbox()).toEqual([]);
  });

  it("limits each address per hour, and never saves the address itself", async () => {
    let last = 0;
    for (let i = 0; i < 7; i++) last = (await send(good({ email: `k${i}@mail.test` }))).status;
    expect(last).toBe(429);
    expect(await inbox()).toHaveLength(6);
    const ips = await admin(async (d) => (await getDocs(collection(d, "webFormIps"))).docs);
    expect(ips).toHaveLength(1);
    expect(ips[0].id).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(ips[0].data())).not.toContain("127.0.0.1");
    const count = await admin(async (d) => (await getDoc(doc(d, "webFormCounts", ORG))).data());
    expect(count).toMatchObject({ count: 6 });
  });
});
