// Documents, from send to signed copy. Pure functions with tests (doc-flow.test.ts):
//
//   merge fields   documents use the same {field} style as messages. mergePlan says, before a send,
//                  what each one becomes from the person, house and company records, and which ones
//                  CoBunk can't fill (the sender sees them highlighted and can type a value)
//   rules check    the fair housing check messages use (workflows.ts draftFlags), plus a few checks
//                  only documents need. Anything it finds stops the send until the text is fixed
//   version        each send records the template's version and the SHA-256 fingerprint of the
//                  exact text signed; "Verify this copy" works the fingerprint out again
//   packets        several documents sent together: one email and one link per signer, signed in
//                  order. The link is the first document's, naming the rest (?packet=t2.t3)
//   the track      where a document stands, as a line of steps: Sent → Opened → Signed by them →
//                  Signed by you → Copies sent

import type { AppState, Doc } from "./types";
import type { Binding, DocField, DocSigner, DocSource, PacketInfo, SignerRole, TemplateVersion } from "./esign-types";
import { BINDINGS, ROLE_LABEL } from "./esign-types";
import { TOKEN_BINDING, bindingValue, mergeValues, rolesOf, signedText, sourcePages, stageOf, tokensIn, waitingOn, wordingFlags, type SendContext } from "./esign";
import { MERGE_FIELDS } from "./starter-library";
import { TOKENS, draftFlags } from "./workflows";
import { signsBoth } from "./signing";

// ---------- merge fields ----------

const bindingLabel = (b: Binding) => BINDINGS.find((x) => x.value === b)?.label;

/** A merge field's name in words: "{room_price}" → "The room's monthly price". */
export function mergeLabel(key: string): string {
  const b = TOKEN_BINDING[key];
  return MERGE_FIELDS[key] ?? TOKENS.find((t) => t.key === key)?.label ?? (b ? bindingLabel(b) : undefined) ?? key.replace(/_/g, " ");
}

export type MergeItem = {
  /** The merge field ({key}) in the text, or the field's id on the page. */
  key: string;
  where: "text" | "field";
  label: string;
  value: string;
  filled: boolean;
  /** Fields on the page: whether the signer can type it themselves (an editable field) or it's set for them. */
  signerFills?: boolean;
  role?: SignerRole;
};

/**
 * Before a send: every merge field in the text and every field with a starting value, what it
 * becomes from the records, and whether CoBunk could fill it. `extra` are values the sender typed
 * for text merge fields, `fieldValues` for fields on the page.
 */
export function mergePlan(
  s: AppState, src: Pick<DocSource, "body" | "pdf" | "roles" | "fields">, ctx: SendContext, today: string,
  extra: Record<string, string> = {}, fieldValues: Record<string, string> = {},
): { items: MergeItem[]; missing: MergeItem[] } {
  const items: MergeItem[] = [];
  if (!src.pdf) {
    const values = mergeValues(s, src, ctx, today, extra);
    for (const k of tokensIn(src.body)) items.push({ key: k, where: "text", label: mergeLabel(k), value: values[k] ?? "", filled: !!values[k] });
  }
  for (const f of src.fields) {
    if (f.binding === "none") continue;
    const typed = (fieldValues[f.id] ?? "").trim();
    const v = typed || bindingValue(s, f.binding, f.role, ctx, today);
    items.push({ key: f.id, where: "field", label: `${f.label} (${bindingLabel(f.binding) ?? f.binding})`, value: v, filled: !!v, signerFills: f.prefill !== "locked", role: f.role });
  }
  return { items, missing: items.filter((x) => !x.filled) };
}

/** The fields as sent: prefilled from the records (esign.ts prefill), with what the sender typed for any CoBunk couldn't fill. */
export function withTypedValues(fields: DocField[], typed: Record<string, string>): DocField[] {
  return fields.map((f) => {
    const v = (typed[f.id] ?? "").trim();
    return v && !f.value ? { ...f, value: v.slice(0, 2000) } : f;
  });
}

// ---------- rules check ----------

export type RuleFlag = { text: string; why: string; fix: string };

const DOC_RULES: [RegExp, string, string][] = [
  [/\b(do you have|have you (ever )?had|list (any|all)|describe (any|your)|tell us about (any|your))\b[^.?\n]{0,60}\b(disabilit\w*|illness(es)?|medical conditions?|mental health|diagnos\w*|medications?|HIV|AIDS)\b/i,
    "Don't ask about disability or health.", "Take the question out. Screen everyone by the same written rules."],
  [/\bproof of (disability|diagnosis|illness)\b/i, "Don't ask for health or disability records.", "Take it out."],
];

/**
 * Fair housing problems in a document's text: the check every message gets (draftFlags), the
 * extra checks documents always had (wordingFlags: blanket criminal bans, "adults only"), questions
 * about health, and a pet rule with no word about assistance animals. Each one stops the send.
 */
export function rulesCheck(text: string): RuleFlag[] {
  const out = wordingFlags(text, (t) => draftFlags(t));
  for (const [re, why, fix] of DOC_RULES) {
    const m = text.match(re);
    if (m && !out.some((o) => o.text.toLowerCase() === m[0].toLowerCase())) out.push({ text: m[0], why, fix });
  }
  const pets = text.match(/\bno (pets|animals|dogs|cats)( allowed)?\b/i);
  if (pets && !/\b(assistance|service|support) animals?\b/i.test(text)) {
    out.push({ text: pets[0], why: "Assistance animals are always allowed, even where pets aren't.", fix: "Add: “Assistance animals are always allowed.”" });
  }
  return out;
}

/** Everything in a send the rules check reads: the text as sent, the fields' labels and choices, and their starting values. */
export function checkedText(body: string, fields: DocField[]): string {
  return [body, ...fields.flatMap((f) => [f.label, ...(f.options ?? []), f.value ?? ""])].filter(Boolean).join("\n");
}

/** The rules check for one send. Uploaded PDFs: what the word check found when it came in, until someone marks it reviewed. */
export function sendFlags(src: Pick<DocSource, "pdf" | "wordingFlags" | "reviewedAt">, body: string, fields: DocField[]): RuleFlag[] {
  if (src.pdf) return src.reviewedAt ? rulesCheck(checkedText("", fields)) : [...(src.wordingFlags ?? []), ...rulesCheck(checkedText("", fields))];
  return rulesCheck(checkedText(body, fields));
}

// ---------- version and fingerprint ----------

/** The exact template the version is worked out from: its name, text, fields and PDF. */
export const templateText = (src: Pick<DocSource, "title" | "body" | "fields" | "pdf" | "extraPages" | "roles">) =>
  `${src.title.trim()}\n${signedText(src.body, src.fields, sourcePages(src))}${src.pdf ? `\npdf ${src.pdf.sha}` : ""}`;

/** The version a send of this template is: the same as an earlier send with the same template text, or the next number. */
export function templateVersion(docs: Doc[], sourceId: string, sha: string, updatedAt: string): TemplateVersion {
  const before = docs.map((d) => d.esign).filter((e) => e?.sourceId === sourceId && e.version).map((e) => e!.version!);
  const same = before.find((v) => v.sha === sha);
  if (same) return { ...same };
  return { n: before.reduce((m, v) => Math.max(m, v.n), 0) + 1, sha, updatedAt };
}

/** The exact text a sent document's fingerprint was made from. */
export const verifyText = (d: Pick<Doc, "body" | "esign">) => (d.esign ? signedText(d.body ?? "", d.esign.fields, d.esign.pages) : d.body ?? "");

/** Whether a fingerprint is a real SHA-256 (Sample documents sent by an automation have none). */
export const isFingerprint = (h?: string) => !!h && /^[0-9a-f]{64}$/.test(h);

export type Verified = { ok: boolean; expected: string; actual: string };

/** Works the fingerprint out again from the text and fields kept on the document, and compares. */
export async function verifyCopy(d: Pick<Doc, "body" | "esign" | "hash">, hash: (text: string) => Promise<string>): Promise<Verified> {
  const actual = await hash(verifyText(d));
  return { ok: !!d.hash && actual === d.hash, expected: d.hash ?? "", actual };
}

// ---------- packets ----------

const TOKEN_RE = /^[A-Za-z0-9]{32,64}$/;

/** One signer's packet link: their first document's link, naming the rest in order. */
export function packetLink(origin: string, tokens: string[]): string {
  const [first, ...rest] = tokens;
  return `${origin}/sign/${first}${rest.length ? `?packet=${rest.join(".")}` : ""}`;
}

/** The tokens a packet link names, in order, starting with the one in the path. At most 10. */
export function packetTokens(first: string, param: string | null | undefined): string[] {
  const out = [first];
  for (const t of (param ?? "").split(".")) if (TOKEN_RE.test(t) && !out.includes(t)) out.push(t);
  return out.slice(0, 10);
}

/** A packet's documents, in signing order. */
export function packetDocs(s: Pick<AppState, "docs">, packetId: string): Doc[] {
  return s.docs.filter((d) => d.esign?.packet?.id === packetId).sort((a, b) => a.esign!.packet!.n - b.esign!.packet!.n);
}

export type PacketSigner = { key: string; role: SignerRole; name: string; personId?: string; email?: string; tokens: string[]; titles: string[] };

/** Each person signing a packet, with their link for each of its documents, in the packet's order. */
export function packetSigners(docs: Doc[]): PacketSigner[] {
  const out: PacketSigner[] = [];
  for (const d of docs) {
    for (const sg of d.esign?.signers ?? []) {
      const key = sg.personId ?? `${sg.role}:${sg.name.toLowerCase()}`;
      let p = out.find((x) => x.key === key);
      if (!p) {
        p = { key, role: sg.role, name: sg.name, tokens: [], titles: [], ...(sg.personId ? { personId: sg.personId } : {}), ...(sg.email ? { email: sg.email } : {}) };
        out.push(p);
      }
      p.tokens.push(sg.token);
      p.titles.push(d.title);
    }
  }
  return out;
}

export type PacketStatus = "signed" | "declined" | "voided" | "waiting";

/** A packet is signed once every document in it is. */
export function packetState(docs: Doc[], today: string): { status: PacketStatus; signed: number; of: number; waiting: string[]; label: string; tone: string } {
  const st = docs.map((d) => stageOf(d, today));
  const signed = st.filter((x) => x === "completed").length;
  const waiting = [...new Set(docs.flatMap((d) => (stageOf(d, today) === "completed" ? [] : waitingOn(d).map((x) => (x.role === "company" ? "you" : x.name)))))];
  if (st.includes("voided")) return { status: "voided", signed, of: docs.length, waiting: [], label: "Voided", tone: "" };
  if (st.includes("declined")) return { status: "declined", signed, of: docs.length, waiting: [], label: "Declined", tone: "r" };
  if (docs.length && signed === docs.length) return { status: "signed", signed, of: docs.length, waiting: [], label: "All signed", tone: "g" };
  return { status: "waiting", signed, of: docs.length, waiting, label: `${signed} of ${docs.length} signed`, tone: "y" };
}

/** The roles a packet needs, in the order they first sign. */
export function packetRoles(sources: Pick<DocSource, "roles" | "fields">[]): SignerRole[] {
  const out: SignerRole[] = [];
  for (const src of sources) for (const r of rolesOf(src)) if (!out.includes(r)) out.push(r);
  return out;
}

/** The packet's place on one of its documents. */
export const packetInfo = (id: string, title: string, docIds: string[], i: number): PacketInfo => ({ id, title: title.trim().slice(0, 150), n: i + 1, of: docIds.length, docIds });

/** The message that goes with a signer's packet link. */
export function packetMessage(s: Pick<AppState, "org">, title: string, titles: string[], name: string | undefined, link: string, reminder = false): string {
  const first = name ? name.split(" ")[0] : "there";
  const list = titles.map((t, i) => `${i + 1}. ${t}`).join("\n");
  const start = reminder
    ? `Hi ${first}, a reminder from ${s.org.name}: the ${title.toLowerCase()} is still waiting for your signature.`
    : `Hi ${first}, this is ${s.org.name}. The ${title.toLowerCase()} is ready for you to read and sign online: ${titles.length} documents, one after the other.`;
  return `${start}\n\n${list}\n\nOpen it here: ${link}\n\nIt works on your phone. Each one takes about a minute: read it, fill in what's asked and sign. Call or text us with any questions.`;
}

// ---------- the track ----------

export type TrackKey = "sent" | "opened" | "them" | "you" | "copies";
export type TrackStep = { key: TrackKey; label: string; state: "done" | "now" | "next" | "stop"; at?: string; who?: string };
export type Track = { steps: TrackStep[]; end?: { label: string; tone: string }; waiting: string[] };

const latest = (xs: (string | undefined)[]) => xs.filter(Boolean).sort().pop();
const earliest = (xs: (string | undefined)[]) => xs.filter(Boolean).sort()[0];
const names = (xs: { name: string }[]) => (xs.length > 2 ? `${xs[0].name} and ${xs.length - 1} more` : xs.map((x) => x.name.split(" ")[0]).join(" and "));

/** Where a document stands, step by step. Ended (declined, voided, expired) shows where it stopped. */
export function docTrack(d: Doc, today: string): Track {
  const e = d.esign;
  const stage = stageOf(d, today);
  const steps: TrackStep[] = [];
  const sentAt = e?.events[0]?.at ?? (d.sentOn ? `${d.sentOn}T12:00:00.000Z` : undefined);
  steps.push({ key: "sent", label: "Sent", state: sentAt || d.status !== "draft" ? "done" : "next", at: sentAt });
  let waiting: string[] = [];
  if (e) {
    const them = e.signers.filter((x) => x.role !== "company");
    const us = e.signers.filter((x) => x.role === "company");
    const opened = them.filter((x) => x.openedAt || x.signedAt);
    if (them.length) {
      steps.push({ key: "opened", label: "Opened", state: opened.length ? "done" : "next", at: earliest(opened.map((x) => x.openedAt ?? x.signedAt)), who: opened.length ? names(opened) : undefined });
      const all = them.every((x) => x.signedAt);
      steps.push({ key: "them", label: them.length === 1 ? `Signed by ${them[0].name.split(" ")[0]}` : "Signed by them", state: all ? "done" : "next", at: all ? latest(them.map((x) => x.signedAt)) : undefined, who: names(them.filter((x) => x.signedAt)) || undefined });
    }
    if (us.length) steps.push({ key: "you", label: "Signed by you", state: us.every((x) => x.signedAt) ? "done" : "next", at: latest(us.map((x) => x.signedAt)), who: us[0].signedName ?? us[0].name });
    steps.push({ key: "copies", label: "Copies sent", state: e.copies ? "done" : "next", at: e.copies?.at, who: e.copies?.to.length ? names(e.copies.to.map((n) => ({ name: n }))) : undefined });
    waiting = waitingOn(d).map((x) => (x.role === "company" ? "you" : x.name));
  } else if (d.token) {
    const opened = d.status === "opened" || !!d.signedAt;
    const p = d.signedName;
    steps.push({ key: "opened", label: "Opened", state: opened ? "done" : "next" });
    steps.push({ key: "them", label: p ? `Signed by ${p.split(" ")[0]}` : "Signed by them", state: d.signedAt ? "done" : "next", at: d.signedAt, who: p });
    if (signsBoth(d.template)) steps.push({ key: "you", label: "Signed by you", state: d.teamSignedAt ? "done" : "next", at: d.teamSignedAt, who: d.teamName });
    waiting = !d.signedAt ? ["them"] : signsBoth(d.template) && !d.teamSignedAt ? ["you"] : [];
  } else {
    // On paper: marked by hand.
    const signed = d.status === "signed" || d.status === "signed_both";
    steps.push({ key: "them", label: "Signed on paper", state: signed ? "done" : "next", at: d.signedOn ? `${d.signedOn}T12:00:00.000Z` : undefined });
  }
  const ended = stage === "declined" || stage === "voided" || stage === "expired";
  const firstOpen = steps.findIndex((x) => x.state !== "done");
  if (firstOpen >= 0) steps[firstOpen] = { ...steps[firstOpen], state: ended ? "stop" : "now" };
  if (ended) {
    const by = e?.signers.find((x) => x.declinedAt);
    const label = stage === "declined" ? `Declined${by ? ` by ${by.name.split(" ")[0]}` : ""}` : stage === "voided" ? "Voided" : "Link expired";
    return { steps, end: { label, tone: stage === "voided" ? "" : "r" }, waiting: [] };
  }
  return { steps, waiting: firstOpen < 0 ? [] : waiting };
}

/** "Waiting on Ana", "Waiting on you", or "" once nobody is. */
export function waitingWords(t: Track): string {
  if (!t.waiting.length) return "";
  const w = t.waiting.map((x) => (x === "them" ? "them" : x === "you" ? "you" : x.split(" ")[0]));
  return `Waiting on ${w.length > 1 ? `${w.slice(0, -1).join(", ")} and ${w[w.length - 1]}` : w[0]}`;
}

// ---------- which documents a record has ----------

const signedBy = (d: Doc, personId: string) => d.personId === personId || !!d.esign?.signers.some((x: DocSigner) => x.personId === personId);

/** A person's documents, a deal's (sent to its owner for its house) or an application's, newest first. */
export function docsFor(s: Pick<AppState, "docs" | "deals" | "placements">, q: { personId?: string; dealId?: string; placementId?: string }): Doc[] {
  let out: Doc[] = [];
  if (q.personId) out = s.docs.filter((d) => signedBy(d, q.personId!));
  else if (q.dealId) {
    const deal = s.deals.find((x) => x.id === q.dealId);
    out = s.docs.filter((d) => d.dealId === q.dealId || (!!deal && d.houseId === deal.houseId && signedBy(d, deal.ownerId)));
  } else if (q.placementId) {
    const pl = s.placements.find((x) => x.id === q.placementId);
    out = s.docs.filter((d) => d.placementId === q.placementId || (!!pl && !d.dealId && signedBy(d, pl.personId)));
  }
  return [...out].sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
}

// ---------- signed copies ----------

/** The signer's link to their signed copy. */
export const copyLink = (origin: string, token: string, copyKey: string) => `${origin}/sign/${token}?copy=${copyKey}`;

/** Whether the signed copies should go out now: everyone signed, the signed PDF and its signers' copy are saved, and they haven't gone. */
export const copiesDue = (d: Doc) => !!d.esign && !d.esign.voidedAt && d.status === "signed" && !!d.esign.signedFile?.copyKey && !d.esign.copies;

/** The signers to email their copy: each person with an email address on their record, once. */
export function copyRecipients(s: Pick<AppState, "people">, d: Doc): { signer: DocSigner; personId: string }[] {
  const out: { signer: DocSigner; personId: string }[] = [];
  for (const sg of d.esign?.signers ?? []) {
    const p = sg.personId ? s.people.find((x) => x.id === sg.personId) : undefined;
    if (p?.email && !out.some((x) => x.personId === p.id)) out.push({ signer: sg, personId: p.id });
  }
  return out;
}

/** The email with a signer's signed copy. */
export function copyMessage(s: Pick<AppState, "org">, d: Pick<Doc, "title" | "hash">, name: string, link: string): { subject: string; text: string } {
  const first = name.split(" ")[0] || "there";
  return {
    subject: `Signed: ${d.title}`,
    text: `Hi ${first}, everyone has signed the ${d.title.toLowerCase()}. Your signed copy is here, with the record of who signed and when:\n\n${link}\n\nKeep it for your records.${isFingerprint(d.hash) ? ` Its fingerprint is ${d.hash!.slice(0, 16)}…, printed on the last page.` : ""}\n\n${s.org.name}`,
  };
}

// ---------- the audit trail, as pictures ----------

export type AuditKind = "created" | "sent" | "opened" | "signed" | "declined" | "voided" | "reminded" | "file" | "copies" | "done" | "other";

/** What kind of step an audit line is, for its icon. */
export function auditKind(what: string): AuditKind {
  if (/^Created/.test(what)) return "created";
  if (/^Completed/.test(what)) return "done";
  if (/^Signed copies/.test(what)) return "copies";
  if (/^Signed PDF/.test(what)) return "file";
  if (/^(Signed|Countersigned)/.test(what)) return "signed";
  if (/^Opened/.test(what)) return "opened";
  if (/^Declined/.test(what)) return "declined";
  if (/^Voided/.test(what)) return "voided";
  if (/^Reminder/.test(what)) return "reminded";
  if (/^(Sent|Link emailed)/.test(what)) return "sent";
  return "other";
}

/** "Signed by them" and the rest, for a role: what the person signing is called. */
export const roleWord = (r: SignerRole) => (r === "company" ? "you" : ROLE_LABEL[r].toLowerCase());
