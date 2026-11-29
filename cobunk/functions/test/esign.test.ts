// Signing finished on the server, on the emulators (auth, firestore, storage, functions):
// an automation sends a document, the signer signs from their link with nobody's app open, and the
// server copies it onto the document, saves the signed PDF and emails the signer their copy, with
// the browser and IP address of each step on the audit trail. Everyone here is made up for the test.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, doc, getDoc, getDocs, serverTimestamp, setDoc, updateDoc, type Firestore } from "firebase/firestore";

let env: RulesTestEnvironment;
const ORG = "sunrise-sign456";
const FUNCTIONS = "http://127.0.0.1:5101/demo-cobunk/us-central1";
const AUTH = "http://127.0.0.1:9199/identitytoolkit.googleapis.com/v1";
const STORAGE = "http://127.0.0.1:9299";
const KEY = "re_emulator_good_signs00000";
const PAST = new Date(Date.now() - 86_400_000).toISOString();
const NOW = new Date().toISOString();
const PHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

const admin = async <T>(fn: (d: Firestore) => Promise<T>): Promise<T> => {
  let out: T | undefined;
  await env.withSecurityRulesDisabled(async (ctx) => { out = await fn(ctx.firestore() as unknown as Firestore); });
  return out as T;
};
const read = (...path: string[]) => admin(async (d) => (await getDoc(doc(d, path.join("/")))).data());
const all = (...path: string[]) => admin(async (d) => (await getDocs(collection(d, path.join("/")))).docs.map((x) => x.data()));
const put = (path: string, data: Record<string, unknown>) => admin((d) => setDoc(doc(d, path), data));
const fake = (key: string) => read("emulatorResend", createHash("sha256").update(key).digest("hex").slice(0, 24)) as Promise<{ sent: { to: string[]; subject: string; text?: string }[] } | undefined>;

async function signUp(email: string) {
  const r = await fetch(`${AUTH}/accounts:signUp?key=demo`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password: "emulator-pass-1", returnSecureToken: true }) });
  const j = (await r.json()) as { localId: string; idToken: string };
  return { uid: j.localId, token: j.idToken };
}
async function call(name: string, token: string | null, data: unknown, headers: Record<string, string> = {}) {
  const r = await fetch(`${FUNCTIONS}/${name}`, { method: "POST", headers: { "Content-Type": "application/json", ...headers, ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ data }) });
  return (await r.json()) as { result?: Record<string, unknown>; error?: { status: string; message: string } };
}
async function until<T>(fn: () => Promise<T>, ok: (x: T) => boolean, ms = 120000): Promise<T> {
  const end = Date.now() + ms;
  let last = await fn();
  while (!ok(last) && Date.now() < end) {
    await new Promise((r) => setTimeout(r, 500));
    last = await fn();
  }
  return last;
}
/** A file in the storage emulator: its bytes, or null. */
async function stored(path: string): Promise<Uint8Array | null> {
  const r = await fetch(`${STORAGE}/v0/b/demo-cobunk.appspot.com/o/${encodeURIComponent(path)}?alt=media`, { headers: { Authorization: "Bearer owner" } });
  return r.ok ? new Uint8Array(await r.arrayBuffer()) : null;
}

type Signer = { token: string; personId?: string; status: string; signedAt?: string; devices?: Record<string, { ip: string; ua: string }> };
type Esign = { signers: Signer[]; signedFile?: { path: string; sha: string; copyKey?: string }; copies?: { to: string[] }; events: { what: string }[] };
type DocRec = { status: string; esign?: Esign };

let owner: { uid: string; token: string };

beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: "demo-cobunk", firestore: { rules: readFileSync("firestore.rules", "utf8"), host: "127.0.0.1", port: 8180 } });
  owner = await signUp(`ana.s${Date.now()}@example.com`);
});
afterAll(async () => env?.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await put(`orgs/${ORG}`, { name: "Sunrise Homes", city: "Riverside", ownerName: "Ana Owner", createdBy: owner.uid, createdAt: NOW });
  await put(`orgs/${ORG}/members/${owner.uid}`, { uid: owner.uid, email: "ana@example.com", name: "Ana", role: "owner", joinedAt: NOW });
  await put(`orgs/${ORG}/houses/h1`, { id: "h1", orgId: ORG, address: "12 Elm St", city: "Riverside", state: "CA", ownerId: "p-lou", bedrooms: 4, status: "open", source: "referral", rooms: [{ id: "r1", name: "Room 1", beds: [{ id: "b1", label: "Bed A", status: "open", price: 750 }] }], createdAt: PAST, _o: 0 });
  await put(`orgs/${ORG}/people/p-dana`, { id: "p-dana", orgId: ORG, name: "Dana Reyes", email: "dana@example.test", textOk: false, roles: ["applicant"], createdAt: PAST, _o: 0 });
  await put(`orgs/${ORG}/placements/pl1`, { id: "pl1", orgId: ORG, personId: "p-dana", source: "website", houseId: "h1", bedId: "b1", step: 3, completed: [], checks: {}, fields: { moveIn: "2030-05-06" }, screen: {}, decision: "approved", status: "active", createdAt: PAST, savedAt: NOW, _o: 0 });
  const trigger = { kind: "applicant_approved" };
  const goals = [{ kind: "opted_out", on: true }];
  const steps = [{ id: "s1", type: "send_document", config: { doc: "membership", subject: "{doc_title} to sign", body: "Hi {first_name}, please sign here: {signing_link}" } }];
  await put(`orgs/${ORG}/workflows/wf-doc`, { id: "wf-doc", orgId: ORG, name: "wf-doc", status: "live", trigger, goals, steps, published: { n: 1, at: PAST, trigger, goals, steps }, liveSince: PAST, createdAt: PAST, updatedAt: PAST, _o: 0 });
  expect((await call("connectResend", owner.token, { orgId: ORG, apiKey: KEY })).result?.webhook).toBe("on");
  expect((await call("saveMailbox", owner.token, { orgId: ORG, action: "add", kind: "identity", address: "hello@sunrisehomes.test", name: "Sunrise Homes" })).result?.ok).toBe(true);
});

describe("signing, finished on the server", () => {
  it("copies the signature on, saves the signed PDF and emails the signer their copy, with where each step came from", async () => {
    expect((await call("runAutomationsNow", owner.token, { orgId: ORG })).result).toMatchObject({ ran: true });
    const docs = await until(() => all("orgs", ORG, "docs") as Promise<DocRec[]>, (x) => x.some((d) => d.status === "sent"));
    const sent = docs.find((d) => d.status === "sent")!;
    const docId = (sent as unknown as { id: string }).id;
    const token = sent.esign!.signers.find((x) => x.personId === "p-dana")!.token;

    // The signer, from their link: no account, nobody's app open.
    const signer = env.unauthenticatedContext().firestore() as unknown as Firestore;
    await updateDoc(doc(signer, "signing", token), { openedAt: serverTimestamp() });
    expect((await call("noteSigningDevice", null, { token, step: "opened" }, { "User-Agent": PHONE, "X-Forwarded-For": "203.0.113.7" })).result?.ok).toBe(true);
    await updateDoc(doc(signer, "signing", token), { signedName: "Dana Reyes", signedAt: serverTimestamp(), agreed: true, method: "typed", values: {} });
    expect((await call("noteSigningDevice", null, { token, step: "signed" }, { "User-Agent": PHONE, "X-Forwarded-For": "203.0.113.7" })).result?.ok).toBe(true);

    // The server finishes it.
    const done = await until(() => read("orgs", ORG, "docs", docId) as Promise<DocRec>, (d) => !!d.esign?.copies);
    expect(done.status).toBe("signed");
    const sg = done.esign!.signers.find((x) => x.token === token)!;
    expect(sg.status).toBe("signed");
    expect(sg.devices?.signed?.ua).toBe(PHONE);
    // Google's front end adds the caller's address last; the emulator has none, so the test adds it the same way.
    expect(sg.devices?.opened?.ip).toBe("203.0.113.7");
    expect(done.esign!.copies!.to).toEqual(["Dana Reyes"]);

    // The signed PDF is with the files and where the copy link opens it.
    const file = await stored(done.esign!.signedFile!.path);
    expect(file && Buffer.from(file.slice(0, 5)).toString()).toBe("%PDF-");
    expect(createHash("sha256").update(file!).digest("hex")).toBe(done.esign!.signedFile!.sha);
    expect(await stored(`signingFiles/${ORG}/${done.esign!.signedFile!.copyKey}/document.pdf`)).not.toBeNull();
    const files = (await all("orgs", ORG, "files")) as { kind?: string; path?: string }[];
    expect(files.some((f) => f.path === done.esign!.signedFile!.path)).toBe(true);

    // Dana gets her copy, once.
    const mail = await until(async () => (await fake(KEY))?.sent ?? [], (x) => x.some((m) => /^Signed:/.test(m.subject)));
    const copies = mail.filter((m) => /^Signed:/.test(m.subject));
    expect(copies).toHaveLength(1);
    expect(copies[0].to).toEqual(["dana@example.test"]);
    expect(copies[0].text).toContain(`/sign/${token}?copy=${done.esign!.signedFile!.copyKey}`);

    // Where a step came from is noted once: a second call doesn't change it, and the signer can't write it.
    await call("noteSigningDevice", null, { token, step: "signed" }, { "User-Agent": "Other browser" });
    expect(((await read("signing", token)) as { devices: Record<string, { ua: string }> }).devices.signed.ua).toBe(PHONE);
    await expect(updateDoc(doc(signer, "signing", token), { "devices.signed": { ip: "1.2.3.4", ua: "x" } })).rejects.toThrow();
    expect((await call("noteSigningDevice", null, { token: "short", step: "signed" })).error?.status).toBe("INVALID_ARGUMENT");
  });
});
