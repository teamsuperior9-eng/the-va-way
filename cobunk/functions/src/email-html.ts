// The HTML part sent alongside every email's plain text, so web addresses in it are real links in
// every mail app (some, like Outlook and Apple Mail, don't link a plain-text address on their own).
// Built from the text only: everything is escaped, and only http(s) and www. addresses become links.

/** A web address: http(s):// or www., up to a space or bracket, not counting a full stop or comma at the end. */
export const WEB_ADDRESS = /\b(?:https?:\/\/|www\.)[^\s<>"'()[\]{}]*[^\s<>"'()[\]{}.,;:!?]/gi;

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** The text as HTML: escaped, its web addresses linked, its line breaks kept. */
export function textToHtml(text: string): string {
  let out = "";
  let at = 0;
  for (const m of text.matchAll(WEB_ADDRESS)) {
    const i = m.index ?? 0;
    const shown = m[0];
    const href = /^www\./i.test(shown) ? `https://${shown}` : shown;
    out += esc(text.slice(at, i)) + `<a href="${esc(href)}" style="color:#1d4634">${esc(shown)}</a>`;
    at = i + shown.length;
  }
  out += esc(text.slice(at));
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#17251d">${out.replace(/\r\n?/g, "\n").replace(/\n/g, "<br>\n")}</div>`;
}
