// Documents an automation sends by itself (the send_document step), and the signing links that
// automatic emails carry. Pure functions: the app uses them for Sample companies, and the server
// (functions/src/auto-send.ts) for real ones, where it makes the private links, saves the signing
// requests and sends the email from the company's own address.
//
// Which document: a step names a document by its key. That's one of the company's own templates
// (its id), or a CoBunk built-in (its key, like "lp-11"). A built-in the company has made its
// own copy of sends that copy, so its edits are what goes out.
//
// Who signs: the person the run is about signs as the member, or as the landlord when they own
// the house. The company signs as itself (the owner's name), after them. A document that needs
// anyone else (a witness), an uploaded PDF, or someone without an email is left for a person.

import type { AppState, Doc, House, Person } from "./types";
import type { DocField, DocSource, SignerRole } from "./esign-types";
import type { ToSend } from "./workflow-types";
import { BUILT_INS, builtInBody } from "./esign-library";
import { addSource } from "./ops-docs";
import { docSettings, planSend, prefill, recipientProblem, rolesOf, sendBody, sendPages, signedText, type PlannedSend, type Recipient, type SendContext } from "./esign";
import { signingLink, type SignRequest } from "./signing";
import { dayString } from "./ops";
import { queueHold } from "./automation-rules";
import { enrollmentEnded } from "./grow";
import { applyLink } from "./member-application";
import { sendFlags, templateText, templateVersion } from "./doc-flow";

export type DocChoice = { key: string; title: string; roles: SignerRole[]; from: "yours" | "built-in"; pdf?: boolean };

const signs = (src: Pick<DocSource, "roles" | "fields">) => rolesOf(src).length > 0;

/** Documents a send step can send: the company's own (newest first), then CoBunk's built-ins that are signed. */
export function docChoices(s: AppState): DocChoice[] {
  const own: DocChoice[] = s.docSources.filter(signs).map((src) => ({ key: src.id, title: src.title, roles: rolesOf(src), from: "yours", ...(src.pdf ? { pdf: true } : {}) }));
  // A library document the company edited is listed once, as theirs; one it deleted isn't offered.
  const copied = new Set([...s.docSources.map((x) => x.template), ...(s.settings.docs?.hiddenBuiltIns ?? [])].filter(Boolean));
  const built: DocChoice[] = BUILT_INS.filter((b) => b.roles.length && !b.pdfOnly && b.kind !== "guide" && !copied.has(b.key)).map((b) => ({ key: b.key, title: b.title, roles: b.roles, from: "built-in" }));
  return [...own, ...built];
}

/** The company's own copy for a key: the template with that id, or the newest one made from that built-in. */
const ownSource = (s: AppState, key: string) => s.docSources.find((x) => x.id === key) ?? s.docSources.find((x) => x.template === key);

/** What a key names, for the step's title and checks. */
export function docChoice(s: AppState, key: string | undefined): DocChoice | undefined {
  if (!key) return undefined;
  const own = ownSource(s, key);
  if (own) return { key, title: own.title, roles: rolesOf(own), from: "yours", ...(own.pdf ? { pdf: true } : {}) };
  const b = BUILT_INS.find((x) => x.key === key);
  return b ? { key, title: b.title, roles: b.roles, from: "built-in", ...(b.pdfOnly ? { pdf: true } : {}) } : undefined;
}

/** The source to send. A built-in is made fresh for this send (with this person and house) and isn't added to the library. */
export function sourceFor(s: AppState, key: string, now: string, origin: string, person?: Person, house?: House): DocSource | null {
  const own = ownSource(s, key);
  if (own) return own;
  const b = BUILT_INS.find((x) => x.key === key);
  if (!b || !b.roles.length || b.pdfOnly) return null;
  const body = builtInBody(s, b.key, { applicationLink: applyLink(s, origin) }, person, house);
  const { state, id } = addSource(s, { title: b.title, body, template: b.key, category: b.category, roles: b.roles, starter: true }, now);
  const src = state.docSources.find((x) => x.id === id)!;
  return { ...src, id: `builtin-${b.key}` };
}

const isLandlord = (p: Person) => p.roles.includes("landlord") || p.roles.includes("owner_lead");

/** Who signs as each role, with the person the run is about in their place. Or why a person has to send it. */
export function autoRecipients(s: AppState, roles: SignerRole[], person: Person, sub: { dealId?: string; houseId?: string }): { recipients: Recipient[] } | { problem: string } {
  const out: Recipient[] = [];
  let theirs = false;
  for (const role of roles) {
    if (role === "company") { out.push({ role, name: (s.org.ownerName || s.org.name).trim() }); continue; }
    if (role === "witness") return { problem: "It needs a witness, so a person sends it." };
    let p: Person | undefined;
    if (role === "member") p = isLandlord(person) ? undefined : person;
    else {
      const dealOwner = s.deals.find((d) => d.id === sub.dealId)?.ownerId ?? s.houses.find((h) => h.id === sub.houseId)?.ownerId;
      p = isLandlord(person) ? person : s.people.find((x) => x.id === dealOwner);
    }
    if (!p) return { problem: `It's signed by the ${role === "member" ? "member" : "landlord"}, and CoBunk can't tell who that is here.` };
    if (!p.email) return { problem: `${p.name} has no email address.` };
    if (p.id === person.id) theirs = true;
    out.push({ role, personId: p.id, name: p.name, email: p.email });
  }
  if (!theirs) return { problem: `${person.name} doesn't sign it.` };
  return { recipients: out };
}

/** `text`: what is fingerprinted. `template`: what the template version is worked out from. */
export type AutoDocPrep = { source: DocSource; ctx: SendContext; fields: DocField[]; body: string; text: string; template: string };

/** Everything to send a document for a queued send, except the links and the fingerprint. Or why a person has to send it. */
export function prepareAutoDoc(s: AppState, t: ToSend, now: string, origin: string): AutoDocPrep | { problem: string } {
  const person = s.people.find((p) => p.id === t.personId);
  if (!person) return { problem: "The person it was for isn't in CoBunk any more." };
  if (!t.doc) return { problem: "No document was chosen." };
  const house = s.houses.find((h) => h.id === t.houseId);
  const source = sourceFor(s, t.doc, now, origin, person, house);
  if (!source) return { problem: "That document isn't in Documents any more." };
  if (source.pdf) return { problem: "It's an uploaded PDF, so a person sends it from Documents." };
  const roles = rolesOf(source);
  if (!roles.length) return { problem: "Nobody signs it." };
  const who = autoRecipients(s, roles, person, { dealId: t.dealId, houseId: t.houseId });
  if ("problem" in who) return who;
  const bad = recipientProblem(roles, who.recipients);
  if (bad) return { problem: bad };
  const today = dayString(new Date(now));
  const ctx: SendContext = { recipients: who.recipients, ...(t.houseId ? { houseId: t.houseId } : {}) };
  const fields = prefill(s, source.fields, ctx, today);
  const body = sendBody(s, source, ctx, today);
  // The same wording check as a document a person sends: anything it finds, a person fixes first.
  const flag = sendFlags(source, body, fields)[0];
  if (flag) return { problem: `The wording check found "${flag.text}" in it: ${flag.why} Fix the document in Documents, then send it.` };
  return { source, ctx, fields, body, text: signedText(body, fields, sendPages(source, body)), template: templateText(source) };
}

/** The sent document and its signing requests, linked to the deal or placement the run is about. */
export function finishAutoDoc(s: AppState, t: ToSend, prep: AutoDocPrep, tokens: string[], hash: string, now: string, templateSha?: string): PlannedSend {
  const plan = planSend(s, { docId: t.docId!, source: prep.source, ctx: prep.ctx, tokens, hash, fields: prep.fields, settings: docSettings(s) }, now);
  const version = templateSha && plan.doc.esign ? templateVersion(s.docs, prep.source.id, templateSha, prep.source.updatedAt) : undefined;
  const doc: Doc = { ...plan.doc, ...(version ? { esign: { ...plan.doc.esign!, version } } : {}), ...(t.dealId ? { dealId: t.dealId } : {}), ...(t.placementId ? { placementId: t.placementId } : {}) };
  return { doc, requests: plan.requests };
}

export const LINK_FIELD = "{signing_link}";

/** The signing link for the person an email is for, from the document it carries. */
export function linkFor(s: AppState, t: Pick<ToSend, "docId" | "personId">, origin: string, plan?: PlannedSend): string | null {
  const d = plan?.doc ?? s.docs.find((x) => x.id === t.docId);
  if (!d) return null;
  const token = d.esign?.signers.find((x) => x.personId === t.personId)?.token ?? d.token;
  return token ? signingLink(origin, token) : null;
}

/** The email's text with its signing link in place (added at the end when the text has no {signing_link}). */
export function withLink(body: string, link: string): string {
  return body.includes(LINK_FIELD) ? body.split(LINK_FIELD).join(link) : `${body}\n\nOpen it here: ${link}`;
}

export const isSignedDoc = (d: Doc) => d.status === "signed" || d.status === "signed_both";

/** Why a queued email shouldn't go now: what it carries is already signed or withdrawn. */
export function staleReason(s: AppState, t: ToSend): string | null {
  // A campaign step: they replied, opted out, or were taken out of the campaign since it was queued.
  if (t.enrollmentId) {
    const e = s.enrollments.find((x) => x.id === t.enrollmentId);
    if (!e || e.status === "stopped") return "They were taken out of the campaign.";
    if (e.status === "replied" || e.status === "unsubscribed" || enrollmentEnded(s, e)) return "They replied or opted out, so the campaign stopped for them.";
  }
  if (!t.docId || t.doc) return null;
  const d = s.docs.find((x) => x.id === t.docId);
  if (!d) return "The document isn't in CoBunk any more.";
  if (isSignedDoc(d)) return "It's already signed.";
  if (d.status === "voided" || d.status === "declined") return `The document was ${d.status}.`;
  return null;
}

/**
 * Sample companies have no server: queued emails are marked sent here (nothing leaves CoBunk),
 * and documents are added as sent, with their signing requests to save in this browser.
 */
export function sampleAutoSend(s: AppState, now: string, origin: string): { state: AppState; requests: SignRequest[] } {
  // A paused run, workflow or every automation: it waits, queued (automation-rules.ts).
  const queued = s.toSend.filter((t) => t.auto && t.status === "queued" && !queueHold(s, t));
  const requests: SignRequest[] = [];
  if (!queued.length) return { state: s, requests };
  let state = s;
  for (const t of queued) {
    const done = (patch: Partial<ToSend>) => { state = { ...state, toSend: state.toSend.map((x) => (x.id === t.id ? { ...x, ...patch, doneAt: now } : x)) }; };
    const stale = staleReason(state, t);
    if (stale) { done({ status: "skipped", note: stale }); continue; }
    if (t.doc && t.docId && !state.docs.some((d) => d.id === t.docId)) {
      const prep = prepareAutoDoc(state, t, now, origin);
      if ("problem" in prep) { done({ status: "waiting", auto: false, note: prep.problem }); continue; }
      const plan = finishAutoDoc(state, t, prep, prep.ctx.recipients.map((_, i) => `sample${t.docId}${i}`.replace(/[^A-Za-z0-9]/g, "").slice(-32)), "sample", now);
      state = { ...state, docs: [plan.doc, ...state.docs] };
      requests.push(...plan.requests);
      const link = linkFor(state, t, origin, plan);
      done({ status: "sent", body: link ? withLink(t.body, link) : t.body, note: "Sample: marked sent. Nothing left CoBunk." });
      continue;
    }
    if (t.body.includes(LINK_FIELD)) {
      const link = linkFor(state, t, origin);
      if (!link) { done({ status: "waiting", auto: false, note: "There's no signing link to put in it." }); continue; }
      done({ status: "sent", body: withLink(t.body, link), note: "Sample: marked sent. Nothing left CoBunk." });
      continue;
    }
    done({ status: "sent", note: "Sample: marked sent. Nothing left CoBunk." });
  }
  return { state, requests };
}
