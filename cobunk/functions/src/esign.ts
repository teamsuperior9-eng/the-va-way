// Signing, finished on the server, so nobody needs CoBunk open:
//
//   signingIntake       each time a signing link changes (opened, signed, declined): copies it onto
//                       the document; once everyone has signed, makes the signed PDF with its audit
//                       page, saves it with the company's files and emails each signer their copy.
//   noteSigningDevice   called by the signing page after each step: notes the browser and IP address
//                       it came from, for the audit trail. Only the server writes these.
//
// The team's app does the same things the same way (signing-store.ts, DocViewer.tsx), so whichever
// gets there first, the records come out the same. A job record (esignJobs/…) makes sure the PDF is
// made once and the copies are emailed once.

import { createHash } from "node:crypto";
import { getFirestore, Timestamp, type DocumentData } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { onDocumentWritten } from "firebase-functions/firestore";
import { HttpsError, onCall } from "firebase-functions/https";
import * as logger from "firebase-functions/logger";
import { applySignatures, newToken, type SignRequest } from "../../src/lib/signing";
import type { SignerStep } from "../../src/lib/esign-types";
import { pdfDue, signedName, signedPdf } from "../../src/lib/esign-copy";
import { signingPdfPath } from "../../src/lib/esign-pdf";
import { recordCopies, recordSignedPdf } from "../../src/lib/ops-docs";
import { copiesDue, copyLink, copyMessage, copyRecipients } from "../../src/lib/doc-flow";
import { storagePath } from "../../src/lib/attach";
import { uid } from "../../src/lib/ops";
import { loadState, saveState } from "./org-state";
import { TWILIO_CRED_KEY, mustBeWritable } from "./mail-server";
import { sendAutomatic } from "./mail-reply";
import { appOrigin } from "./automations";

type Rec = Record<string, unknown>;
const STEPS: SignerStep[] = ["opened", "signed", "declined"];
const AT: Record<SignerStep, "openedAt" | "signedAt" | "declinedAt"> = { opened: "openedAt", signed: "signedAt", declined: "declinedAt" };
const JOB_MS = 10 * 60_000;
const okToken = (x: unknown): x is string => typeof x === "string" && /^[A-Za-z0-9]{32,64}$/.test(x);
const okId = (x: unknown): x is string => typeof x === "string" && !!x && !x.includes("/") && x.length < 400;

const iso = (v: unknown) => (v instanceof Timestamp ? v.toDate().toISOString() : typeof v === "string" ? v : undefined);

/** A signing link as the app reads it: times as ISO strings. */
function fromDoc(d: DocumentData): SignRequest {
  const r = { ...d } as SignRequest;
  for (const k of ["openedAt", "signedAt", "teamSignedAt", "expiresAt", "declinedAt"] as const) {
    const v = iso(d[k]);
    if (v) r[k] = v;
    else delete r[k];
  }
  return r;
}

async function requests(orgId: string): Promise<SignRequest[]> {
  const q = await getFirestore().collection("signing").where("orgId", "==", orgId).get();
  return q.docs.map((d) => fromDoc(d.data()));
}

/** Takes a job for this server run. False if it's done, or another run has it. */
async function claim(key: string): Promise<boolean> {
  const db = getFirestore();
  const ref = db.doc(`esignJobs/${key}`);
  return db.runTransaction(async (tx) => {
    const cur = await tx.get(ref);
    if (cur.get("done")) return false;
    const at = cur.get("at") as Timestamp | undefined;
    if (at && Date.now() - at.toMillis() < JOB_MS) return false;
    tx.set(ref, { at: Timestamp.now() });
    return true;
  });
}
const done = (key: string) => getFirestore().doc(`esignJobs/${key}`).set({ done: true, at: Timestamp.now() });
const jobKey = (orgId: string, docId: string, what: string) => createHash("sha1").update(`${orgId}/${docId}/${what}`).digest("hex");

/** The signed PDF: made, saved with the team's files and where the signers' links open it, then noted on the document. */
async function makePdf(orgId: string, docId: string) {
  const key = jobKey(orgId, docId, "pdf");
  if (!(await claim(key))) return;
  const { state, orders } = await loadState(orgId);
  const d = state.docs.find((x) => x.id === docId);
  if (!d || !pdfDue(d)) return done(key);
  try {
    const bucket = getStorage().bucket();
    const { bytes, sha } = await signedPdf(state, d, async (path) => new Uint8Array((await bucket.file(path).download())[0]));
    const id = uid("file");
    const name = signedName(d);
    const path = storagePath(orgId, "team", id, name);
    const copyKey = newToken();
    const file = Buffer.from(bytes);
    await bucket.file(path).save(file, { contentType: "application/pdf", resumable: false });
    await bucket.file(signingPdfPath(orgId, copyKey)).save(file, { contentType: "application/pdf", resumable: false });
    const upload = { id, name, kind: "Signed", path, type: "application/pdf", size: file.length, access: "team" as const, houseId: d.houseId, personId: d.personId };
    await saveState(orgId, state, recordSignedPdf(state, docId, upload, sha, new Date().toISOString(), copyKey), orders);
    await done(key);
  } catch (e) {
    // The job stays taken for a while; an open team app makes it after a few minutes and shows why if it can't.
    logger.warn("Signed PDF", { orgId, docId, error: String(e) });
  }
}

/** Each signer with an email address gets the link to their signed copy. Once. */
async function sendCopies(orgId: string, docId: string) {
  const key = jobKey(orgId, docId, "copies");
  if (!(await claim(key))) return;
  const { state, orders } = await loadState(orgId);
  const d = state.docs.find((x) => x.id === docId);
  if (!d || !copiesDue(d)) return done(key);
  const to = copyRecipients(state, d);
  // Marked first, so an open team app doesn't email them too.
  await saveState(orgId, state, recordCopies(state, docId, to.map((x) => x.signer.name), new Date().toISOString()), orders);
  await done(key);
  for (const r of to) {
    const p = state.people.find((x) => x.id === r.personId);
    if (!p?.email) continue;
    const m = copyMessage(state, d, r.signer.name, copyLink(appOrigin(), r.signer.token, d.esign!.signedFile!.copyKey!));
    const requestId = `copy-${createHash("sha1").update(`${orgId}/${docId}/${r.signer.token}`).digest("hex")}`;
    await sendAutomatic(orgId, { key: requestId, to: p.email, subject: m.subject, text: m.text, by: "Signed copy" })
      .catch((e: unknown) => logger.warn("Signed copy email", { orgId, docId, error: String(e) }));
  }
}

/** Copies every link's news onto the company's documents, then finishes the ones everyone has signed. */
export async function settle(orgId: string) {
  const reqs = await requests(orgId);
  const { state, orders } = await loadState(orgId);
  const next = applySignatures(state, reqs, new Date().toISOString());
  await saveState(orgId, state, next, orders);
  for (const d of next.docs.filter(pdfDue)) await makePdf(orgId, d.id);
  const after = await loadState(orgId);
  for (const d of after.state.docs.filter(copiesDue)) await sendCopies(orgId, d.id);
}

/** Right after someone signs, their browser's note (noteSigningDevice) is a moment behind: wait for it briefly, so it's on the audit page. */
async function waitForDevice(token: string, step: SignerStep) {
  const ref = getFirestore().doc(`signing/${token}`);
  for (let i = 0; i < 8; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    if ((await ref.get()).get(`devices.${step}`)) return;
  }
}

export const signingIntake = onDocumentWritten(
  { document: "signing/{token}", secrets: [TWILIO_CRED_KEY], maxInstances: 5, timeoutSeconds: 180, memory: "1GiB" },
  async (event) => {
    const after = event.data?.after.data() as Rec | undefined;
    if (!after || !okId(after.orgId)) return;
    const orgId = after.orgId;
    try { await mustBeWritable(orgId); } catch { return; }
    const before = event.data?.before.data() as Rec | undefined;
    const signedNow = !!after.signedAt && !before?.signedAt;
    const signedAt = after.signedAt instanceof Timestamp ? after.signedAt.toMillis() : 0;
    if (signedNow && !(after.devices as Rec | undefined)?.signed && Date.now() - signedAt < 20_000) await waitForDevice(event.params.token, "signed");
    await settle(orgId);
  },
);

/** The address the request came from: Google's front end adds the caller's as the last entry. */
function callerIp(headers: Record<string, string | string[] | undefined>, fallback?: string): string {
  const fwd = String(headers["x-forwarded-for"] ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  return (fwd[fwd.length - 1] || fallback || "").slice(0, 64);
}

export const noteSigningDevice = onCall({ maxInstances: 10, timeoutSeconds: 10, memory: "256MiB" }, async (req) => {
  const d = (req.data ?? {}) as Rec;
  const step = d.step as SignerStep;
  if (!okToken(d.token) || !STEPS.includes(step)) throw new HttpsError("invalid-argument", "That isn't a signing link.");
  const raw = req.rawRequest;
  const device = { ip: callerIp(raw.headers, raw.ip || raw.socket?.remoteAddress), ua: String(raw.headers["user-agent"] ?? "").slice(0, 400) };
  const db = getFirestore();
  const ref = db.doc(`signing/${d.token}`);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpsError("not-found", "That link isn't there any more.");
    const at = snap.get(AT[step]) as Timestamp | undefined;
    // Only just after the step, and only once: nobody can rewrite where a signature came from later.
    if (!at || Date.now() - at.toMillis() > 10 * 60_000 || snap.get(`devices.${step}`)) return;
    tx.update(ref, { [`devices.${step}`]: device });
  });
  return { ok: true };
});
