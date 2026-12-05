import { linkPieces, shortAddress } from "@/lib/linkify";

/** A message's text with its web addresses as links that open in a new tab. */
export function Linkify({ text }: { text: string }) {
  return (
    <>
      {linkPieces(text).map((p, i) =>
        p.href ? (
          <a
            key={i}
            href={p.href}
            target="_blank"
            rel="noopener noreferrer nofollow"
            title={p.href}
            className="font-semibold text-[var(--acc-ink)] underline underline-offset-2 [overflow-wrap:anywhere]"
          >
            {shortAddress(p.href)}
          </a>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </>
  );
}
