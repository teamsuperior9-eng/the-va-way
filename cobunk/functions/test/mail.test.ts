// Email through the company's own Resend account, on the emulators. Run with `npm run test:functions`.
// The emulator never calls Resend: resend-emulator.ts stands in for the account, and the test
// webhooks carry the email's body themselves. Webhooks are signed like Svix signs them, with the
// stand-in's signing secret. Every email here is made up for the test.

import { createHash, createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, doc, getDoc, getDocs, setDoc, type Firestore } from "firebase/firestore";

let env: RulesTestEnvironment;
const ORG = "sunrise-mail123";
const ORG2 = "dawn-mail456";
const NOW = new Date().toISOString();
const FUNCTIONS = "http://127.0.0.1:5101/demo-cobunk/us-central1";
const AUTH = "http://127.0.0.1:9199/identitytoolkit.googleapis.com/v1";
const KEY = "re_emulator_good_0000000000";
const LIMIT_KEY = "re_emulator_limit_000000000";
const ROUTE = "in@abc123.resend.app";

const admin = async <T>(fn: (d: Firestore) => Promise<T>): Promise<T> => {
  let out: T | undefined;
  await env.withSecurityRulesDisabled(async (ctx) => { out = await fn(ctx.firestore() as unknown as Firestore); });
  return out as T;
};
const read = (...path: string[]) => admin(async (d) => (await getDoc(doc(d, path.join("/")))).data());
const all = (...path: string[]) => admin(async (d) => (await getDocs(collection(d, path.join("/")))).docs.map((x) => x.data()));
const fake = (key: string) => read("emulatorResend", createHash("sha256").update(key).digest("hex").slice(0, 24)) as Promise<{ sent: { to: string[]; subject: string; replyTo?: string; headers?: Record<string, string> }[]; webhooks: unknown[] } | undefined>;

async function signUp(email: string) {
  const r = await fetch(`${AUTH}/accounts:signUp?key=demo`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password: "emulator-pass-1", returnSecureToken: true }) });
  const j = (await r.json()) as { localId: string; idToken: string };
  return { uid: j.localId, token: j.idToken };
}
async function call(name: string, token: string | null, data: unknown) {
  const r = await fetch(`${FUNCTIONS}/${name}`, { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ data }) });
  return (await r.json()) as { result?: Record<string, unknown>; error?: { status: string; message: string } };
}

const endpoint = (org: string) => `${FUNCTIONS}/inboundEmail?org=${encodeURIComponent(org)}`;
const secretFor = (org: string) => `whsec_${createHash("sha256").update(`cobunk-emulator-webhook|${endpoint(org)}`).digest("base64")}`;
function sign(id: string, ts: string, body: string, secret: string) {
  return `v1,${createHmac("sha256", Buffer.from(secret.replace(/^whsec_/, ""), "base64")).update(`${id}.${ts}.${body}`).digest("base64")}`;
}
async function webhook(event: unknown, o: { org?: string; secret?: string; ts?: number; id?: string; headers?: boolean } = {}) {
  const org = o.org ?? ORG;
  const body = JSON.stringify(event);
  const ts = String(o.ts ?? Math.floor(Date.now() / 1000));
  const id = o.id ?? `msg_${Math.random().toString(36).slice(2)}`;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (o.headers !== false) Object.assign(headers, { "svix-id": id, "svix-timestamp": ts, "svix-signature": sign(id, ts, body, o.secret ?? secretFor(org)) });
  return fetch(endpoint(org), { method: "POST", headers, body });
}
let n = 0;
const received = (x: Record<string, unknown> = {}) => {
  n += 1;
  const emailId = `11111111-aaaa-bbbb-cccc-${String(n).padStart(12, "0")}`;
  return {
    emailId,
    mid: `m${n}@convo.zillow.com`,
    event: {
      type: "email.received", created_at: NOW,
      data: {
        email_id: emailId, created_at: NOW, from: "a1b2@convo.zillow.com", to: [ROUTE], cc: [], bcc: [], received_for: [ROUTE], message_id: `<m${n}@convo.zillow.com>`, subject: "Re: 77 Oak Ct",
        attachments: [{ id: "a1", filename: "photo.jpg", content_type: "image/jpeg", size: 4096 }], text: "Still available.\n\nOn Mon, Ana wrote:\n> Is it?",
        headers: { from: "Lou Landlord via Zillow <a1b2@convo.zillow.com>" }, authentication: { spf: "pass", dkim: "pass", dmarc: "pass" }, ...x,
      },
    },
  };
};

let owner: { uid: string; token: string };
let va: { uid: string; token: string };

beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: "demo-cobunk", firestore: { rules: readFileSync("firestore.rules", "utf8"), host: "127.0.0.1", port: 8180 } });
  const stamp = Date.now();
  [owner, va] = await Promise.all([`ana.m${stamp}@example.com`, `vic.m${stamp}@example.com`].map(signUp));
});
afterAll(async () => env?.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await admin(async (d) => {
    for (const org of [ORG, ORG2]) {
      await setDoc(doc(d, "orgs", org), { name: "Sunrise Homes", city: "Riverside", ownerName: "Ana", createdBy: owner.uid, createdAt: NOW });
      await setDoc(doc(d, "orgs", org, "members", owner.uid), { uid: owner.uid, email: "ana@example.com", name: "Ana", role: "owner", joinedAt: NOW });
      await setDoc(doc(d, "orgs", org, "members", va.uid), { uid: va.uid, email: "vic@example.com", name: "Vic", role: "va", joinedAt: NOW });
    }
  });
});

/** Connected, with a sending address and a verified resend.app route. */
async function ready() {
  expect((await call("connectResend", owner.token, { orgId: ORG, apiKey: KEY })).result?.webhook).toBe("on");
  expect((await call("saveMailbox", owner.token, { orgId: ORG, action: "add", kind: "identity", address: "ana@sunrisehomes.test", name: "Sunrise Homes" })).result?.ok).toBe(true);
  const r = await call("saveMailbox", owner.token, { orgId: ORG, action: "add", kind: "receiving", address: ROUTE });
  const route = (await read("orgs", ORG, "mailboxes", String(r.result?.id))) as { id: string; verifyToken: string };
  await webhook(received({ subject: `CoBunk receiving test ${route.verifyToken}`, text: route.verifyToken, from: "ana@sunrisehomes.test", headers: {} }).event);
  return route;
}

describe("connecting the company's Resend account", () => {
  it("takes a Full access key from an owner only, seals it, and sets up the webhook", async () => {
    expect((await call("connectResend", va.token, { orgId: ORG, apiKey: KEY })).error?.status).toBe("PERMISSION_DENIED");
    expect((await call("connectResend", null, { orgId: ORG, apiKey: KEY })).error?.status).toBe("UNAUTHENTICATED");
    expect((await call("connectResend", owner.token, { orgId: "", apiKey: KEY })).error?.status).toBe("INVALID_ARGUMENT");
    expect((await call("connectResend", owner.token, { orgId: ORG, apiKey: "sk_live_nope" })).error?.status).toBe("INVALID_ARGUMENT");
    expect((await call("connectResend", owner.token, { orgId: ORG, apiKey: "re_emulator_bad_00000000000" })).error?.message).toMatch(/didn't accept that key/);
    expect((await call("connectResend", owner.token, { orgId: ORG, apiKey: "re_emulator_sendonly_000000" })).error?.message).toMatch(/Full access/);
    expect(await read("resendAccounts", ORG)).toBeUndefined();

    const r = await call("connectResend", owner.token, { orgId: ORG, apiKey: KEY });
    expect(r.result).toMatchObject({ connected: true, domains: 1, webhook: "on", problem: null });
    const acc = (await read("resendAccounts", ORG)) as Record<string, unknown>;
    expect(acc).toMatchObject({ orgId: ORG, keyEnd: "0000", webhookId: "wh-emu-1", webhookEndpoint: endpoint(ORG) });
    expect(JSON.stringify(acc)).not.toContain(KEY);
    expect(JSON.stringify(acc)).not.toContain(secretFor(ORG));
    expect((acc.key as Record<string, unknown>).v).toBe(1);
    const status = (await read("orgs", ORG, "mail", "status")) as Record<string, unknown>;
    expect(status).toMatchObject({ connected: true, keyEnd: "0000", webhook: { state: "on", id: "wh-emu-1" } });
    expect(JSON.stringify(status)).not.toContain(KEY);
    expect((status.domains as { name: string; records: unknown[] }[])[0]).toMatchObject({ name: "sunrisehomes.test", sending: "enabled", receiving: "disabled" });

    // Connecting again keeps the one webhook.
    await call("connectResend", owner.token, { orgId: ORG, apiKey: KEY });
    expect((await fake(KEY))?.webhooks).toHaveLength(1);
    // Nothing was sent.
    expect((await fake(KEY))?.sent ?? []).toEqual([]);
  });

  it("turns on receiving, shows the MX record, and says the domain limit plainly", async () => {
    await call("connectResend", owner.token, { orgId: ORG2, apiKey: LIMIT_KEY });
    expect((await call("resendSetup", va.token, { orgId: ORG2, action: "receive", domainId: "d-emu-1" })).error?.status).toBe("PERMISSION_DENIED");
    expect((await call("resendSetup", owner.token, { orgId: ORG2, action: "receive", domainId: "d-emu-1" })).result?.ok).toBe(true);
    const d = ((await read("orgs", ORG2, "mail", "status")) as { domains: { receiving: string; records: { record: string; type: string }[] }[] }).domains[0];
    expect(d.receiving).toBe("enabled");
    expect(d.records.find((r) => r.record === "Receiving")).toMatchObject({ type: "MX" });
    const limit = await call("resendSetup", owner.token, { orgId: ORG2, action: "receivingDomain", domainId: "d-emu-1", sub: "mail" });
    expect(limit.error?.message).toBe("Your Resend plan is at its domain limit: upgrade in Resend or use your resend.app address.");
    expect(((await read("orgs", ORG2, "mail", "status")) as { problem: string }).problem).toMatch(/domain limit/);
  });

  it("forgets the key and the secret on disconnect", async () => {
    await call("connectResend", owner.token, { orgId: ORG, apiKey: KEY });
    expect((await call("disconnectResend", va.token, { orgId: ORG })).error?.status).toBe("PERMISSION_DENIED");
    expect((await call("disconnectResend", owner.token, { orgId: ORG })).result).toEqual({ connected: false });
    expect(await read("resendAccounts", ORG)).toBeUndefined();
    expect((await webhook(received().event)).status).toBe(404);
  });
});

type SetupStatus = { setup?: { domain: string; address: string; name: string; receiving: string; receivingDomain?: string; dnsHost?: { name: string } }; domains: { name: string; status: string; sending: string; receiving: string }[]; problem?: string; webhook?: { state: string } };
type Box = { kind: string; address: string; name?: string; isDefault?: boolean; verifyToken?: string };

// Its own Resend account, so the domain it adds isn't there for the tests after it.
const FRESH = "re_emulator_good_onestep00";
describe("the one-step setup", () => {
  it("adds a domain with no email of its own, receiving on it, and makes the sending address the default", async () => {
    expect((await call("connectResend", owner.token, { orgId: ORG, apiKey: FRESH, domain: "not a domain" })).error?.status).toBe("INVALID_ARGUMENT");
    const r = await call("connectResend", owner.token, { orgId: ORG, apiKey: FRESH, domain: "https://www.sunrise-new.test/", local: "Leasing", name: "Sunrise Homes" });
    expect(r.result).toMatchObject({ connected: true, ready: true, webhook: "on", problem: null });
    const st = (await read("orgs", ORG, "mail", "status")) as SetupStatus;
    expect(st.setup).toMatchObject({ domain: "sunrise-new.test", address: "leasing@sunrise-new.test", name: "Sunrise Homes", receiving: "same" });
    expect(st.domains.find((d) => d.name === "sunrise-new.test")).toMatchObject({ sending: "enabled", receiving: "enabled", status: "verified" });
    const boxes = (await all("orgs", ORG, "mailboxes")) as Box[];
    expect(boxes).toEqual([expect.objectContaining({ kind: "identity", address: "leasing@sunrise-new.test", name: "Sunrise Homes", isDefault: true })]);
    // A refresh keeps the setup; setting up again changes nothing twice.
    await call("resendSetup", owner.token, { orgId: ORG, action: "refresh" });
    expect(((await read("orgs", ORG, "mail", "status")) as SetupStatus).setup?.domain).toBe("sunrise-new.test");
    expect((await call("resendSetup", owner.token, { orgId: ORG, action: "auto", domain: "sunrise-new.test", local: "leasing" })).result?.ok).toBe(true);
    expect(((await all("orgs", ORG, "mailboxes")) as Box[]).filter((b) => b.kind === "identity")).toHaveLength(1);
    expect((await fake(FRESH))?.sent ?? []).toEqual([]);
  });

  it("keeps a domain's own email: replies come in at reply.<domain>, and the DNS records wait to be checked", async () => {
    const SLOW = "re_emulator_slowdns_0000000";
    expect((await call("resendSetup", va.token, { orgId: ORG, action: "auto", domain: "acme-workspace.test" })).error?.status).toBe("PERMISSION_DENIED");
    const r = await call("connectResend", owner.token, { orgId: ORG, apiKey: SLOW, domain: "acme-workspace-cloudflare.test" });
    expect(r.result).toMatchObject({ connected: true, ready: false, problem: null });
    const st = (await read("orgs", ORG, "mail", "status")) as SetupStatus;
    expect(st.setup).toMatchObject({ address: "team@acme-workspace-cloudflare.test", name: "Sunrise Homes", receiving: "subdomain", receivingDomain: "reply.acme-workspace-cloudflare.test", dnsHost: { name: "Cloudflare" } });
    expect(st.domains.find((d) => d.name === "acme-workspace-cloudflare.test")).toMatchObject({ receiving: "disabled", status: "pending" });
    expect(st.domains.find((d) => d.name === "reply.acme-workspace-cloudflare.test")).toMatchObject({ receiving: "enabled", sending: "disabled" });
    const boxes = (await all("orgs", ORG, "mailboxes")) as Box[];
    expect(boxes.map((b) => `${b.kind}:${b.address}`).sort()).toEqual(["identity:team@acme-workspace-cloudflare.test", "receiving:replies@reply.acme-workspace-cloudflare.test"]);
    expect(boxes.find((b) => b.kind === "receiving")?.verifyToken).toMatch(/^CB-VERIFY-/);
    expect((await call("resendSetup", owner.token, { orgId: ORG, action: "check" })).result).toMatchObject({ ok: true, ready: false });
  });

  it("says so plainly when the Resend plan has no room for the receiving subdomain", async () => {
    const r = await call("connectResend", owner.token, { orgId: ORG2, apiKey: LIMIT_KEY, domain: "dawn-workspace.test" });
    expect(r.result).toMatchObject({ connected: true, ready: true });
    expect(String(r.result?.problem)).toMatch(/no room for a second domain/);
    const st = (await read("orgs", ORG2, "mail", "status")) as SetupStatus;
    expect(st.setup).toMatchObject({ domain: "dawn-workspace.test", receiving: "none" });
    expect(st.setup?.receivingDomain).toBeUndefined();
    expect(((await all("orgs", ORG2, "mailboxes")) as Box[]).map((b) => b.kind)).toEqual(["identity"]);
  });
});

describe("mailboxes", () => {
  it("adds sending and receiving addresses, verifies a route by its test email", async () => {
    await call("connectResend", owner.token, { orgId: ORG, apiKey: KEY });
    expect((await call("saveMailbox", va.token, { orgId: ORG, action: "add", kind: "identity", address: "ana@sunrisehomes.test", name: "Sunrise" })).error?.status).toBe("PERMISSION_DENIED");
    expect((await call("saveMailbox", owner.token, { orgId: ORG, action: "add", kind: "identity", address: "ana@other.test", name: "Sunrise" })).error?.message).toMatch(/isn't a sending domain/);
    expect((await call("saveMailbox", owner.token, { orgId: ORG, action: "add", kind: "receiving", address: "in@sunrisehomes.test" })).error?.message).toMatch(/doesn't receive email/);
    await call("saveMailbox", owner.token, { orgId: ORG, action: "add", kind: "identity", address: "ana@sunrisehomes.test", name: "Sunrise Homes" });
    const r = await call("saveMailbox", owner.token, { orgId: ORG, action: "add", kind: "receiving", address: ROUTE });
    const route = (await read("orgs", ORG, "mailboxes", String(r.result?.id))) as { id: string; verifyToken: string; verifiedAt?: string };
    expect(route.verifyToken).toMatch(/^CB-VERIFY-[0-9A-F]{12}$/);
    expect(route.verifiedAt).toBeUndefined();

    // The test email goes out only when the owner presses the button.
    expect((await call("saveMailbox", owner.token, { orgId: ORG, action: "test", id: route.id })).result).toMatchObject({ ok: true, sentTo: ROUTE });
    expect((await fake(KEY))?.sent.map((s) => [s.to[0], s.subject])).toEqual([[ROUTE, `CoBunk receiving test ${route.verifyToken}`]]);
    // When it arrives, the route is verified, and it isn't kept as an email.
    await webhook(received({ subject: `CoBunk receiving test ${route.verifyToken}`, text: route.verifyToken, from: "ana@sunrisehomes.test", headers: {} }).event);
    expect(((await read("orgs", ORG, "mailboxes", route.id)) as { verifiedAt?: string }).verifiedAt).toBeTruthy();
    expect(await all("orgs", ORG, "emailMessages")).toEqual([]);
  });
});

describe("the inboundEmail webhook", () => {
  it("checks the company's own signature, every header, and the time", async () => {
    await ready();
    const e = received().event;
    expect((await webhook(e, { headers: false })).status).toBe(400);
    expect((await webhook(e, { secret: "whsec_d3Jvbmctc2VjcmV0LXdyb25nLXNlY3JldA==" })).status).toBe(401);
    expect((await webhook(e, { ts: Math.floor(Date.now() / 1000) - 3600 })).status).toBe(401);
    // Another company's secret doesn't open this company's webhook.
    expect((await webhook(e, { secret: secretFor(ORG2) })).status).toBe(401);
    expect((await webhook(e, { org: "nobody-here" })).status).toBe(404);
    expect((await fetch(`${FUNCTIONS}/inboundEmail?org=`, { method: "POST", body: "{}" })).status).toBe(400);
    expect(await all("orgs", ORG, "emailMessages")).toEqual([]);
  });

  it("saves an email once, threads replies, files spam and Zillow alerts, and sends nothing", async () => {
    await ready();
    const sentBefore = (await fake(KEY))?.sent.length ?? 0;
    const first = received();
    const r = await webhook(first.event, { id: "msg_same_1" });
    expect(r.status).toBe(200);
    // Resend retries the same event: a duplicate, still one email.
    expect(await (await webhook(first.event, { id: "msg_same_1" })).json()).toMatchObject({ duplicate: true });
    const msgs = (await all("orgs", ORG, "emailMessages")) as { id: string; threadId: string; text: string; attachments: unknown[]; messageId: string; intakeId: string }[];
    expect(msgs).toHaveLength(1);
    expect(msgs[0]).toMatchObject({ id: `in-${first.emailId}`, attachments: [{ name: "photo.jpg", size: 4096 }], messageId: first.mid });
    const threadId = msgs[0].threadId;
    expect(await read("orgs", ORG, "emailThreads", threadId)).toMatchObject({ folder: "inbox", unread: 1, count: 1, lastFromName: "Lou Landlord via Zillow" });
    expect(await read("resendEvents", `${ORG}_msg_same_1`)).toMatchObject({ status: "done", type: "email.received" });
    // The lead's thread gets it as a reply, through the team's app.
    expect(await read("orgs", ORG, "inboundEmails", `e-${first.emailId}`)).toMatchObject({ from: "a1b2@convo.zillow.com", text: "Still available.", relay: true, threadId });

    // A reply that refers to it joins the thread; so does one to the thread's tagged address.
    const ref = `<${first.mid}>`;
    await webhook(received({ headers: { from: "Lou <a1b2@convo.zillow.com>", "in-reply-to": ref, references: ref } }).event);
    await webhook(received({ to: [`in+t_${threadId}@abc123.resend.app`], received_for: [`in+t_${threadId}@abc123.resend.app`], message_id: undefined }).event);
    expect(((await all("orgs", ORG, "emailMessages")) as { threadId: string }[]).every((m) => m.threadId === threadId)).toBe(true);
    expect(await read("orgs", ORG, "emailThreads", threadId)).toMatchObject({ count: 3, unread: 3 });

    // DMARC failing: Spam, and nothing for the lead's thread.
    const spam = received({ from: "boss@bank.test", subject: "Urgent", headers: {}, authentication: { spf: "pass", dkim: "pass", dmarc: "fail" } });
    await webhook(spam.event);
    const spamMsg = (await read("orgs", ORG, "emailMessages", `in-${spam.emailId}`)) as { threadId: string; spam: boolean };
    expect(spamMsg.spam).toBe(true);
    expect(await read("orgs", ORG, "emailThreads", spamMsg.threadId)).toMatchObject({ folder: "spam" });
    expect(await read("orgs", ORG, "inboundEmails", `e-${spam.emailId}`)).toBeUndefined();

    // A Zillow saved-search alert goes to Other, with its listings for New finds.
    const link = (slug: string, z: number, t: string) => `<a href="https://www.zillow.com/homedetails/${slug}/${z}_zpid/">${t}</a>`;
    const alert = received({
      from: "instant-updates@mail.zillow.com", subject: "New listings for your saved search", text: null, headers: { from: "Zillow <instant-updates@mail.zillow.com>" }, attachments: [],
      html: `<p>New listings</p>${link("1-Ash-Ln-Fresno-CA-93701", 1001, "$1,700/mo 3 bds")}<br>${link("2-Birch-Rd-Fresno-CA-93702", 1002, "$1,800/mo 4 bds")}`,
    });
    await webhook(alert.event);
    const alertMsg = (await read("orgs", ORG, "emailMessages", `in-${alert.emailId}`)) as { threadId: string };
    expect(await read("orgs", ORG, "emailThreads", alertMsg.threadId)).toMatchObject({ folder: "other" });
    const q = (await read("orgs", ORG, "inboundEmails", `e-${alert.emailId}`)) as { alert: { address: string; rent: number }[] };
    expect(q.alert.map((l) => [l.address, l.rent])).toEqual([["1 Ash Ln", 1700], ["2 Birch Rd", 1800]]);

    // Gmail's forwarding code: Other, not a lead's reply.
    const gmail = received({ from: "forwarding-noreply@google.com", subject: "(#412345678) Gmail Forwarding Confirmation - Receive Mail from ana@gmail.com", text: "Confirmation code: 412345678", headers: {} });
    await webhook(gmail.event);
    expect(await read("orgs", ORG, "inboundEmails", `e-${gmail.emailId}`)).toBeUndefined();

    // No email went out because any of these arrived.
    expect((await fake(KEY))?.sent.length ?? 0).toBe(sentBefore);
  });
});

describe("sendEmailReply", () => {
  it("replies from the company's mailbox with the thread's headers, once per press", async () => {
    await ready();
    const first = received();
    await webhook(first.event);
    const { threadId } = (await read("orgs", ORG, "emailMessages", `in-${first.emailId}`)) as { threadId: string };
    expect((await call("sendEmailReply", va.token, { orgId: ORG, threadId, text: "", requestId: "req-00000001" })).error?.status).toBe("INVALID_ARGUMENT");
    const outsider = await signUp(`eve.m${Date.now()}@example.com`);
    expect((await call("sendEmailReply", outsider.token, { orgId: ORG, threadId, text: "Hi", requestId: "req-00000001" })).error?.status).toBe("PERMISSION_DENIED");

    const r = await call("sendEmailReply", va.token, { orgId: ORG, threadId, text: "Thanks Lou. Could we see it Saturday?", requestId: "req-00000001" });
    expect(r.result).toMatchObject({ id: "out-req-00000001", status: "sending" });
    // Pressing again (a retry) doesn't send twice.
    expect((await call("sendEmailReply", va.token, { orgId: ORG, threadId, text: "Thanks Lou. Could we see it Saturday?", requestId: "req-00000001" })).result?.id).toBe("out-req-00000001");
    const sent = ((await fake(KEY))?.sent ?? []).filter((s) => s.subject.startsWith("Re:"));
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      to: ["a1b2@convo.zillow.com"], subject: "Re: 77 Oak Ct", replyTo: `in+t_${threadId}@abc123.resend.app`,
      headers: { "In-Reply-To": `<${first.mid}>`, References: `<${first.mid}>` },
    });
    const out = (await read("orgs", ORG, "emailMessages", "out-req-00000001")) as { emailId: string; status: string; from: string; sentBy: string };
    expect(out).toMatchObject({ from: "ana@sunrisehomes.test", status: "sending", sentBy: "Vic" });

    // Resend's events move its status forward, never back.
    await webhook({ type: "email.delivered", data: { email_id: out.emailId, message_id: "<out1@resend.test>" } });
    await webhook({ type: "email.sent", data: { email_id: out.emailId } });
    expect(await read("orgs", ORG, "emailMessages", "out-req-00000001")).toMatchObject({ status: "delivered", messageId: "out1@resend.test" });
  });
});

describe("sendEmail: Compose, Reply all and Forward", () => {
  it("sends a new email as its own conversation in Sent, once per press", async () => {
    await ready();
    const data = { orgId: ORG, mode: "new", to: ["owner@oak.test"], cc: [], bcc: ["boss@sunrisehomes.test"], subject: "Company lease for 9 Elm", text: "Hi, is 9 Elm still open?", requestId: "req-new-0001" };
    expect((await call("sendEmail", va.token, { ...data, to: [], bcc: [] })).error?.message).toBe("Add who to send it to.");
    expect((await call("sendEmail", va.token, { ...data, to: ["nope"] })).error?.message).toBe("Not an email address: nope");
    expect((await call("sendEmail", va.token, { ...data, mode: "spam-everyone" })).error?.status).toBe("INVALID_ARGUMENT");
    const r = await call("sendEmail", va.token, data);
    expect(r.result).toMatchObject({ id: "out-req-new-0001", status: "sending" });
    expect((await call("sendEmail", va.token, data)).result?.id).toBe("out-req-new-0001");
    const sent = ((await fake(KEY))?.sent ?? []).filter((s) => s.subject === "Company lease for 9 Elm");
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: ["owner@oak.test"], bcc: ["boss@sunrisehomes.test"] });
    const threadId = String(r.result?.threadId);
    expect(await read("orgs", ORG, "emailThreads", threadId)).toMatchObject({ folder: "sent", subject: "Company lease for 9 Elm", people: ["owner@oak.test"], count: 1 });
  });

  it("replies to everyone, and forwards with the email underneath", async () => {
    await ready();
    const first = received({ to: [ROUTE, "pat@partner.test"], cc: ["kim@owner.test"], from: "lou@owner.test", message_id: "<lou1@owner.test>", subject: "Viewing", headers: {} });
    await webhook(first.event);
    const { threadId } = (await read("orgs", ORG, "emailMessages", `in-${first.emailId}`)) as { threadId: string };
    const all = await call("sendEmail", va.token, { orgId: ORG, mode: "replyAll", threadId, text: "Saturday at 10 works.", requestId: "req-all-0001" });
    expect(all.result?.threadId).toBe(threadId);
    const fwd = await call("sendEmail", va.token, { orgId: ORG, mode: "forward", threadId, to: ["va@sunrisehomes.test"], text: "", requestId: "req-fwd-0001" });
    expect(fwd.result?.threadId).toBe(threadId);
    const sent = (await fake(KEY))?.sent ?? [];
    const re = sent.find((s) => s.subject === "Re: Viewing") as { to: string[]; cc?: string[]; headers?: Record<string, string>; text?: string };
    expect(re).toMatchObject({ to: ["lou@owner.test"], cc: ["pat@partner.test", "kim@owner.test"], headers: { "In-Reply-To": "<lou1@owner.test>" } });
    expect(re.text).toContain("> Still available.");
    const fw = sent.find((s) => s.subject === "Fwd: Viewing") as { to: string[]; headers?: Record<string, string>; text?: string };
    expect(fw.to).toEqual(["va@sunrisehomes.test"]);
    expect(fw.headers ?? {}).not.toHaveProperty("In-Reply-To");
    // Like Gmail, Forward sends the newest email in the conversation (here the reply above), earlier ones quoted inside it.
    expect(fw.text).toContain("---------- Forwarded message ----------\nFrom: Sunrise Homes <ana@sunrisehomes.test>");
    expect(fw.text).toContain("> Still available.");
    expect(await read("orgs", ORG, "emailThreads", threadId)).toMatchObject({ count: 3, unread: 0 });
  });
});
