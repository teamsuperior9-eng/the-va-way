// Finding people by what they answered on the resident application. The people list calls this with
// whatever is typed in its search box, so an applicant can be found by an answer ("Piedmont Medical",
// "penicillin", "York County Probation") and not only by their name or phone.

import type { PersonApplication } from "./types";

/** One answer the search found, with the section it was asked in and a readable piece of it. */
export type AnswerHit = {
  section: string;
  q: string;
  a: string;
  /** The answer, cut down to the part around the match, for showing under the person's name. */
  snippet: string;
};

export type AnswerMatch = {
  /** The first few answers that matched, in the application's own order. */
  hits: AnswerHit[];
  /** How many answers matched in all, so the list can say "+3 more". */
  count: number;
};

const EMPTY: AnswerMatch = { hits: [], count: 0 };

/** The answer's own text, around the first place the query appears, with ellipses where it was cut. */
export function answerSnippet(text: string, query: string, around = 150): string {
  const flat = text.replace(/\s+/g, " ").trim();
  const q = query.trim().toLowerCase();
  if (flat.length <= around) return flat;
  const at = q ? flat.toLowerCase().indexOf(q) : -1;
  // Show the match with some words before it, rather than always the start of a long answer.
  let start = at > 40 ? at - 40 : 0;
  if (start + around > flat.length) start = Math.max(0, flat.length - around);
  const cut = flat.slice(start, start + around).trim();
  return `${start > 0 ? "…" : ""}${cut}${start + around < flat.length ? "…" : ""}`;
}

/**
 * The answers that contain the query, in the question or in the answer itself, case-insensitive.
 * An empty query matches nothing: searching for nothing would otherwise list every application.
 */
export function searchApplication(
  app: PersonApplication | undefined,
  query: string,
  opts: { max?: number; around?: number } = {},
): AnswerMatch {
  const q = query.trim().toLowerCase();
  if (!app || !q) return EMPTY;
  const max = opts.max ?? 3;
  const hits: AnswerHit[] = [];
  let count = 0;
  for (const section of app.sections) {
    for (const x of section.answers) {
      if (!`${x.q} ${x.a}`.toLowerCase().includes(q)) continue;
      count += 1;
      if (hits.length < max) hits.push({ section: section.title, q: x.q, a: x.a, snippet: answerSnippet(x.a, q, opts.around) });
    }
  }
  return { hits, count };
}
