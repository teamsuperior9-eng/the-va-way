// Documents › Library: one list. Every company has every document CoBunk comes with, next to any it
// made or brought in, and each one can be previewed, edited, sent, duplicated and deleted the same way.
// A built-in that hasn't been touched is shown from the library itself (its row's id starts with
// "builtin:"); the first time someone edits or sends it, it's saved as the company's own document
// (DocSource.builtIn says which one it is), and that takes its place. Deleting one hides it for the
// company (DocSettings.hiddenBuiltIns), and it can be brought back. Tests: library.test.ts.

import type { AppState } from "./types";
import type { DocSource } from "./esign-types";
import { BUILT_INS, builtInBody, type BuiltIn } from "./esign-library";
import { addSource, type NewSource } from "./ops-docs";
import { docSettings } from "./esign";
import { updateSettings } from "./ops-fill";

export const BUILTIN_ROW = "builtin:";
export const isBuiltInRow = (x: Pick<DocSource, "id">) => x.id.startsWith(BUILTIN_ROW);
export const builtInOf = (x: Pick<DocSource, "id" | "builtIn">): BuiltIn | undefined => {
  const key = isBuiltInRow(x) ? x.id.slice(BUILTIN_ROW.length) : x.builtIn;
  return key ? BUILT_INS.find((t) => t.key === key) : undefined;
};

/** Whether the company's document is this built-in, edited (or saved before documents said which they were). */
export const standsFor = (x: DocSource, t: BuiltIn) => x.builtIn === t.key || (!x.builtIn && x.template === t.key && x.title === t.title);

export const hiddenBuiltIns = (s: AppState) => docSettings(s).hiddenBuiltIns ?? [];

/** A written built-in as a new document of the company's: its text with the company's details in. */
export function builtInNew(s: AppState, t: BuiltIn, applicationLink: string, copy = false): NewSource {
  const body = builtInBody(s, t.key, { applicationLink });
  return { title: copy ? `${t.title} (copy)` : t.title, body, template: t.key, category: t.category, roles: t.roles, starter: t.roles.length > 0, ...(copy ? {} : { builtIn: t.key }) };
}

/** The built-ins the company hasn't edited or deleted, as rows like its own documents. PDFs have no fields yet. */
export function builtInRows(s: AppState, applicationLink: string, now: string): DocSource[] {
  const hidden = hiddenBuiltIns(s);
  const out: DocSource[] = [];
  for (const t of BUILT_INS) {
    if (hidden.includes(t.key) || s.docSources.some((x) => standsFor(x, t))) continue;
    const id = `${BUILTIN_ROW}${t.key}`;
    if (t.pdfOnly) {
      out.push({ id, orgId: s.org.id, title: t.title, category: t.category, body: "", fields: [], extraPages: 0, roles: t.roles, inOrder: true, template: t.key, builtIn: t.key, createdAt: now, updatedAt: now });
      continue;
    }
    const made = addSource({ ...s, docSources: [] }, builtInNew(s, t, applicationLink), now);
    out.push({ ...made.state.docSources[0], id });
  }
  return out;
}

/** Deletes a built-in for this company: it leaves the library until someone brings it back. */
export function hideBuiltIn(s: AppState, key: string): AppState {
  const hidden = hiddenBuiltIns(s);
  if (hidden.includes(key)) return s;
  return updateSettings(s, (x) => ({ ...x, docs: { ...docSettings(s), ...x.docs, hiddenBuiltIns: [...hidden, key] } }));
}

/** Brings every deleted built-in back. */
export function restoreBuiltIns(s: AppState): AppState {
  if (!hiddenBuiltIns(s).length) return s;
  return updateSettings(s, (x) => ({ ...x, docs: { ...docSettings(s), ...x.docs, hiddenBuiltIns: [] } }));
}
