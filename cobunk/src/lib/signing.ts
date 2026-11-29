// E-signing. The team sends a document's exact text for signature; the signer opens a private link
// (members also see it in their member app), agrees to sign electronically and types their name.
//
//   signing/{token}   the request: the text, its SHA-256 fingerprint and who it's for. The long random
//                     token is the key: anyone with the link can read that one request, nobody can
//                     list them but the team. firestore.rules lets the signer add, once, the time they
//                     opened it and their signature, each stamped with the server's clock, and lets the
//                     team countersign once after them. Nothing else about it can change.
//
// The team's app copies what happened onto the document (applySignatures), like referrals: the first
// open team app to see a signature marks the document signed.

import type { AppState, Doc } from "./types";
import type { DocBrand, DocField, SignerDevices, SignerRole } from "./esign-types";
import { mergeSigners, statusFromSigners } from "./esign";
import { DOC_TEMPLATES } from "./run-data";
import { setDocStatus } from "./ops-run";
import { dayString } from "./ops";

const today = (now: string) => dayString(new Date(now));

export const fmtMoney = (n: number) => `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

export const MAX_BODY = 60000;

/** signing/{token}. Times are ISO strings here; Firestore stores the signer's as server timestamps. */
export type SignRequest = {
  token: string;
  orgId: string;
  docId: string;
  title: string;
  orgName: string;
  signerName: string;
  body: string;
  hash: string;
  both: boolean;
  createdAt: string;
  openedAt?: string;
  signedName?: string;
  signedAt?: string;
  agreed?: boolean;
  teamName?: string;
  teamSignedAt?: string;
  // Documents with fields (esign.ts). The fields and page count are fingerprinted with the text.
  fields?: DocField[];
  pages?: number;
  /** Which fields are this signer's, and where they are in the signing order. */
  role?: SignerRole;
  step?: number;
  of?: number;
  /** Signing in order: the request that must be signed first. */
  after?: string;
  consent?: boolean;
  sigTypes?: ("typed" | "drawn")[];
  /** An uploaded PDF: where the signers' copy is, and the SHA-256 of its bytes. */
  pdfPath?: string;
  pdfHash?: string;
  /** The company's letterhead and the signers in order, copied when sent (for the page layout). */
  brand?: DocBrand;
  roles?: SignerRole[];
  pdfLetterhead?: boolean;
  /** A written document without the letterhead on page 1. */
  noLetterhead?: boolean;
  expiresAt?: string;
  /** What the signer filled in, how they signed and their drawn signature (a PNG data URL). */
  values?: Record<string, string>;
  method?: "typed" | "drawn";
  signature?: string;
  declinedAt?: string;
  declineReason?: string;
  /** Written by the server only (noteSigningDevice): the browser and IP address of each step. */
  devices?: SignerDevices;
};

/** A long random key for the link: 32 letters and digits. */
export function newToken(): string {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (b) => abc[b % abc.length]).join("");
}

/** The document's fingerprint: if a single character changes, it no longer matches. */
export async function fingerprint(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

export const signsBoth = (template: string) => DOC_TEMPLATES.find((t) => t.key === template)?.signs === "both";

/** Why this text can't be sent yet, or null. */
export function bodyProblem(body: string): string | null {
  if (body.trim().length < 20) return "Add the document's text first.";
  if (body.length > MAX_BODY) return `Keep the document under ${MAX_BODY.toLocaleString("en-US")} characters.`;
  return null;
}

/** Why a typed signature isn't ready, or null. */
export function signatureProblem(name: string, agreed: boolean): string | null {
  const n = name.trim();
  if (n.length < 2 || n.length > 100 || !/[A-Za-z]/.test(n)) return "Type your full name to sign.";
  if (!agreed) return "Tick the box to agree to sign electronically.";
  return null;
}

export type SendInput = { docId: string; template: string; title?: string; personId: string; houseId?: string; body: string; hash: string; token: string };

/** Adds the document, sent today, with its text and link key. */
export function sendForSigning(s: AppState, i: SendInput, now: string): AppState {
  const t = DOC_TEMPLATES.find((x) => x.key === i.template);
  const doc: Doc = {
    id: i.docId, orgId: s.org.id, template: i.template, title: i.title ?? t?.title ?? "Document",
    personId: i.personId, status: "sent", sentOn: today(now), body: i.body, hash: i.hash, token: i.token, createdAt: now,
  };
  if (i.houseId) doc.houseId = i.houseId;
  return { ...s, docs: [doc, ...s.docs] };
}

/** The request saved at signing/{token} for a document just sent. */
export function signRequestFor(s: AppState, d: Doc, now: string): SignRequest {
  const p = s.people.find((x) => x.id === d.personId);
  return {
    token: d.token!, orgId: s.org.id, docId: d.id, title: d.title, orgName: s.org.name, signerName: p?.name ?? "",
    body: d.body ?? "", hash: d.hash ?? "", both: signsBoth(d.template), createdAt: now,
  };
}

/** Marks the newest log entry with an id from the document, so two team apps write the same one. */
export function markLatest(prev: AppState, next: AppState, id: string): AppState {
  if (next.activities.length <= prev.activities.length) return next;
  return { ...next, activities: [{ ...next.activities[0], id }, ...next.activities.slice(1)] };
}

/** Copies opens and signatures from signing requests onto their documents. Unchanged state if nothing's new. */
export function applySignatures(s: AppState, reqs: SignRequest[], now: string): AppState {
  let state = s;
  for (const r of reqs) {
    const d = state.docs.find((x) => x.id === r.docId && x.token === r.token);
    if (!d) continue;
    if (r.signedAt && r.signedName && !d.signedAt) {
      const both = signsBoth(d.template);
      const status = both && r.teamSignedAt ? "signed_both" : "signed";
      const before = state;
      state = setDocStatus(state, d.id, status, now);
      state = markLatest(before, state, `a-sign-${d.id}`);
      state = { ...state, docs: state.docs.map((x) => (x.id === d.id ? { ...x, signedName: r.signedName, signedAt: r.signedAt, signedOn: r.signedAt!.slice(0, 10) } : x)) };
    } else if (r.openedAt && d.status === "sent") {
      state = setDocStatus(state, d.id, "opened", now);
    }
    const cur = state.docs.find((x) => x.id === d.id)!;
    if (r.teamSignedAt && r.teamName && !cur.teamSignedAt && cur.signedAt) {
      state = { ...state, docs: state.docs.map((x) => (x.id === d.id ? { ...x, status: "signed_both", teamName: r.teamName, teamSignedAt: r.teamSignedAt } : x)) };
    }
  }
  return applyEsignRequests(state, reqs, now);
}

/** Documents sent with fields: copies each signer's open, signature or decline onto the document. */
function applyEsignRequests(s: AppState, reqs: SignRequest[], now: string): AppState {
  let state = s;
  for (const d of s.docs) {
    if (!d.esign || d.esign.voidedAt) continue;
    const merged = mergeSigners(d, reqs);
    if (merged === d) continue;
    const status = statusFromSigners(merged.esign!);
    state = { ...state, docs: state.docs.map((x) => (x.id === d.id ? merged : x)) };
    if (status !== d.status) {
      const before = state;
      state = setDocStatus(state, d.id, status, now);
      if (status === "signed") state = markLatest(before, state, `a-sign-${d.id}`);
    }
  }
  return state;
}

/** Whether the team still needs to countersign this document. */
export const needsCountersign = (d: Doc) => !!d.token && signsBoth(d.template) && !!d.signedAt && !d.teamSignedAt;

/** The message that goes with a signing link. */
export function signingMessage(s: AppState, d: Pick<Doc, "title">, name: string | undefined, link: string, opts: { memberApp?: boolean; reminder?: boolean } = {}) {
  const first = name ? (name.split(" ")[0].endsWith(".") ? name : name.split(" ")[0]) : "there";
  const what = d.title.toLowerCase();
  const start = opts.reminder ? `Hi ${first}, a reminder from ${s.org.name}: the ${what} is still waiting for your signature.` : `Hi ${first}, this is ${s.org.name}. The ${what} is ready for you to read and sign online.`;
  return `${start}\n\nOpen it here: ${link}\n\n${opts.memberApp ? "It's also in your member app. " : ""}It takes about a minute: read it, tick the box and type your name. Call or text us with any questions.`;
}

/** The private signing link for a document. */
export const signingLink = (origin: string, token: string) => `${origin}/sign/${token}`;

/** A member's documents waiting for them, for their member app page. */
export function toSignFor(s: AppState, personId: string) {
  const open = (d: Doc) => d.status === "sent" || d.status === "opened";
  const plain = s.docs
    .filter((d) => d.personId === personId && d.token && open(d))
    .map((d) => ({ token: d.token!, title: d.title, sentOn: d.sentOn ?? d.createdAt.slice(0, 10) }));
  const withFields = s.docs
    .filter((d) => d.esign && open(d))
    .flatMap((d) => d.esign!.signers.filter((x) => x.personId === personId && (x.status === "sent" || x.status === "opened")).map((x) => ({ token: x.token, title: d.title, sentOn: d.sentOn ?? d.createdAt.slice(0, 10) })));
  return [...plain, ...withFields];
}
