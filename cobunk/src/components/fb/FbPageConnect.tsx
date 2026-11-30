"use client";

// Settings › Integrations › Facebook Page: an owner connects the company's own business Page through Meta.
// The Page's token stays on CoBunk's server (functions/src/facebook.ts); this panel only shows the Page's name.

import Link from "next/link";
import { useEffect, useState } from "react";
import { useFbPage } from "@/lib/fb-page";

const META = {
  review: "https://developers.facebook.com/docs/app-review",
  permissions: "https://developers.facebook.com/docs/permissions",
  pagesApi: "https://developers.facebook.com/docs/pages-api/posts",
  verify: "https://developers.facebook.com/docs/development/release/business-verification",
};

export function FbPageConnect() {
  const { status, mode, connect, pick, disconnect, role } = useFbPage();
  const owner = mode === "local" || role === "owner";
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);

  // Back from Meta: ?facebook=connected | pick | error&why=…
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const r = q.get("facebook");
    if (!r) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNote(r === "connected" ? { text: "Connected. Posts from Post on Facebook can go on your Page now." } : r === "pick" ? { text: "You manage more than one Page. Pick the company's below." } : { text: q.get("why") || "Facebook didn't finish the sign-in. Try again.", bad: true });
  }, []);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setNote(null);
    try { await fn(); } catch (e) { setNote({ text: (e as Error).message, bad: true }); } finally { setBusy(false); }
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="muted max-w-[75ch] text-[13.5px]">
        Connect your company&apos;s <b>business Page</b>. CoBunk writes room posts from your real open rooms, checks the wording for fair housing, and posts on the Page only when someone on your team presses Post.
        CoBunk asks Meta only for permission to see your Pages and post on them. The Page&apos;s key stays on CoBunk&apos;s server and never reaches this browser.
      </p>

      {status === undefined ? <p className="muted text-[13.5px]">Checking…</p> : status.connected ? (
        <div className="flex flex-wrap items-center gap-3 rounded-[14px] border border-[#bfe6d4] bg-[var(--mint)] p-3.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-[#1877f2] text-[15px] font-black text-white" aria-hidden>f</span>
          <div className="min-w-0 flex-1">
            <div className="text-[14px] font-bold">{status.pageName ?? "Your Page"}</div>
            <div className="muted text-[12.5px]">{status.test ? (mode === "local" ? "Sample Page: posts are recorded here, nothing goes to Facebook." : "Test Page (emulator): nothing goes to Facebook.") : `Connected${status.connectedBy ? ` by ${status.connectedBy}` : ""}.`}</div>
          </div>
          <Link className="btn sm pri" href="/members/listings">Post on Facebook ›</Link>
          {owner ? <button className="btn sm ghost" disabled={busy} onClick={() => run(disconnect)}>Disconnect</button> : null}
        </div>
      ) : status.choose?.length ? (
        <div className="flex flex-col gap-2">
          <b className="text-[14px]">Which Page is the company&apos;s?</b>
          <ul className="flex flex-col gap-2">
            {status.choose.map((p) => (
              <li key={p.id} className="flex items-center gap-3 rounded-[12px] border border-[var(--line)] bg-white p-3">
                <span className="flex-1 text-[14px] font-semibold">{p.name}</span>
                <button className="btn sm pri" disabled={busy || !owner} onClick={() => run(() => pick(p.id))}>Use this Page</button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <button className="btn pri" disabled={busy || !owner} onClick={() => run(connect)}>{busy ? "Opening Facebook…" : "Connect your Facebook Page"}</button>
          {!owner ? <span className="faint text-[12.5px]">An owner connects the Page.</span> : null}
        </div>
      )}
      {note ? <p role="status" className={`rounded-[12px] border px-3 py-2 text-[13px] font-semibold ${note.bad ? "border-[#f3c9c4] bg-[#fdf1ef] text-[#9b2c1f]" : "border-[#c9dcf3] bg-[var(--blue-l)] text-[var(--blue-ink)]"}`}>{note.text}</p> : null}

      <details className="rounded-[14px] border border-[var(--line)] bg-[#f7f9f8] p-3.5 text-[13px]">
        <summary className="cursor-pointer font-bold">Groups and Marketplace, and what Meta needs first</summary>
        <ul className="muted mt-2 flex list-disc flex-col gap-1.5 pl-5">
          <li>Facebook turned off posting to groups for every app in 2024, and Marketplace has no way for an app to list a room. For those, the CoBunk helper (a browser extension) fills in the post and you press Post or Publish yourself. That&apos;s on <Link className="underline" href="/members/listings">Post on Facebook</Link>.</li>
          <li>The Page connection uses Meta&apos;s <a className="underline" href={META.pagesApi} target="_blank" rel="noreferrer">Pages API</a> with the <a className="underline" href={META.permissions} target="_blank" rel="noreferrer">pages_manage_posts</a> permission. Before companies outside yours can connect, CoBunk&apos;s Meta app needs <a className="underline" href={META.review} target="_blank" rel="noreferrer">App Review</a> and <a className="underline" href={META.verify} target="_blank" rel="noreferrer">Business Verification</a>.</li>
          <li>CoBunk never signs in as you, never posts from your personal profile, and never reads your messages.</li>
        </ul>
      </details>
    </div>
  );
}
