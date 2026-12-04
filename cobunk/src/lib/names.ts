/** What "Hi [First Name]," says for a contact's name. */

const TITLE = /^(Ms|Mrs|Mr|Miss|Dr|Mx)\.?\s+/i;

/**
 * "Rosa Alvarez" → "Rosa", "Ms. Rosa Alvarez" → "Rosa", and "Ms. Alvarez" (no first name) → "Ms. Alvarez",
 * never a bare "Ms.".
 */
export function firstName(name: string): string {
  const full = name.trim().replace(/\s+/g, " ");
  const title = full.match(TITLE);
  const rest = title ? full.slice(title[0].length) : full;
  const words = rest.split(" ").filter(Boolean);
  if (!words.length) return full;
  if (title && words.length === 1) return `${title[0].trim().replace(/^(\w+)(?!\.)$/, "$1.")} ${words[0]}`;
  return words[0];
}
