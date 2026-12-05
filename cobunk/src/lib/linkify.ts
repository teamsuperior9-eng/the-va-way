// Web addresses in a message, so the Message center and the Email inbox can show them as links.
// Text only: nothing here is turned into HTML. Only http(s):// and www. addresses become links.

export type Piece = { text: string; href?: string };

/** A web address: http(s):// or www., up to a space or bracket, not counting a full stop or comma at the end. */
const WEB_ADDRESS = /\b(?:https?:\/\/|www\.)[^\s<>"'()[\]{}]*[^\s<>"'()[\]{}.,;:!?]/gi;

/** The text cut into plain pieces and web-address pieces (with the address to open). */
export function linkPieces(text: string): Piece[] {
  const out: Piece[] = [];
  let at = 0;
  for (const m of text.matchAll(WEB_ADDRESS)) {
    const i = m.index ?? 0;
    if (i > at) out.push({ text: text.slice(at, i) });
    out.push({ text: m[0], href: /^www\./i.test(m[0]) ? `https://${m[0]}` : m[0] });
    at = i + m[0].length;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}

/** A long address shortened for reading: no https://, and at most 60 characters. The link still opens the whole one. */
export function shortAddress(href: string, max = 60): string {
  const s = href.replace(/^https?:\/\//i, "").replace(/\/$/, "");
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}
