// A company's copy of the template library. Built-in messages stay in starter-library.ts and the
// Launch Pack; a company can edit one, hide it, or add its own. Edits live in its settings, never in
// the shared source, so one company changing a message cannot change anyone else's.

import type { AppState } from "./types";
import type { Snippet } from "./starter-library";
import { ALL_SNIPPETS } from "./message-library";
import { updateSettings } from "./ops-fill";

/** What a company can change on a built-in message. */
export type TemplateEdit = Partial<Pick<Snippet, "title" | "when" | "subject" | "body">>;

export type TemplateLibrary = {
  /** Built-in key → the company's words. */
  overrides?: Record<string, TemplateEdit>;
  /** Built-in keys the company removed from its library. */
  hidden?: string[];
  /** Messages the company wrote itself. */
  custom?: Snippet[];
};

const libraryOf = (s: AppState): TemplateLibrary => s.settings.templates ?? {};

/** Every template this company sees: built-ins with its edits, minus hidden ones, plus its own. */
export function templateCatalog(s: AppState | undefined): Snippet[] {
  if (!s) return ALL_SNIPPETS;
  const lib = libraryOf(s);
  const hidden = new Set(lib.hidden ?? []);
  const edited = ALL_SNIPPETS.filter((x) => !hidden.has(x.key)).map((x) => {
    const edit = lib.overrides?.[x.key];
    return edit ? { ...x, ...edit, key: x.key, group: x.group, channel: x.channel } : x;
  });
  return [...edited, ...(lib.custom ?? []).filter((x) => !hidden.has(x.key))];
}

export const snippetFor = (s: AppState | undefined, key: string | undefined): Snippet | undefined =>
  key ? templateCatalog(s).find((x) => x.key === key) : undefined;

export const isCustomTemplate = (s: AppState, key: string): boolean => !!libraryOf(s).custom?.some((x) => x.key === key);
export const isEditedTemplate = (s: AppState, key: string): boolean => !!libraryOf(s).overrides?.[key];
export const hiddenTemplates = (s: AppState): Snippet[] => {
  const hidden = new Set(libraryOf(s).hidden ?? []);
  return ALL_SNIPPETS.filter((x) => hidden.has(x.key));
};

/** Save an edit to a built-in, or update one of the company's own. */
export function saveTemplateEdit(s: AppState, key: string, edit: TemplateEdit): AppState {
  const lib = libraryOf(s);
  if (isCustomTemplate(s, key)) {
    return updateSettings(s, (x) => ({
      ...x,
      templates: { ...lib, custom: (lib.custom ?? []).map((t) => (t.key === key ? { ...t, ...edit } : t)) },
    }));
  }
  const current = lib.overrides?.[key] ?? {};
  return updateSettings(s, (x) => ({
    ...x,
    templates: { ...lib, overrides: { ...(lib.overrides ?? {}), [key]: { ...current, ...edit } } },
  }));
}

/** Remove a built-in from this company's library, or delete one of its own templates. */
export function hideTemplate(s: AppState, key: string): AppState {
  const lib = libraryOf(s);
  if (isCustomTemplate(s, key)) {
    return updateSettings(s, (x) => ({ ...x, templates: { ...lib, custom: (lib.custom ?? []).filter((t) => t.key !== key) } }));
  }
  const hidden = new Set(lib.hidden ?? []);
  hidden.add(key);
  return updateSettings(s, (x) => ({ ...x, templates: { ...lib, hidden: [...hidden] } }));
}

/** Put a built-in back after it was removed; its old edit is kept until reset. */
export function restoreTemplate(s: AppState, key: string): AppState {
  const lib = libraryOf(s);
  return updateSettings(s, (x) => ({ ...x, templates: { ...lib, hidden: (lib.hidden ?? []).filter((k) => k !== key) } }));
}

/** Throw away this company's edit and show the original words again. */
export function resetTemplate(s: AppState, key: string): AppState {
  const lib = libraryOf(s);
  const overrides = { ...(lib.overrides ?? {}) };
  delete overrides[key];
  return updateSettings(s, (x) => ({ ...x, templates: { ...lib, overrides } }));
}

/** Add a template the company wrote itself. */
export function addTemplate(s: AppState, snippet: Snippet): AppState {
  const lib = libraryOf(s);
  return updateSettings(s, (x) => ({ ...x, templates: { ...lib, custom: [...(lib.custom ?? []), snippet] } }));
}
