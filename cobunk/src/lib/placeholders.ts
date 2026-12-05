// One check for anything left to fill in a message: {merge_field}, {{token}} and [Bracket] placeholders
// (Brandi's Launch Pack writes them as [First Name], [date], [your number], [Caseworker’s Name]).
// Automatic steps, Publish, To send, Campaigns and the server's last check before sending all use it,
// so a recipient never gets a literal {first_name} or [date].

/** Brackets that aren't placeholders: Markdown links, [AI] and one-letter checkboxes like [x]. */
const BRACKET = /\[(?!AI\])([A-Za-z][^[\]\n]{1,59})\](?!\()/g;
const FIELD = /\{\{?\s*([a-z_]+)\s*\}?\}/g;

/** Every placeholder still in the text, once each, as written: "{first_name}", "[date]". */
export function placeholdersIn(text: string, allow: string[] = []): string[] {
  const fields = [...text.matchAll(FIELD)].map((m) => m[1]).filter((k) => !allow.includes(k)).map((k) => `{${k}}`);
  const brackets = [...text.matchAll(BRACKET)].map((m) => m[0]);
  return [...new Set([...fields, ...brackets])];
}

/** "Fill in {first_name} and [date] first." when something's left, or null. */
export function placeholderProblem(text: string, allow: string[] = []): string | null {
  const left = placeholdersIn(text, allow);
  if (!left.length) return null;
  const list = left.length === 1 ? left[0] : `${left.slice(0, -1).join(", ")} and ${left[left.length - 1]}`;
  return `Fill in ${list} first.`;
}
