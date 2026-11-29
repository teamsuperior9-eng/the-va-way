"use client";

import { useEffect, useRef, useState } from "react";
import { markOpened, signRequest, watchSignRequest } from "@/lib/signing-store";
import { fingerprint, signatureProblem, type SignRequest } from "@/lib/signing";
import { EsignSign } from "@/components/documents/EsignSign";

function when(iso: string) {
  return new Date(iso).toLocaleString("en-US", { month: "long", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" });
}

/**
 * One document to read and sign, or its signed copy. Used by the private signing link (/sign/…)
 * and inside the member app. `viewer` = "team" shows it without counting as opened.
 */
export function SignDocument({ token, viewer = "signer", compact = false, copy, next }: { token: string; viewer?: "signer" | "team"; compact?: boolean; copy?: string; next?: React.ReactNode }) {
  const [req, setReq] = useState<SignRequest | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [matches, setMatches] = useState<boolean | null>(null);
  const opened = useRef(false);

  useEffect(() => watchSignRequest(token, setReq, () => setError("This document couldn't be opened. Check your connection and try again.")), [token]);

  useEffect(() => {
    if (!req || viewer !== "signer" || req.openedAt || req.signedAt || opened.current) return;
    opened.current = true;
    markOpened(token).catch(() => {});
  }, [req, token, viewer]);

  // Checks the text against the fingerprint saved when it was sent.
  useEffect(() => {
    if (!req) return;
    let live = true;
    fingerprint(req.body).then((h) => { if (live) setMatches(h === req.hash); }).catch(() => {});
    return () => { live = false; };
  }, [req]);

  if (error) return <p role="alert" className="card text-[14px] font-semibold text-[#b42318]">{error}</p>;
  if (req === undefined) return <p className="card muted text-center text-[14px]" role="status">Opening the document…</p>;
  if (req === null) {
    return (
      <section className="card flex flex-col gap-2 text-center">
        <h2>This link isn&apos;t working</h2>
        <p className="muted text-[14px]">It may have been withdrawn or replaced. Ask whoever sent it for a new link.</p>
      </section>
    );
  }

  // Documents with fields (and uploaded PDFs) have their own signing page.
  if (req.fields) return <EsignSign req={req} viewer={viewer} copy={copy} next={next} />;

  const problem = signatureProblem(name, agreed);
  const sign = async () => {
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      await signRequest(token, name);
    } catch {
      setError("That didn't go through. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className="flex flex-col gap-4">
      <header className={compact ? "" : "text-center"}>
        <span className="muted text-[13px] font-semibold uppercase tracking-[0.08em]">{req.orgName}</span>
        <h1 className={compact ? "text-[20px]" : "text-[26px]"}>{req.title}</h1>
        {req.signerName ? <p className="muted text-[14px]">For {req.signerName}</p> : null}
      </header>

      <section className="card whitespace-pre-wrap break-words text-[14.5px] leading-[1.65]" aria-label="The document">{req.body}</section>

      {req.signedAt ? (
        <section className="card flex flex-col gap-3" aria-label="Signatures">
          <div>
            <span className="muted text-[12.5px]">Signed electronically by</span>
            <p className="font-[cursive] text-[24px] leading-tight">{req.signedName}</p>
            <span className="muted text-[13px]">{when(req.signedAt)}</span>
          </div>
          {req.both ? (
            req.teamSignedAt ? (
              <div className="border-t border-[var(--line)] pt-3">
                <span className="muted text-[12.5px]">Signed for {req.orgName} by</span>
                <p className="font-[cursive] text-[24px] leading-tight">{req.teamName}</p>
                <span className="muted text-[13px]">{when(req.teamSignedAt)}</span>
              </div>
            ) : <p className="chip y self-start">Waiting for {req.orgName} to sign</p>
          ) : null}
          <p className="faint break-all text-[11.5px]">Document fingerprint (SHA-256): {req.hash}{matches === false ? " · does not match this text" : ""}</p>
          <button className="btn sm self-start print:hidden" onClick={() => window.print()}>Print or save as PDF</button>
        </section>
      ) : viewer === "team" ? (
        <p className="card muted text-[14px]">Not signed yet.{req.openedAt ? ` Opened ${when(req.openedAt)}.` : " Not opened yet."}</p>
      ) : (
        <section className="card flex flex-col gap-3 print:hidden" aria-label="Sign">
          <h2 className="text-[18px]">Sign</h2>
          {matches === false ? <p role="alert" className="text-[13.5px] font-semibold text-[#b42318]">This text doesn&apos;t match what was sent. Don&apos;t sign it: ask {req.orgName} for a new link.</p> : null}
          <label className="flex items-start gap-2 text-[14px]">
            <input type="checkbox" className="mt-0.5 h-5 w-5 flex-none accent-[var(--acc)]" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
            <span>I&apos;ve read this document and agree to sign it electronically. My typed name is my signature and counts the same as signing on paper. I can ask {req.orgName} for a paper copy at any time.</span>
          </label>
          <label className="field">
            Your full name
            <input className="input font-[cursive] text-[20px]" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={100} placeholder={req.signerName || "First Last"} />
          </label>
          {error ? <p role="alert" className="text-[13.5px] font-semibold text-[#b42318]">{error}</p> : null}
          <button className="btn pri" disabled={busy || !!problem || matches === false} onClick={sign}>{busy ? "Signing…" : "Sign"}</button>
          <p className="faint text-[12.5px]">Signing saves your name and the time with this exact text. You&apos;ll be able to print a copy right after.</p>
        </section>
      )}
    </article>
  );
}
