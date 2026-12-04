// An owner connects the company's own Resend account and sets up email (mail-model.ts has the
// whole picture). Exported from index.ts.
//   connectResend     paste a Full access API key: checked with GET /domains, then sealed. With the
//                     company's domain, it also does the one-step setup (autoSetup below).
//   disconnectResend  forget the key and the webhook secret
//   resendSetup       the one-step setup ("auto"), check the DNS again ("check"), refresh, turn on
//                     receiving for a domain, add a receiving subdomain, or set up the webhook
//   saveMailbox       sending addresses and receiving routes, and a test email to verify a route
// CoBunk never changes DNS and never creates API keys in the company's account. It only reads the
// domain's public MX and NS records, to keep the company's own email working and to say where its
// DNS is managed.

import { randomBytes } from "node:crypto";
import { Resolver } from "node:dns/promises";
import { getFirestore } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/https";
import * as logger from "firebase-functions/logger";
import { okDomain, parseAddress } from "./inbound";
import {
  MAIL_LIMITS, REPLY_SUB, cleanDomain, dnsHostOf, keyEnd, okLocalPart, okResendApp, okResendKey, receivingChoice, receivingName, registrableDomain, resendMx, setupDomains, verified,
  type MailboxDoc, type MailDomain, type MailSetup, type MailStatusDoc,
} from "./mail-model";
import {
  TWILIO_CRED_KEY, accountRef, clientFor, compact, emulated, ensureInboxWebhook, loadAccount, mustBeWritable, okId, ownerOnly, refreshStatus, resendFail, sealApiKey, statusRef,
  type ResendAccountDoc,
} from "./mail-server";
import { ResendError, type ResendClient } from "./resend-api";

type Rec = Record<string, unknown>;
const opts = { secrets: [TWILIO_CRED_KEY], maxInstances: 5, timeoutSeconds: 60 };

async function account(orgId: string) {
  const a = await loadAccount(orgId);
  if (!a) throw new HttpsError("failed-precondition", "Connect your Resend account first.");
  return a;
}

// ---------- the one-step setup ----------

/**
 * The domain's public MX and NS records. The emulator makes no lookups: a domain with "workspace"
 * in it has email of its own, and one with "cloudflare" in it is managed at Cloudflare.
 */
async function lookups(domain: string): Promise<{ mx: string[]; ns: string[] }> {
  if (emulated()) return { mx: domain.includes("workspace") ? ["aspmx.l.google.com"] : [], ns: domain.includes("cloudflare") ? ["ana.ns.cloudflare.com"] : [] };
  const r = new Resolver({ timeout: 3000, tries: 2 });
  const none = (e: unknown): string[] => {
    if (!/ENOTFOUND|ENODATA|NXDOMAIN/.test(String((e as { code?: string }).code ?? e))) logger.warn("DNS lookup failed", { domain, error: String(e) });
    return [];
  };
  const [mx, ns] = await Promise.all([
    r.resolveMx(domain).then((l) => l.map((x) => x.exchange), none),
    r.resolveNs(registrableDomain(domain)).catch(none),
  ]);
  return { mx, ns };
}

const isLimit = (e: unknown) => e instanceof ResendError && e.status === 403 && /limit|plan|upgrade|maximum/i.test(e.message);
const cleanName = (x: unknown) => (typeof x === "string" ? x.replace(/[\r\n"<>]/g, "").trim().slice(0, MAIL_LIMITS.name) : "");

type AutoInput = { domain?: unknown; local?: unknown; name?: unknown };

/**
 * Everything after the key, in one go: the domain in the company's Resend account (added if it
 * isn't there), receiving where it can't break the company's own email, the sending address as
 * the default, and the receiving route. Then Settings shows only the DNS records left to add.
 */
async function autoSetup(orgId: string, uid: string, client: ResendClient, account: ResendAccountDoc, input: AutoInput): Promise<{ status: MailStatusDoc; problem?: string }> {
  const domain = cleanDomain(input.domain);
  if (!domain) throw new HttpsError("invalid-argument", "Type your company's domain, like yourcompany.com.");
  const local = okLocalPart(input.local) ? String(input.local).trim().toLowerCase() : "team";
  const db = getFirestore();
  const name = cleanName(input.name) || cleanName((await db.doc(`orgs/${orgId}`).get()).get("name")) || domain;

  const [domains, dns] = await Promise.all([client.domains(), lookups(domain)]);
  let main: MailDomain | undefined = domains.find((d) => d.name === domain);
  if (main && main.sending !== "enabled") throw new HttpsError("failed-precondition", `${domain} is in your Resend account for receiving only. Turn on sending for it in Resend → Domains, then try again.`);
  const choice = receivingChoice({ alreadyReceives: main?.receiving === "enabled", otherMx: dns.mx.some((h) => !resendMx(h)) });
  const fresh: string[] = [];
  if (!main) {
    main = await client.createDomain(domain, choice === "same");
    fresh.push(main.id);
  } else if (choice === "same" && main.receiving !== "enabled") {
    await client.enableReceiving(main.id);
    fresh.push(main.id);
  }

  let receiving: MailSetup["receiving"] = choice;
  let receivingDomain: string | undefined;
  let problem: string | undefined;
  if (choice === "subdomain") {
    // A receiving subdomain already in the account (set up by hand earlier) is used as it is.
    const have = domains.find((d) => d.name.endsWith(`.${domain}`) && d.receiving === "enabled") ?? domains.find((d) => d.name === `${REPLY_SUB}.${domain}`);
    try {
      if (have) {
        if (have.receiving !== "enabled") {
          await client.enableReceiving(have.id);
          fresh.push(have.id);
        }
        receivingDomain = have.name;
      } else {
        const made = await client.createReceivingDomain(`${REPLY_SUB}.${domain}`, main.region);
        fresh.push(made.id);
        receivingDomain = made.name;
      }
    } catch (e) {
      if (!isLimit(e)) throw e;
      receiving = "none";
      problem = `Your Resend plan has no room for a second domain, so replies go to ${local}@${domain}'s usual inbox instead of CoBunk. To get them in Inbox → Email, upgrade in Resend, then press Set up again.`;
    }
  }
  // Ask Resend to look now, one domain at a time. Parallel checks can overwrite the
  // account state in the emulator and leave one of the new domains not started.
  for (const id of fresh) await client.verifyDomain(id).catch(() => undefined);

  // The sending address becomes the default; the receiving route is added once.
  const col = db.collection(`orgs/${orgId}/mailboxes`);
  const boxes = (await col.get()).docs.map((d) => d.data() as MailboxDoc);
  const now = new Date().toISOString();
  const address = `${local}@${domain}`;
  const mine = boxes.find((b) => b.kind === "identity" && b.address === address);
  const room = MAIL_LIMITS.mailboxes - boxes.length;
  if (!mine && room < 1) throw new HttpsError("resource-exhausted", `Up to ${MAIL_LIMITS.mailboxes} mailboxes. Remove one under Advanced, then try again.`);
  const batch = db.batch();
  const identityId = mine?.id ?? `mb-${randomBytes(5).toString("hex")}`;
  if (mine) batch.set(col.doc(identityId), { name, isDefault: true }, { merge: true });
  else batch.set(col.doc(identityId), { id: identityId, kind: "identity", address, name, domain, isDefault: true, createdAt: now, createdBy: uid } satisfies MailboxDoc);
  for (const b of boxes) if (b.kind === "identity" && b.id !== identityId && b.isDefault) batch.set(col.doc(b.id), { isDefault: false }, { merge: true });
  if (receivingDomain && !boxes.some((b) => b.kind === "receiving" && b.domain === receivingDomain) && room >= (mine ? 1 : 2)) {
    const id = `mb-${randomBytes(5).toString("hex")}`;
    batch.set(col.doc(id), { id, kind: "receiving", address: `replies@${receivingDomain}`, domain: receivingDomain, verifyToken: verifyToken(), createdAt: now, createdBy: uid } satisfies MailboxDoc);
  }
  await batch.commit();

  const host = dnsHostOf(dns.ns);
  const setup: MailSetup = compact({ domain, address, name, receiving, receivingDomain, dnsHost: host ?? undefined, at: now });
  const status = await refreshStatus(orgId, client, account, { setup, problem });
  return { status, ...(problem ? { problem } : {}) };
}

/** The result the app shows after a setup step. */
const summary = (s: MailStatusDoc) => {
  const ds = setupDomains(s);
  return { ready: ds.length > 0 && ds.every((d) => verified(d.status)), domains: s.domains.length, webhook: s.webhook?.state ?? "missing" };
};

/** An owner pastes a Full access key. It's checked, sealed and never shown or logged again. */
export const connectResend = onCall(opts, async (req) => {
  const { orgId, apiKey, domain, local, name } = (req.data ?? {}) as Rec;
  const me = await ownerOnly(orgId, req.auth?.uid, "connect the company's Resend account");
  if (domain !== undefined && domain !== "" && !cleanDomain(domain)) throw new HttpsError("invalid-argument", "Type your company's domain, like yourcompany.com.");
  const id = orgId as string;
  const key = typeof apiKey === "string" ? apiKey.trim() : "";
  if (!okResendKey(key)) throw new HttpsError("invalid-argument", "That doesn't look like a Resend API key. It starts with re_; copy it from Resend → API Keys.");
  const client = clientFor(key);
  try {
    // A sending-only key can't list domains, so this also checks it's Full access.
    await client.domains();
  } catch (e) {
    throw resendFail(e, id, "checking the key");
  }
  const doc: ResendAccountDoc = { orgId: id, key: sealApiKey(id, key), keyEnd: keyEnd(key), connectedBy: me.name || me.email || "an owner", connectedAt: new Date().toISOString() };
  // A new key starts without the old webhook secret: the webhook is checked again below.
  await accountRef(id).set(doc);
  let problem: string | undefined;
  try {
    await ensureInboxWebhook(id, client, doc);
  } catch (e) {
    problem = `Connected, but the webhook isn't set up yet: ${resendFail(e, id, "the webhook").message}`;
  }
  const fresh = (await accountRef(id).get()).data() as ResendAccountDoc;
  if (domain) {
    // The key is kept even if the setup stops part way: pressing Set up again finishes it.
    try {
      const out = await autoSetup(id, me.uid, client, fresh, { domain, local, name });
      return { connected: true, ...summary(out.status), problem: problem ?? out.problem ?? null };
    } catch (e) {
      const err = resendFail(e, id, "the setup");
      await refreshStatus(id, client, fresh, { problem: err.message }).catch(() => undefined);
      return { connected: true, ready: false, problem: err.message };
    }
  }
  try {
    const status = await refreshStatus(id, client, fresh, problem ? { problem } : {});
    return { connected: true, domains: status.domains.length, webhook: status.webhook?.state ?? "missing", problem: problem ?? null };
  } catch (e) {
    throw resendFail(e, id, "listing domains");
  }
});

/** Forgets the key and the webhook's secret. The webhook stays in Resend until someone removes it there. */
export const disconnectResend = onCall(opts, async (req) => {
  const { orgId } = (req.data ?? {}) as Rec;
  await ownerOnly(orgId, req.auth?.uid, "disconnect the company's Resend account");
  const id = orgId as string;
  await accountRef(id).delete();
  const status: MailStatusDoc = { connected: false, domains: [], checkedAt: new Date().toISOString() };
  await statusRef(id).set(status);
  return { connected: false };
});

/**
 * One setup step:
 *   auto              the one-step setup for a domain (autoSetup), for a company already connected
 *   check             ask Resend to check the setup's DNS records now, then refresh
 *   refresh           domains, their DNS records and the webhook, again
 *   receive           turn on receiving for a domain (PATCH capabilities.receiving)
 *   receivingDomain   add a subdomain that only receives (sending off), e.g. "mail" under the domain
 *   webhook           "Set it up for me": CoBunk's webhook in the company's Resend account
 */
export const resendSetup = onCall(opts, async (req) => {
  const { orgId, action, domainId, sub, domain, local, name } = (req.data ?? {}) as Rec;
  const me = await ownerOnly(orgId, req.auth?.uid, "set up the company's email");
  const id = orgId as string;
  const a = await account(id);
  const client = clientFor(a.key);
  const status = ((await statusRef(id).get()).data() as MailStatusDoc | undefined) ?? { connected: true, domains: [] };
  try {
    if (action === "auto") {
      const out = await autoSetup(id, me.uid, client, a.doc, { domain, local, name });
      return { ok: true, ...summary(out.status), problem: out.problem ?? null };
    }
    if (action === "check") {
      await Promise.all(setupDomains(status).filter((d) => !verified(d.status)).map((d) => client.verifyDomain(d.id).catch(() => undefined)));
      // A webhook that didn't go in when the key was connected goes in now.
      if (status.webhook?.state !== "on") await ensureInboxWebhook(id, client, a.doc);
      const s = await refreshStatus(id, client, (await accountRef(id).get()).data() as ResendAccountDoc);
      return { ok: true, ...summary(s) };
    }
    if (action === "receive") {
      const d = status.domains.find((x) => x.id === domainId);
      if (!d) throw new HttpsError("not-found", "Refresh, then pick the domain again.");
      await client.enableReceiving(d.id);
    } else if (action === "receivingDomain") {
      const parent = status.domains.find((x) => x.id === domainId);
      if (!parent) throw new HttpsError("not-found", "Pick the domain the receiving subdomain goes under.");
      const name = receivingName(typeof sub === "string" ? sub : "", parent.name);
      if (!name) throw new HttpsError("invalid-argument", `Type a subdomain such as “mail”, which makes mail.${parent.name}.`);
      await client.createReceivingDomain(name, parent.region);
    } else if (action === "webhook") {
      await ensureInboxWebhook(id, client, a.doc);
    } else if (action !== "refresh") {
      throw new HttpsError("invalid-argument", "Which step?");
    }
    const fresh = (await accountRef(id).get()).data() as ResendAccountDoc;
    const s = await refreshStatus(id, client, fresh);
    return { ok: true, domains: s.domains.length, webhook: s.webhook?.state ?? "missing" };
  } catch (e) {
    const err = resendFail(e, id, String(action));
    await statusRef(id).set({ problem: err.message, checkedAt: new Date().toISOString() }, { merge: true });
    throw err;
  }
});

const verifyToken = () => `CB-VERIFY-${randomBytes(6).toString("hex").toUpperCase()}`;

/**
 * Mailboxes, owners only:
 *   add      an identity (an address on a sending domain, with a name) or a receiving route (an
 *            address on a receiving domain or the account's <id>.resend.app address)
 *   remove   one mailbox
 *   default  the identity replies go out from unless someone picks another
 *   test     emails a receiving route its verify code from the default identity; when it arrives,
 *            the route is verified. A person presses the button: nothing else sends it.
 */
export const saveMailbox = onCall(opts, async (req) => {
  const { orgId, action, id: boxId, kind, address, name } = (req.data ?? {}) as Rec;
  const me = await ownerOnly(orgId, req.auth?.uid, "change the company's mailboxes");
  const org = orgId as string;
  const db = getFirestore();
  const col = db.collection(`orgs/${org}/mailboxes`);
  const boxes = (await col.get()).docs.map((d) => d.data() as MailboxDoc);
  const status = ((await statusRef(org).get()).data() as MailStatusDoc | undefined) ?? { connected: false, domains: [] };
  const now = new Date().toISOString();

  if (action === "add") {
    if (!status.connected) throw new HttpsError("failed-precondition", "Connect your Resend account first.");
    if (boxes.length >= MAIL_LIMITS.mailboxes) throw new HttpsError("resource-exhausted", `Up to ${MAIL_LIMITS.mailboxes} mailboxes.`);
    const addr = parseAddress(address).email;
    const domain = addr.slice(addr.lastIndexOf("@") + 1);
    if (!addr || !okDomain(domain)) throw new HttpsError("invalid-argument", "Type a whole email address, like replies@yourdomain.com.");
    if (boxes.some((b) => b.address === addr && b.kind === kind)) throw new HttpsError("already-exists", "That address is already here.");
    let box: MailboxDoc;
    if (kind === "identity") {
      const d = status.domains.find((x) => x.name === domain && x.sending === "enabled");
      if (!d) throw new HttpsError("failed-precondition", `${domain} isn't a sending domain in your Resend account. Add it in Resend → Domains, then refresh here.`);
      const display = typeof name === "string" ? name.replace(/[\r\n"<>]/g, "").trim().slice(0, MAIL_LIMITS.name) : "";
      if (!display) throw new HttpsError("invalid-argument", "Type the name people see, like your company's name.");
      box = { id: `mb-${randomBytes(5).toString("hex")}`, kind, address: addr, name: display, domain, createdAt: now, createdBy: me.uid, ...(boxes.some((b) => b.kind === "identity") ? {} : { isDefault: true }) };
    } else if (kind === "receiving") {
      const d = status.domains.find((x) => x.name === domain && x.receiving === "enabled");
      if (!d && !okResendApp(domain)) throw new HttpsError("failed-precondition", `${domain} doesn't receive email through Resend. Turn on receiving for it, or use your resend.app address.`);
      box = { id: `mb-${randomBytes(5).toString("hex")}`, kind, address: addr, domain, verifyToken: verifyToken(), createdAt: now, createdBy: me.uid };
    } else throw new HttpsError("invalid-argument", "A sending address or a receiving address?");
    await col.doc(box.id).set(box);
    return { ok: true, id: box.id, ...(box.kind === "identity" && !verified(status.domains.find((x) => x.name === box.domain)?.status) ? { warning: `${box.domain} isn't verified in Resend yet, so sending from it will fail until it is.` } : {}) };
  }

  if (!okId(boxId)) throw new HttpsError("invalid-argument", "Which mailbox?");
  const box = boxes.find((b) => b.id === boxId);
  if (!box) throw new HttpsError("not-found", "That mailbox is gone. Refresh.");

  if (action === "remove") {
    await col.doc(box.id).delete();
    const left = boxes.filter((b) => b.kind === "identity" && b.id !== box.id);
    if (box.isDefault && left[0]) await col.doc(left[0].id).set({ isDefault: true }, { merge: true });
    return { ok: true };
  }
  if (action === "default") {
    if (box.kind !== "identity") throw new HttpsError("invalid-argument", "Only a sending address can be the default.");
    const batch = db.batch();
    for (const b of boxes.filter((x) => x.kind === "identity")) batch.set(col.doc(b.id), { isDefault: b.id === box.id }, { merge: true });
    await batch.commit();
    return { ok: true };
  }
  if (action === "test") {
    if (box.kind !== "receiving" || !box.verifyToken) throw new HttpsError("invalid-argument", "Only a receiving address is tested.");
    const from = boxes.find((b) => b.kind === "identity" && b.isDefault) ?? boxes.find((b) => b.kind === "identity");
    if (!from) throw new HttpsError("failed-precondition", `Add a sending address first, or send any email to ${box.address} with ${box.verifyToken} in the subject.`);
    await mustBeWritable(org);
    const a = await account(org);
    try {
      await clientFor(a.key).send({
        from: `"${from.name ?? ""}" <${from.address}>`, to: [box.address], subject: `CoBunk receiving test ${box.verifyToken}`,
        text: `This checks that ${box.address} receives email in CoBunk. Nothing to do: when it arrives, the address shows as verified in Settings.\n\n${box.verifyToken}`,
      }, `cobunk-verify/${org}/${box.id}/${box.verifyToken}`);
    } catch (e) {
      throw resendFail(e, org, "the receiving test");
    }
    logger.info("Receiving test sent", { orgId: org, mailbox: box.id });
    return compact({ ok: true, sentTo: box.address });
  }
  throw new HttpsError("invalid-argument", "Which change?");
});
