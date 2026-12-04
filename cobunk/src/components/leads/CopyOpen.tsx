"use client";

// Copy a message and open the listing (or post) it goes to, in a new tab, then ask "Sent it?".
// CoBunk never sends it: you paste it into the site's message box and send it there. Saying yes
// logs it on the lead (it counts in today's owners reached) and starts the follow-ups.

import { useState } from "react";

export function CopyOpen({ text, url, where = "the listing", disabled, onSent, onCopied }: {
  text: string;
  url?: string;
  /** "the listing", "the post"… */
  where?: string;
  disabled?: boolean;
  onSent: () => void;
  onCopied?: (m: string) => void;
}) {
  const [asked, setAsked] = useState(false);
  const copy = () => {
    // Started inside the click, before the new tab takes focus, so the browser allows it.
    navigator.clipboard?.writeText(text).catch(() => undefined);
    setAsked(true);
    onCopied?.(`Copied. Paste it into the message box on ${where} and send it there.`);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {url && !disabled ? (
          <a className="btn pri" href={url} target="_blank" rel="noopener noreferrer" onClick={copy}>Copy and open {where}</a>
        ) : (
          <button type="button" className="btn pri" disabled={disabled} onClick={copy}>Copy it</button>
        )}
        {!url ? <span className="faint text-[12px]">No link saved for {where}, so CoBunk just copies it.</span> : null}
      </div>
      {asked ? (
        <div className="flex flex-wrap items-center gap-2 rounded-[10px] border border-[var(--line)] bg-white p-2.5" role="group" aria-label="Did you send it?">
          <b className="text-[13.5px]">Sent it?</b>
          <button type="button" className="btn sm pri" onClick={() => { setAsked(false); onSent(); }}>Yes, log it</button>
          <button type="button" className="btn sm ghost" onClick={() => setAsked(false)}>Not yet</button>
        </div>
      ) : null}
    </div>
  );
}
