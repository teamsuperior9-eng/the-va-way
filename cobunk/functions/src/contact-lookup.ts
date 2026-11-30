// Contact lookup: who to talk to at a partner, from the company's own Apollo, Hunter or Clay account.
// How it works, what's sent and what it costs: contact-lookup-model.ts. Exported from index.ts.
//
//   connectLookup     an owner pastes a Hunter or Apollo key (checked with the service) or a Clay table's webhook
//   disconnectLookup  an owner disconnects one; its key is deleted
//   lookupContacts    a team member asks Hunter or Apollo who works at a place
//   revealContact     a team member asks Apollo for one person's email (1 Apollo credit)
//   sendToClay        a team member adds a place as a row in the company's Clay table
//
// Firestore (firestore.rules):
//   contactLookupAccounts/{orgId}  the keys, sealed with TWILIO_CRED_KEY. No rule allows it.
//   orgs/{orgId}/lookup/status     which services are connected, the key's last 4. The team reads it.
//   orgs/{orgId}/lookup/counts     lookups today. The team reads it.
// Only these functions write them.

import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/https";
import * as logger from "firebase-functions/logger";
import { TWILIO_CRED_KEY, compact, emulated, member, mustBeWritable, ownerOnly, sealKey } from "./mail-server";
import { seal, unseal, type Sealed } from "./twilio";
import { nextDayCount } from "./sms";
import {
  HUNTER, LOOKUP_DAY_LIMIT, LOOKUP_PROVIDERS, PROVIDER_INFO, APOLLO, apolloMatchUrl, apolloOrgUrl, apolloPeopleUrl, clayRow, domainOf, hunterSearchUrl, keyEnd, keyProblem,
  lookupError, rank, readApolloMatch, readApolloOrg, readApolloPeople, readHunter, readHunterAccount, readLookup, type LookupContact, type LookupProvider, type LookupResult,
} from "./contact-lookup-model";

type Rec = Record<string, unknown>;
type Secret = { key: string; token?: string };
type AccountDoc = Partial<Record<LookupProvider, { sealed: Sealed; connectedBy: string; connectedAt: string; test?: true }>>;

const bind = (orgId: string, p: LookupProvider) => `lookup-${p}:${orgId}`;
const accountRef = (orgId: string) => getFirestore().doc(`contactLookupAccounts/${orgId}`);
const statusRef = (orgId: string) => getFirestore().doc(`orgs/${orgId}/lookup/status`);
const countsRef = (orgId: string) => getFirestore().doc(`orgs/${orgId}/lookup/counts`);
const isProvider = (x: unknown): x is LookupProvider => typeof x === "string" && (LOOKUP_PROVIDERS as string[]).includes(x);
const today = () => new Date().toISOString().slice(0, 10);

/** One call to the service, with the key in a header (never the address), and its errors in plain words. */
async function ask(provider: LookupProvider, url: string, key: string, init: { method?: "GET" | "POST"; body?: string; token?: string } = {}): Promise<unknown> {
  const headers: Record<string, string> = { Accept: "application/json", "User-Agent": "CoBunk/1.0 (contact lookup)" };
  if (provider === "hunter") headers["X-API-KEY"] = key;
  if (provider === "apollo") { headers["x-api-key"] = key; headers["Cache-Control"] = "no-cache"; }
  if (init.body !== undefined || provider === "apollo") headers["Content-Type"] = "application/json";
  if (provider === "clay" && init.token) headers["x-clay-webhook-auth"] = init.token;
  let r: Response;
  try {
    r = await fetch(url, { method: init.method ?? "GET", headers, body: init.body, signal: AbortSignal.timeout(25_000) });
  } catch {
    throw new HttpsError("unavailable", `${PROVIDER_INFO[provider].name} didn't answer. Try again in a minute.`);
  }
  const text = await r.text();
  let body: unknown = {};
  try { body = text ? JSON.parse(text) : {}; } catch { body = {}; }
  if (!r.ok) {
    logger.warn("Contact lookup refused", { provider, status: r.status, path: new URL(url).pathname });
    throw new HttpsError(r.status === 401 ? "permission-denied" : r.status >= 500 ? "unavailable" : "failed-precondition", lookupError(provider, r.status, body));
  }
  return body;
}

async function loadSecret(orgId: string, provider: LookupProvider): Promise<Secret & { test: boolean }> {
  const acc = ((await accountRef(orgId).get()).data() ?? {}) as AccountDoc;
  const a = acc[provider];
  if (!a) throw new HttpsError("failed-precondition", `${PROVIDER_INFO[provider].name} isn't connected. An owner can connect it in Settings › Integrations.`);
  return { ...unseal<Secret>(sealKey(), a.sealed, bind(orgId, provider)), test: !!a.test || emulated() };
}

/** Counts one lookup against today's cap, or says the cap is reached. */
async function takeLookup(orgId: string) {
  const db = getFirestore();
  await db.runTransaction(async (tx) => {
    const d = (await tx.get(countsRef(orgId))).data() as { day?: string; count?: number } | undefined;
    const n = nextDayCount(d, today(), LOOKUP_DAY_LIMIT);
    if (n === null) throw new HttpsError("resource-exhausted", `That's ${LOOKUP_DAY_LIMIT} lookups today, the most in a day. They start again tomorrow.`);
    tx.set(countsRef(orgId), { day: today(), count: n });
  });
}

const testContact = (title?: string): LookupContact => ({ id: "test-1", name: "Test Contact", title: title ?? "Case manager", email: "test.contact@emulator.test", emailStatus: "valid", provider: "hunter", confidence: 90 });

// ---------- connecting ----------

export const connectLookup = onCall({ secrets: [TWILIO_CRED_KEY], maxInstances: 5, timeoutSeconds: 40 }, async (req) => {
  const { orgId, provider, key, token } = (req.data ?? {}) as Rec;
  if (!isProvider(provider)) throw new HttpsError("invalid-argument", "Which service?");
  const name = PROVIDER_INFO[provider].name;
  const me = await ownerOnly(orgId, req.auth?.uid, `connect the company's ${name} account`);
  const id = orgId as string;
  await mustBeWritable(id);
  const k = String(key ?? "").trim();
  const t = typeof token === "string" && token.trim() ? token.trim().slice(0, 200) : undefined;
  const problem = keyProblem(provider, k);
  if (problem) throw new HttpsError("invalid-argument", problem);

  // Ask the service whether the key works. Clay's webhook isn't tried: a try would add a row to the table.
  let extra: { plan?: string; left?: number } = {};
  if (!emulated()) {
    if (provider === "hunter") extra = readHunterAccount(await ask("hunter", `${HUNTER}/account`, k));
    if (provider === "apollo") {
      const h = (await ask("apollo", `${APOLLO}/auth/health`, k)) as Rec;
      if (h.is_logged_in === false) throw new HttpsError("invalid-argument", "Apollo didn't accept that key. Make a new one in Apollo › Settings › Integrations › API.");
    }
  }
  const now = new Date().toISOString();
  const test = emulated() ? (true as const) : undefined;
  await accountRef(id).set({ [provider]: compact({ sealed: seal(sealKey(), compact({ key: k, token: t }), bind(id, provider)), connectedBy: me.uid, connectedAt: now, test }) }, { merge: true });
  await statusRef(id).set({ [provider]: compact({ connected: true, keyEnd: keyEnd(provider, k), connectedBy: String(me.name ?? ""), connectedAt: now, plan: extra.plan, left: extra.left, test }) }, { merge: true });
  return { connected: true };
});

export const disconnectLookup = onCall({ maxInstances: 5, timeoutSeconds: 30 }, async (req) => {
  const { orgId, provider } = (req.data ?? {}) as Rec;
  if (!isProvider(provider)) throw new HttpsError("invalid-argument", "Which service?");
  await ownerOnly(orgId, req.auth?.uid, `disconnect the company's ${PROVIDER_INFO[provider].name} account`);
  const id = orgId as string;
  await Promise.all([
    accountRef(id).set({ [provider]: FieldValue.delete() }, { merge: true }),
    statusRef(id).set({ [provider]: FieldValue.delete() }, { merge: true }),
  ]);
  return { ok: true };
});

// ---------- looking up ----------

export const lookupContacts = onCall({ secrets: [TWILIO_CRED_KEY], maxInstances: 10, timeoutSeconds: 60 }, async (req): Promise<LookupResult> => {
  const { orgId, provider } = (req.data ?? {}) as Rec;
  if (provider !== "hunter" && provider !== "apollo") throw new HttpsError("invalid-argument", "Look up with Hunter or Apollo.");
  const me = await member(orgId, req.auth?.uid);
  const id = me.orgId;
  await mustBeWritable(id);
  const q = readLookup(req.data);
  if ("problem" in q) throw new HttpsError("invalid-argument", q.problem);
  const { place, titles } = q;
  const sec = await loadSecret(id, provider);
  await takeLookup(id);
  if (sec.test) return { contacts: [testContact(titles[0])], domain: domainOf(place.website) };

  if (provider === "hunter") {
    const r = readHunter(await ask("hunter", hunterSearchUrl(place), sec.key));
    const contacts = rank(r.contacts, titles);
    return { contacts, domain: r.domain, note: contacts.length ? undefined : `Hunter has no one listed at ${r.domain ?? place.name}.` };
  }

  // Apollo: by the website's domain, or find the place by its name first (1 credit).
  let domain = domainOf(place.website);
  let orgIdAt: string | undefined;
  let note: string | undefined;
  if (!domain) {
    const o = readApolloOrg(await ask("apollo", apolloOrgUrl(place), sec.key, { method: "POST" }));
    if (!o.id && !o.domain) return { contacts: [], note: `Apollo didn't find ${place.name}. Add its website on the card and try again.` };
    domain = o.domain;
    orgIdAt = domain ? undefined : o.id;
    if (o.name && o.name.toLowerCase() !== place.name.toLowerCase()) note = `Apollo matched this place to “${o.name}”. Check it's the same place.`;
  }
  let people = readApolloPeople(await ask("apollo", apolloPeopleUrl({ domain, orgId: orgIdAt }, titles), sec.key, { method: "POST" }));
  // No one with those titles: anyone there who runs things can point you to the right person.
  if (!people.length && titles.length) people = readApolloPeople(await ask("apollo", apolloPeopleUrl({ domain, orgId: orgIdAt }, ["director", "manager", "coordinator"]), sec.key, { method: "POST" }));
  const contacts = rank(people, titles);
  return { contacts, domain, note: note ?? (contacts.length ? undefined : `Apollo has no one listed at ${domain ?? place.name}.`) };
});

export const revealContact = onCall({ secrets: [TWILIO_CRED_KEY], maxInstances: 10, timeoutSeconds: 40 }, async (req): Promise<{ contact: LookupContact | null }> => {
  const { orgId, personId } = (req.data ?? {}) as Rec;
  if (typeof personId !== "string" || !/^[A-Za-z0-9_-]{4,60}$/.test(personId)) throw new HttpsError("invalid-argument", "Which person?");
  const me = await member(orgId, req.auth?.uid);
  await mustBeWritable(me.orgId);
  const sec = await loadSecret(me.orgId, "apollo");
  await takeLookup(me.orgId);
  if (sec.test) return { contact: { ...testContact(), id: personId, provider: "apollo", canReveal: false } };
  return { contact: readApolloMatch(await ask("apollo", apolloMatchUrl(personId), sec.key, { method: "POST" })) };
});

export const sendToClay = onCall({ secrets: [TWILIO_CRED_KEY], maxInstances: 10, timeoutSeconds: 40 }, async (req): Promise<{ sent: true }> => {
  const me = await member((req.data as Rec | undefined)?.orgId, req.auth?.uid);
  await mustBeWritable(me.orgId);
  const q = readLookup(req.data);
  if ("problem" in q) throw new HttpsError("invalid-argument", q.problem);
  const sec = await loadSecret(me.orgId, "clay");
  await takeLookup(me.orgId);
  if (!sec.test) await ask("clay", sec.key, "", { method: "POST", body: JSON.stringify(clayRow(q.place, q.titles, today())), token: sec.token });
  return { sent: true };
});
