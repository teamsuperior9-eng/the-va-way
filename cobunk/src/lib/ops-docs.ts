// Documents › source documents and documents sent with fields. State changes only; see esign.ts
// for the rules they follow, and signing-store.ts for the links themselves.

import type { AppState, Doc } from "./types";
import type { DocField, DocSettings, DocSource, SignerRole, SourcePdf } from "./esign-types";
import { attachFile, type Upload } from "./attach";
import { DOC_TEMPLATES } from "./run-data";
import { INITIALS_X, INITIALS_Y, followBlocks, missingBlockFields, newField, placeField, rolesOf, pageCount, sourcePages, withEvent, type PlannedSend } from "./esign";
import { uid } from "./ops";
import { lpFields, lpTemplates } from "./launch-pack-docs";
import { updateSettings } from "./ops-fill";
import { setDocStatus } from "./ops-run";

const touch = (src: DocSource, now: string): DocSource => ({ ...src, updatedAt: now });

function changeSource(s: AppState, id: string, now: string, fn: (x: DocSource) => DocSource): AppState {
  return { ...s, docSources: s.docSources.map((x) => (x.id === id ? touch(fn(x), now) : x)) };
}

export type NewSource = { title: string; body: string; template?: string; category?: DocSource["category"]; roles?: SignerRole[]; starter?: boolean; imported?: boolean; pdf?: SourcePdf; file?: DocSource["file"]; wordingFlags?: DocSource["wordingFlags"]; letterheadOnPdf?: boolean; noLetterhead?: boolean; builtIn?: string };

/** A new source document. With `starter`, a written one starts with a field on every line of each signer's signature block. */
export function addSource(s: AppState, n: NewSource, now: string): { state: AppState; id: string } {
  const id = uid("src");
  const t = DOC_TEMPLATES.find((x) => x.key === n.template);
  const roles: SignerRole[] = n.roles ?? (t?.group === "landlords" ? (t.signs === "both" ? ["landlord", "company"] : ["landlord"]) : ["member"]);
  const src: DocSource = {
    id, orgId: s.org.id, title: n.title.trim() || "Untitled document", category: n.category ?? t?.group ?? "other",
    body: n.body, fields: [], extraPages: 0, roles, inOrder: true, createdAt: now, updatedAt: now,
  };
  if (n.template) src.template = n.template;
  if (n.imported) src.imported = true;
  if (n.pdf) src.pdf = n.pdf;
  if (n.file) src.file = n.file;
  if (n.wordingFlags?.length) src.wordingFlags = n.wordingFlags.slice(0, 20);
  if (n.letterheadOnPdf && n.pdf) src.letterheadOnPdf = true;
  if (n.noLetterhead && !n.pdf) src.noLetterhead = true;
  if (n.builtIn) src.builtIn = n.builtIn;
  const pack = n.starter && !n.pdf ? lpTemplates().find((x) => x.key === n.template) : undefined;
  // A Launch Pack document gets a field on each of its blanks and tick boxes as well.
  if (pack) src.fields = lpFields(n.body, { roles, filler: roles.includes(pack.filler) ? pack.filler : roles[0] ?? "member" }, () => uid("fld"));
  // CoBunk's other documents: a field on each blank and tick box too, so a signer on a phone can fill in every one.
  else if (n.starter && !n.pdf) src.fields = lpFields(n.body, { roles, filler: roles.find((r) => r !== "company") ?? roles[0] ?? "member", ownerSigns: true }, () => uid("fld"));
  if (src.fields.some((f) => f.page > pageCount(src.body, 0, roles))) src.extraPages = 1;
  return { state: { ...s, docSources: [src, ...s.docSources] }, id };
}

/** Clears "Check wording" once someone has looked the template over (and fixed it). */
export function markReviewed(s: AppState, id: string, now: string): AppState {
  return changeSource(s, id, now, (x) => ({ ...x, reviewedAt: now }));
}

/** Fields of the signature blocks that moved go with them (see followBlocks); a new signer gets their block's fields. */
function withBlocks(before: DocSource, after: DocSource, idFn: () => string = () => uid("fld")): DocSource {
  if (after.pdf) return after;
  const moved = { ...after, fields: followBlocks(before, after) };
  const had = rolesOf(before);
  const added = rolesOf(moved).filter((r) => !had.includes(r));
  if (!added.length) return moved;
  const pages = sourcePages(moved);
  return { ...moved, fields: [...moved.fields, ...missingBlockFields(moved, idFn, added).map((f) => placeField(f, {}, pages))] };
}

export function updateSource(s: AppState, id: string, patch: Partial<Pick<DocSource, "title" | "body" | "category" | "roles" | "inOrder" | "extraPages" | "letterheadOnPdf" | "noLetterhead">>, now: string): AppState {
  return changeSource(s, id, now, (x) => {
    const next = { ...x, ...patch, extraPages: Math.max(0, Math.min(20, patch.extraPages ?? x.extraPages)) };
    return patch.body !== undefined || patch.roles !== undefined ? withBlocks(x, next) : next;
  });
}

/** A landlord document of your own (say the landlord's lease as a PDF): which deal answer it fills in when signed. */
export function setSourceKind(s: AppState, id: string, kind: "lease" | "permission" | null, now: string): AppState {
  return changeSource(s, id, now, (x) => {
    const { template: _t, ...rest } = x;
    void _t;
    return kind ? { ...rest, template: kind } : rest;
  });
}

/** Puts fields on signature blocks that are only printed on the page (see missingBlockFields). */
export function addBlockFields(s: AppState, id: string, now: string, idFn: () => string = () => uid("fld")): AppState {
  const src = s.docSources.find((x) => x.id === id);
  if (!src || src.pdf) return s;
  const add = missingBlockFields(src, idFn);
  if (!add.length) return s;
  const pages = sourcePages(src);
  return changeSource(s, id, now, (x) => ({ ...x, fields: [...x.fields, ...add.map((f) => placeField(f, {}, pages))] }));
}

/** Puts a source's fields, signers and text back as they were (the editor's Undo). */
export function restoreSource(s: AppState, id: string, back: Pick<DocSource, "fields" | "roles" | "body">, now: string): AppState {
  return changeSource(s, id, now, (x) => ({ ...x, fields: back.fields, roles: back.roles, body: back.body }));
}

/** Saves a source as it was meant to be (Save after a change that didn't reach the server). */
export function putSource(s: AppState, src: DocSource, now: string): AppState {
  if (!s.docSources.some((x) => x.id === src.id)) return s;
  return changeSource(s, src.id, now, () => src);
}

/** Moves fields by a little (arrow keys), keeping them on their page. */
export function nudgeFields(s: AppState, sourceId: string, ids: string[], dx: number, dy: number, now: string): AppState {
  return changeSource(s, sourceId, now, (x) => {
    const pages = sourcePages(x);
    return { ...x, fields: x.fields.map((f) => (ids.includes(f.id) ? placeField(f, { x: f.x + dx, y: f.y + dy }, pages) : f)) };
  });
}

/** Removes a source document, and the file of an uploaded template if nothing else uses it. */
export function removeSource(s: AppState, id: string): AppState {
  const src = s.docSources.find((x) => x.id === id);
  const docSources = s.docSources.filter((x) => x.id !== id);
  const fileId = src?.pdf?.fileId;
  const shared = !fileId || docSources.some((x) => x.pdf?.fileId === fileId);
  return { ...s, docSources, ...(shared ? {} : { files: s.files.filter((f) => f.id !== fileId) }) };
}

export function duplicateSource(s: AppState, id: string, now: string): { state: AppState; id: string } {
  const src = s.docSources.find((x) => x.id === id);
  if (!src) return { state: s, id };
  // A copy is a document of its own: it doesn't stand in for the library document the original came from.
  const { builtIn: _from, ...rest } = src;
  void _from;
  const copy: DocSource = { ...rest, id: uid("src"), title: `${src.title} (copy)`, fields: src.fields.map((f) => ({ ...f, id: uid("fld") })), createdAt: now, updatedAt: now };
  const at = s.docSources.indexOf(src);
  return { state: { ...s, docSources: [...s.docSources.slice(0, at + 1), copy, ...s.docSources.slice(at + 1)] }, id: copy.id };
}

// ---------- fields ----------

export function addField(s: AppState, sourceId: string, f: DocField, now: string): AppState {
  return changeSource(s, sourceId, now, (x) => {
    const roles = x.roles.includes(f.role) ? x.roles : [...x.roles, f.role];
    return { ...x, roles, fields: [...x.fields, placeField(f, {}, sourcePages(x))] };
  });
}

export function updateField(s: AppState, sourceId: string, fieldId: string, patch: Partial<DocField>, now: string): AppState {
  return changeSource(s, sourceId, now, (x) => {
    const pages = sourcePages(x);
    const fields = x.fields.map((f) => (f.id === fieldId ? placeField({ ...f, ...patch }, patch, pages) : f));
    const role = patch.role;
    return { ...x, fields, roles: role && !x.roles.includes(role) ? [...x.roles, role] : x.roles };
  });
}

export function removeField(s: AppState, sourceId: string, fieldId: string | string[], now: string): AppState {
  const ids = new Set(Array.isArray(fieldId) ? fieldId : [fieldId]);
  return changeSource(s, sourceId, now, (x) => ({ ...x, fields: x.fields.filter((f) => !ids.has(f.id)) }));
}

export type Align = "left" | "top" | "size";
/** Lines up the chosen fields with the first one: same left edge, same top, or same size. */
export function alignFields(s: AppState, sourceId: string, ids: string[], how: Align, now: string): AppState {
  return changeSource(s, sourceId, now, (x) => {
    const pages = sourcePages(x);
    const first = x.fields.find((f) => f.id === ids[0]);
    if (!first) return x;
    const fields = x.fields.map((f) => {
      if (f.id === first.id || !ids.includes(f.id)) return f;
      const at = how === "left" ? { x: first.x } : how === "top" ? { y: first.y } : { w: first.w, h: first.h };
      return placeField({ ...f, ...at }, at, pages);
    });
    return { ...x, fields };
  });
}

/** Puts an initials box for the signer in the right margin of every page that hasn't got one. */
export function initialsEveryPage(s: AppState, sourceId: string, role: SignerRole, now: string, id: () => string = () => uid("fld")): AppState {
  return changeSource(s, sourceId, now, (x) => {
    const pages = sourcePages(x);
    const has = new Set(x.fields.filter((f) => f.type === "initials" && f.role === role).map((f) => f.page));
    const add: DocField[] = [];
    for (let p = 1; p <= pages; p++) {
      if (has.has(p)) continue;
      add.push({ ...newField(id(), "initials", role, p, 0, 0), x: INITIALS_X, y: INITIALS_Y });
    }
    return { ...x, roles: x.roles.includes(role) ? x.roles : [...x.roles, role], fields: [...x.fields, ...add.map((f) => placeField(f, {}, pages))] };
  });
}


export function duplicateField(s: AppState, sourceId: string, fieldId: string, now: string): { state: AppState; id: string } {
  const src = s.docSources.find((x) => x.id === sourceId);
  const f = src?.fields.find((x) => x.id === fieldId);
  if (!src || !f) return { state: s, id: fieldId };
  const id = uid("fld");
  return { state: addField(s, sourceId, { ...f, id, y: f.y + f.h + 1 }, now), id };
}

/** Removes a signer and their fields. */
export function removeRole(s: AppState, sourceId: string, role: SignerRole, now: string): AppState {
  return changeSource(s, sourceId, now, (x) => {
    const next = { ...x, roles: x.roles.filter((r) => r !== role), fields: x.fields.filter((f) => f.role !== role) };
    // The blocks left close up: their fields go with them.
    return withBlocks(x, next);
  });
}

/** Moves a signer earlier (-1) or later (+1) in the signing order. */
export function moveRole(s: AppState, sourceId: string, role: SignerRole, by: -1 | 1, now: string): AppState {
  return changeSource(s, sourceId, now, (x) => {
    const roles = [...x.roles];
    const i = roles.indexOf(role);
    const j = i + by;
    if (i < 0 || j < 0 || j >= roles.length) return x;
    [roles[i], roles[j]] = [roles[j], roles[i]];
    return withBlocks(x, { ...x, roles });
  });
}

// ---------- sent documents ----------

/** Records a document just sent with fields (its signing requests are saved separately). */
export function recordSend(s: AppState, p: PlannedSend): AppState {
  return { ...s, docs: [p.doc, ...s.docs] };
}

function changeDoc(s: AppState, id: string, fn: (d: Doc) => Doc): AppState {
  return { ...s, docs: s.docs.map((d) => (d.id === id ? fn(d) : d)) };
}

/** A reminder went out: counts toward Settings' limit and shows in the audit trail. */
export function remindEsign(s: AppState, id: string, now: string, to?: string): AppState {
  const on = now.slice(0, 10);
  return changeDoc(s, id, (d) => ({
    ...d, remindedOn: on,
    ...(d.esign ? { esign: { ...withEvent(d.esign, { at: now, what: `Reminder sent${to ? ` to ${to}` : ""}` }), reminders: (d.esign.reminders ?? 0) + 1 } } : {}),
  }));
}

/** Voids a sent document: its unsigned links stop working (they're withdrawn separately). */
export function voidDoc(s: AppState, id: string, now: string): AppState {
  const d = s.docs.find((x) => x.id === id);
  if (!d || d.status === "signed" || d.status === "signed_both") return s;
  const next = changeDoc(s, id, (x) => (x.esign ? { ...x, esign: { ...withEvent(x.esign, { at: now, what: "Voided" }), voidedAt: now } } : x));
  return setDocStatus(next, id, "voided", now);
}

/** Removes a document that was never signed by everyone. Signed ones stay on record. */
export function removeDoc(s: AppState, id: string): AppState {
  const d = s.docs.find((x) => x.id === id);
  if (!d || d.status === "signed" || d.status === "signed_both") return s;
  return { ...s, docs: s.docs.filter((x) => x.id !== id) };
}

/** Makes a new source document from a sent one, so it can be changed and sent again. */
export function sourceFromDoc(s: AppState, id: string, now: string): { state: AppState; id: string } {
  const d = s.docs.find((x) => x.id === id);
  if (!d) return { state: s, id };
  const fields = (d.esign?.fields ?? []).map((f) => {
    const { value: _v, ...rest } = f;
    void _v;
    return { ...rest, id: uid("fld") };
  });
  const roles = d.esign?.signers.map((x) => x.role) ?? ["member"];
  const extra = d.esign?.pdf ? 0 : Math.max(0, (d.esign?.pages ?? 0) - pageCount(d.body ?? "", 0, roles));
  const pdf = s.docSources.find((x) => x.id === d.esign?.sourceId)?.pdf;
  const r = addSource(s, { title: d.title, body: d.body ?? "", template: d.template === "custom" ? undefined : d.template, roles, pdf }, now);
  return { state: changeSource(r.state, r.id, now, (x) => ({ ...x, fields, extraPages: extra })), id: r.id };
}

export function saveDocSettings(s: AppState, patch: Partial<DocSettings>, base: DocSettings): AppState {
  return updateSettings(s, (x) => ({ ...x, docs: { ...base, ...x.docs, ...patch } }));
}

/** Saves the signed PDF with the company's files and on the document. Once only. `copyKey`: where the signers' copy is (see DocEsign.signedFile). */
export function recordSignedPdf(s: AppState, docId: string, u: Upload, sha: string, now: string, copyKey?: string): AppState {
  const d = s.docs.find((x) => x.id === docId);
  if (!d?.esign || d.esign.signedFile) return s;
  const withFile = attachFile(s, u, now);
  return changeDoc(withFile, docId, (x) => ({ ...x, esign: { ...withEvent(x.esign!, { at: now, what: "Signed PDF saved with the audit certificate" }), signedFile: { fileId: u.id, path: u.path, sha, ...(copyKey ? { copyKey } : {}) } } }));
}

/** The signers' copy of the signed PDF was saved after the fact (for a document signed before copies were emailed). */
export function setCopyKey(s: AppState, docId: string, copyKey: string): AppState {
  return changeDoc(s, docId, (x) => (x.esign?.signedFile && !x.esign.signedFile.copyKey ? { ...x, esign: { ...x.esign, signedFile: { ...x.esign.signedFile, copyKey } } } : x));
}

/** The signed copies went out: to these signers by email, and the company's is in Files. Once only. */
export function recordCopies(s: AppState, docId: string, to: string[], now: string): AppState {
  const d = s.docs.find((x) => x.id === docId);
  if (!d?.esign || d.esign.copies) return s;
  return changeDoc(s, docId, (x) => {
    if (!x.esign) return x;
    const who = to.length ? `emailed to ${to.length > 1 ? `${to.slice(0, -1).join(", ")} and ${to[to.length - 1]}` : to[0]}` : "nobody to email";
    return { ...x, esign: { ...withEvent(x.esign, { at: now, what: `Signed copies sent: ${who}. Your copy is in Files` }), copies: { at: now, to } } };
  });
}

/** Adds one of the team's steps (a link emailed, say) to a sent document's audit trail. */
export function logDocEvent(s: AppState, id: string, what: string, now: string): AppState {
  return changeDoc(s, id, (d) => (d.esign ? { ...d, esign: withEvent(d.esign, { at: now, what }) } : d));
}
