// Automations on the server, on the emulators. Run with `npm run test:functions`.
// The emulator never calls Resend or the AI: resend-emulator.ts stands in for the company's account,
// and the AI's answers come from the records (sampleReply). Everyone here is made up for the test.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, doc, getDoc, getDocs, setDoc, type Firestore } from "firebase/firestore";

let env: RulesTestEnvironment;
const ORG = "sunrise-auto789";
const FUNCTIONS = "http://127.0.0.1:5101/demo-cobunk/us-central1";
const AUTH = "http://127.0.0.1:9199/identitytoolkit.googleapis.com/v1";
const KEY = "re_emulator_good_autos00000";
const PAST = new Date(Date.now() - 86_400_000).toISOString();
const NOW = new Date().toISOString();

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
async function call(name: string, token: string | null, data: unknown) {
  const r = await fetch(`${FUNCTIONS}/${name}`, { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ data }) });
  return (await r.json()) as { result?: Record<string, unknown>; error?: { status: string; message: string } };
}
/** Waits for a record to match, since the triggers run a moment after the write. */
async function until<T>(fn: () => Promise<T>, ok: (x: T) => boolean, ms = 120000): Promise<T> {
  const end = Date.now() + ms;
  let last = await fn();
  while (!ok(last) && Date.now() < end) {
    await new Promise((r) => setTimeout(r, 500));
    last = await fn();
  }
  return last;
}

type Send = { id: string; status: string; auto?: boolean; note?: string; body: string; subject?: string; channel: string; docId?: string };
const sends = () => all("orgs", ORG, "toSend") as Promise<Send[]>;

let owner: { uid: string; token: string };
let stranger: { uid: string; token: string };

beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: "demo-cobunk", firestore: { rules: readFileSync("firestore.rules", "utf8"), host: "127.0.0.1", port: 8180 } });
  const stamp = Date.now();
  [owner, stranger] = await Promise.all([`ana.a${stamp}@example.com`, `sam.a${stamp}@example.com`].map(signUp));
});
afterAll(async () => env?.cleanup());

const flow = (id: string, trigger: Record<string, unknown>, steps: Record<string, unknown>[]) => {
  const goals = [{ kind: "replied", on: false }, { kind: "interested", on: false }, { kind: "opted_out", on: true }];
  return { id, orgId: ORG, name: id, status: "live", trigger, goals, steps, published: { n: 1, at: PAST, trigger, goals, steps }, liveSince: PAST, createdAt: PAST, updatedAt: PAST, _o: 0 };
};

beforeEach(async () => {
  await env.clearFirestore();
  await put(`orgs/${ORG}`, { name: "Sunrise Homes", city: "Riverside", ownerName: "Ana Owner", createdBy: owner.uid, createdAt: NOW });
  await put(`orgs/${ORG}/members/${owner.uid}`, { uid: owner.uid, email: "ana@example.com", name: "Ana", role: "owner", joinedAt: NOW });
  await put(`orgs/${ORG}/houses/h1`, { id: "h1", orgId: ORG, address: "12 Elm St", city: "Riverside", state: "CA", ownerId: "p-lou", bedrooms: 4, status: "open", source: "referral", rooms: [{ id: "r1", name: "Room 1", beds: [{ id: "b1", label: "Bed A", status: "open", price: 750 }] }], createdAt: PAST, _o: 0 });
  await put(`orgs/${ORG}/people/p-dana`, { id: "p-dana", orgId: ORG, name: "Dana Reyes", email: "dana@example.test", textOk: false, roles: ["applicant"], createdAt: PAST, _o: 0 });
  await put(`orgs/${ORG}/people/p-owen`, { id: "p-owen", orgId: ORG, name: "Owen Park", email: "owen@example.test", textOk: false, roles: ["owner_lead"], createdAt: PAST, _o: 1 });
  await put(`orgs/${ORG}/placements/pl1`, { id: "pl1", orgId: ORG, personId: "p-dana", source: "website", houseId: "h1", bedId: "b1", step: 3, completed: [], checks: {}, fields: { moveIn: "2030-05-06" }, screen: {}, decision: "approved", status: "active", createdAt: PAST, savedAt: NOW, _o: 0 });
  expect((await call("connectResend", owner.token, { orgId: ORG, apiKey: KEY })).result?.webhook).toBe("on");
  expect((await call("saveMailbox", owner.token, { orgId: ORG, action: "add", kind: "identity", address: "hello@sunrisehomes.test", name: "Sunrise Homes" })).result?.ok).toBe(true);
});

describe("automations on the server", () => {
  it("emails an approved applicant and sends their document to sign by themselves, once", async () => {
    await put(`orgs/${ORG}/workflows/wf-approved`, flow("wf-approved", { kind: "applicant_approved" }, [
      { id: "s1", type: "send_email", config: { subject: "Good news, {first_name}", body: "Hi {first_name}, your application for {house_address} is accepted. Next: your agreement." } },
      { id: "s2", type: "send_document", config: { doc: "membership", subject: "{doc_title} to sign", body: "Hi {first_name}, please sign here: {signing_link}" } },
    ]));
    expect((await call("runAutomationsNow", stranger.token, { orgId: ORG })).error?.status).toBe("PERMISSION_DENIED");
    expect((await call("runAutomationsNow", owner.token, { orgId: ORG })).result).toMatchObject({ ran: true });

    const done = await until(sends, (x) => x.length === 2 && x.every((t) => t.status === "sent"));
    expect(done.map((t) => `${t.status}${t.status === "sent" ? "" : `: ${t.note}`}`)).toEqual(["sent", "sent"]);
    const sent = (await fake(KEY))?.sent ?? [];
    expect(sent.map((x) => x.to[0])).toEqual(["dana@example.test", "dana@example.test"]);
    expect(sent.find((x) => /Good news/.test(x.subject))?.subject).toBe("Good news, Dana");
    const docMail = sent.find((x) => /to sign/.test(x.subject))!;
    expect(docMail.text).toMatch(/http:\/\/localhost:3100\/sign\/[A-Za-z0-9]{32}/);

    // The document is on record, sent and linked to the application, with its private link.
    const docId = done.find((t) => t.docId)!.docId!;
    const d = (await read("orgs", ORG, "docs", docId)) as { status: string; placementId?: string; personId?: string; esign?: { signers: { token: string; personId?: string }[] } };
    expect(d).toMatchObject({ status: "sent", placementId: "pl1", personId: "p-dana" });
    const token = d.esign!.signers.find((x) => x.personId === "p-dana")!.token;
    expect(docMail.text).toContain(token);
    expect(await read("signing", token)).toMatchObject({ orgId: ORG, docId, signerName: "Dana Reyes" });

    // Running again sends nothing twice.
    await call("runAutomationsNow", owner.token, { orgId: ORG });
    await new Promise((r) => setTimeout(r, 2000));
    expect((await fake(KEY))?.sent).toHaveLength(2);
  });

  it("leaves a message to a new owner as a draft for a person", async () => {
    await put(`orgs/${ORG}/leads/l1`, { id: "l1", orgId: ORG, houseId: "h2", personId: "p-owen", status: "new", attempts: 0, createdAt: NOW, _o: 0 });
    await put(`orgs/${ORG}/workflows/wf-lead`, flow("wf-lead", { kind: "lead_added" }, [
      { id: "s1", type: "send_email", config: { subject: "About your house", body: "Hi {first_name}, we lease whole houses." } },
    ]));
    await call("runAutomationsNow", owner.token, { orgId: ORG });
    const list = await until(sends, (x) => x.length === 1);
    expect(list[0]).toMatchObject({ status: "waiting", channel: "email" });
    expect(list[0].auto).toBeUndefined();
    expect(list[0].note).toMatch(/new to you/);
    expect((await fake(KEY))?.sent ?? []).toEqual([]);

    // Owners' drafts go out from their lead (with the mailing address and the 20-a-day limit), not this way.
    expect((await call("sendToSendNow", owner.token, { orgId: ORG, id: list[0].id })).error?.message).toMatch(/from their lead/);
  });

  it("answers a routine email by itself, and hands a sensitive one to a person", async () => {
    await put(`orgs/${ORG}/inboundEmails/e-1`, { id: "e-1", orgId: ORG, from: "dana@example.test", subject: "Move in", text: "Hi! What's my move-in date again?", at: NOW });
    const first = await until(sends, (x) => x.some((t) => t.id === "ai-e-1" && t.status === "sent"));
    const ans = first.find((t) => t.id === "ai-e-1")!;
    expect(ans).toMatchObject({ status: "sent", auto: true, channel: "email", subject: "Re: Move in" });
    expect(ans.body).toMatch(/Monday, May 6/);
    expect((await fake(KEY))?.sent.map((x) => x.subject)).toEqual(["Re: Move in"]);

    await put(`orgs/${ORG}/inboundEmails/e-2`, { id: "e-2", orgId: ORG, from: "dana@example.test", subject: "Deposit", text: "When do I get my deposit back?", at: NOW });
    const second = await until(sends, (x) => x.some((t) => t.id === "ai-e-2"));
    expect(second.find((t) => t.id === "ai-e-2")).toMatchObject({ status: "waiting", note: expect.stringMatching(/money they question/) });
    expect((await fake(KEY))?.sent).toHaveLength(1);

    // A person reads the draft, writes the answer, and presses Send: it goes in the same conversation, once.
    expect((await call("sendToSendNow", stranger.token, { orgId: ORG, id: "ai-e-2" })).error?.status).toBe("PERMISSION_DENIED");
    const words = "Hi Dana, your deposit comes back within 14 days of your move-out walk-through. Ana";
    expect((await call("sendToSendNow", owner.token, { orgId: ORG, id: "ai-e-2", body: words })).result).toEqual({ status: "sent" });
    expect((await call("sendToSendNow", owner.token, { orgId: ORG, id: "ai-e-2" })).error?.message).toMatch(/already sending, or it was sent/);
    expect((await sends()).find((t) => t.id === "ai-e-2")).toMatchObject({ status: "sent", body: words, note: "Sent by Ana." });
    const mail = (await fake(KEY))?.sent ?? [];
    expect(mail.map((x) => x.subject)).toEqual(["Re: Move in", "Re: Deposit"]);
    expect(mail[1].text).toContain(words);

    // Someone CoBunk doesn't know gets nothing from the AI.
    await put(`orgs/${ORG}/inboundEmails/e-3`, { id: "e-3", orgId: ORG, from: "someone@else.test", subject: "Hi", text: "Is the room open?", at: NOW });
    await new Promise((r) => setTimeout(r, 3000));
    expect((await sends()).some((t) => t.id === "ai-e-3")).toBe(false);
  });

  it("an emergency goes to a person right away, with a task due today", async () => {
    await put(`orgs/${ORG}/inboundEmails/e-4`, { id: "e-4", orgId: ORG, from: "dana@example.test", subject: "Help", text: "I smell gas in the kitchen", at: NOW });
    const list = await until(() => all("orgs", ORG, "tasks") as Promise<{ id: string; title: string; owner: string }[]>, (x) => x.length > 0);
    expect(list[0]).toMatchObject({ owner: "House manager", title: expect.stringMatching(/^Urgent: Dana Reyes wrote/) });
    expect((await sends()).find((t) => t.id === "ai-e-4")).toMatchObject({ status: "waiting" });
  });
});
