// Tests for storage.rules. Run with `npm run test:rules` (starts the Firestore and Storage emulators).
// Storage rules read the team and member lists from Firestore, so both emulators run together.

import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, setDoc, type Firestore } from "firebase/firestore";

let env: RulesTestEnvironment;
const ORG = "sunrise-abc234";
const OTHER = "other-co";
const NOW = "2026-11-27T18:00:00.000Z";

type Who = { uid: string; email: string };
const ANA: Who = { uid: "ana", email: "ana@example.com" }; // owner
const VIC: Who = { uid: "vic", email: "vic@example.com" }; // VA
const MAX: Who = { uid: "max", email: "max@example.com" }; // house manager
const ROY: Who = { uid: "roy", email: "roy@example.com" }; // member (resident) at Sunrise
const EVE: Who = { uid: "eve", email: "eve@example.com" }; // nobody here

type Ref = {
  put: (data: Uint8Array, meta?: { contentType?: string }) => Promise<unknown>;
  getMetadata: () => Promise<unknown>;
  delete: () => Promise<unknown>;
};
type Storage = { ref: (path: string) => Ref };

const store = (w: Who): Storage => env.authenticatedContext(w.uid, { email: w.email, email_verified: true }).storage() as unknown as Storage;
const nobody = (): Storage => env.unauthenticatedContext().storage() as unknown as Storage;
const bytes = (n = 1024) => new Uint8Array(n).fill(7);
const JPEG = { contentType: "image/jpeg" };
const PDF = { contentType: "application/pdf" };

const put = (s: Storage, path: string, meta = JPEG, n?: number) => s.ref(path).put(bytes(n), meta);
const open = (s: Storage, path: string) => s.ref(path).getMetadata();
const del = (s: Storage, path: string) => s.ref(path).delete();

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-cobunk",
    firestore: { rules: readFileSync("firestore.rules", "utf8"), host: "127.0.0.1", port: 8180 },
    storage: { rules: readFileSync("storage.rules", "utf8"), host: "127.0.0.1", port: 9299 },
  });
});
afterAll(async () => env?.cleanup());

const member = (w: Who, role: string) => ({ uid: w.uid, email: w.email, name: w.uid, role, joinedAt: NOW });

beforeEach(async () => {
  await env.clearFirestore();
  await env.clearStorage();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const d = ctx.firestore() as unknown as Firestore;
    await setDoc(doc(d, "orgs", ORG, "members", ANA.uid), member(ANA, "owner"));
    await setDoc(doc(d, "orgs", ORG, "members", VIC.uid), member(VIC, "va"));
    await setDoc(doc(d, "orgs", ORG, "members", MAX.uid), member(MAX, "manager"));
    await setDoc(doc(d, "orgs", ORG, "residents", ROY.uid), { uid: ROY.uid, email: ROY.email, name: "Roy", personId: "p-roy", joinedAt: NOW });
    await setDoc(doc(d, "orgs", OTHER, "members", EVE.uid), member(EVE, "owner"));
    const s = ctx.storage() as unknown as Storage;
    await put(s, `orgs/${ORG}/team/f1/sink.jpg`);
    await put(s, `orgs/${ORG}/office/f2/id.pdf`, PDF);
    await put(s, `orgs/${ORG}/owners/f3/ein.pdf`, PDF);
    await put(s, `orgs/${ORG}/fromMembers/${ROY.uid}/f4/leak.jpg`);
  });
});

describe("team files", () => {
  it("everyone on the team can add and open team files", async () => {
    await assertSucceeds(put(store(MAX), `orgs/${ORG}/team/n1/drip.jpg`));
    await assertSucceeds(open(store(MAX), `orgs/${ORG}/team/f1/sink.jpg`));
    await assertSucceeds(put(store(VIC), `orgs/${ORG}/team/n2/receipt.pdf`, PDF));
  });

  it("owners and VAs can open office files, a house manager can't", async () => {
    await assertSucceeds(open(store(ANA), `orgs/${ORG}/office/f2/id.pdf`));
    await assertSucceeds(open(store(VIC), `orgs/${ORG}/office/f2/id.pdf`));
    await assertFails(open(store(MAX), `orgs/${ORG}/office/f2/id.pdf`));
    await assertFails(put(store(MAX), `orgs/${ORG}/office/n3/id.jpg`));
    await assertFails(del(store(MAX), `orgs/${ORG}/office/f2/id.pdf`));
  });

  it("only owners can open owners-only files", async () => {
    await assertSucceeds(open(store(ANA), `orgs/${ORG}/owners/f3/ein.pdf`));
    await assertFails(open(store(VIC), `orgs/${ORG}/owners/f3/ein.pdf`));
    await assertFails(put(store(VIC), `orgs/${ORG}/owners/n4/agreement.pdf`, PDF));
  });

  it("people outside the company, members and signed-out visitors get nothing", async () => {
    await assertFails(open(store(EVE), `orgs/${ORG}/team/f1/sink.jpg`));
    await assertFails(put(store(EVE), `orgs/${ORG}/team/n5/x.jpg`));
    await assertFails(open(store(ROY), `orgs/${ORG}/team/f1/sink.jpg`));
    await assertFails(put(store(ROY), `orgs/${ORG}/team/n6/x.jpg`));
    await assertFails(open(nobody(), `orgs/${ORG}/team/f1/sink.jpg`));
  });

  it("takes photos and PDFs up to 15 MB, nothing else, and never rewrites a file", async () => {
    await assertFails(put(store(ANA), `orgs/${ORG}/team/n7/page.svg`, { contentType: "image/svg+xml" }));
    await assertFails(put(store(ANA), `orgs/${ORG}/team/n8/run.html`, { contentType: "text/html" }));
    await assertFails(put(store(ANA), `orgs/${ORG}/team/n9/big.jpg`, JPEG, 15 * 1024 * 1024 + 1));
    await assertFails(put(store(ANA), `orgs/${ORG}/team/f1/sink.jpg`));
    await assertFails(put(store(ANA), `orgs/${ORG}/other/n10/x.jpg`));
  });

  it("files can be deleted by anyone who can open them", async () => {
    await assertSucceeds(del(store(MAX), `orgs/${ORG}/team/f1/sink.jpg`));
    await assertSucceeds(del(store(ANA), `orgs/${ORG}/owners/f3/ein.pdf`));
  });
});

describe("members' repair photos", () => {
  it("a member adds photos to their own folder and can see them", async () => {
    await assertSucceeds(put(store(ROY), `orgs/${ORG}/fromMembers/${ROY.uid}/n1/sink.jpg`));
    await assertSucceeds(open(store(ROY), `orgs/${ORG}/fromMembers/${ROY.uid}/f4/leak.jpg`));
  });

  it("only photos up to 8 MB, only in their own folder, only where they live", async () => {
    await assertFails(put(store(ROY), `orgs/${ORG}/fromMembers/${ROY.uid}/n2/form.pdf`, PDF));
    await assertFails(put(store(ROY), `orgs/${ORG}/fromMembers/${ROY.uid}/n3/big.jpg`, JPEG, 8 * 1024 * 1024 + 1));
    await assertFails(put(store(ROY), `orgs/${ORG}/fromMembers/someone/n4/x.jpg`));
    await assertFails(put(store(ROY), `orgs/${OTHER}/fromMembers/${ROY.uid}/n5/x.jpg`));
    await assertFails(put(store(EVE), `orgs/${ORG}/fromMembers/${EVE.uid}/n6/x.jpg`));
    await assertFails(del(store(ROY), `orgs/${ORG}/fromMembers/${ROY.uid}/f4/leak.jpg`));
    await assertFails(put(store(ROY), `orgs/${ORG}/fromMembers/${ROY.uid}/f4/leak.jpg`));
  });

  it("the team sees them and can delete them; other people can't", async () => {
    await assertSucceeds(open(store(MAX), `orgs/${ORG}/fromMembers/${ROY.uid}/f4/leak.jpg`));
    await assertFails(open(store(EVE), `orgs/${ORG}/fromMembers/${ROY.uid}/f4/leak.jpg`));
    await assertSucceeds(del(store(MAX), `orgs/${ORG}/fromMembers/${ROY.uid}/f4/leak.jpg`));
  });
});

describe("PDFs sent for signing", () => {
  const KEY = "Kb3dEfGhJkLmNpQrStUvWxYz23456789";
  const at = `signingFiles/${ORG}/${KEY}/document.pdf`;

  it("lets the team add a PDF at a long random key, and nothing else there", async () => {
    await assertSucceeds(put(store(MAX), at, PDF));
    await assertFails(put(store(MAX), at, PDF));
    await assertFails(put(store(MAX), `signingFiles/${ORG}/short/document.pdf`, PDF));
    await assertFails(put(store(MAX), `signingFiles/${ORG}/${KEY}x/other.pdf`, PDF));
    await assertFails(put(store(MAX), `signingFiles/${ORG}/${KEY}y/document.pdf`, JPEG));
    await assertFails(put(store(EVE), `signingFiles/${ORG}/${KEY}z/document.pdf`, PDF));
    await assertFails(put(store(ROY), `signingFiles/${ORG}/${KEY}w/document.pdf`, PDF));
  });

  it("lets anyone with the link read it, and only the team take it back", async () => {
    // Its own key: the emulator keeps a file from the test before for a moment after clearing.
    const own = `signingFiles/${ORG}/Rb3dEfGhJkLmNpQrStUvWxYz23456789/document.pdf`;
    await assertSucceeds(put(store(VIC), own, PDF));
    await assertSucceeds(open(nobody(), own));
    await assertFails(del(nobody(), own));
    await assertFails(del(store(EVE), own));
    await assertSucceeds(del(store(VIC), own));
  });
});
