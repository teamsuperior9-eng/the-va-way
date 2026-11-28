"use client";

// The signing page for a document with fields (like Cycle Leads' recipient signing page): the
// pages with this signer's fields to fill in, in order; a typed or drawn signature adopted once;
// the consent box; Finish or Decline. Earlier signers' answers show in place.

import { useEffect, useMemo, useRef, useState } from "react";
import { cloudEnabled } from "@/lib/cloud/firebase";
import { fileUrl } from "@/lib/files";
import { declineRequest, signWithFields, watchSignRequest } from "@/lib/signing-store";
import { fingerprint, type SignRequest } from "@/lib/signing";
import { autoFilled, initialsOf, plainBrand, myFields, signedText, signingProblems, valueProblem, valuesToSave } from "@/lib/esign";
import { sha256Bytes, signedDay } from "@/lib/esign-pdf";
import { ROLE_LABEL, type DocField, type DocSigner } from "@/lib/esign-types";
import { DocPage, PAGE_PRINT_CSS } from "./DocPage";
import { FieldValue, PagesView, usePageBgs } from "./DocPages";
import { Modal } from "./Modal";
import { SignatureDialog, type Adopted } from "./SignaturePad";

function when(iso: string) {
  return new Date(iso).toLocaleString("en-US", { month: "long", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" });
}

/** The requests before this one when signing in order (watched, so "waiting" clears by itself). */
function useChain(req: SignRequest) {
  const [chain, setChain] = useState<Record<string, SignRequest | null>>({});
  const tokens: string[] = [];
  let next = req.after;
  while (next && tokens.length < 10 && !tokens.includes(next)) {
    tokens.push(next);
    next = chain[next]?.after;
  }
  const key = tokens.join(",");
  useEffect(() => {
    if (!key) return;
    const offs = key.split(",").map((t) => watchSignRequest(t, (r) => setChain((c) => ({ ...c, [t]: r })), () => setChain((c) => ({ ...c, [t]: null }))));
    return () => offs.forEach((o) => o());
  }, [key]);
  return tokens.map((t) => chain[t]);
}

const asSigner = (r: SignRequest): DocSigner => ({
  id: r.token, role: r.role ?? "member", name: r.signerName, order: r.step ?? 1, token: r.token,
  status: r.signedAt ? "signed" : r.declinedAt ? "declined" : r.openedAt ? "opened" : "sent",
  signedAt: r.signedAt, signedName: r.signedName, method: r.method, signature: r.signature, values: r.values,
});

export function EsignSign({ req, viewer }: { req: SignRequest; viewer: "signer" | "team" }) {
  const fields = useMemo(() => req.fields ?? [], [req.fields]);
  const chain = useChain(req);
  const [matches, setMatches] = useState<boolean | null>(null);
  // When the page opened: enough to say a link has expired (the signing rules check it again on save).
  const [openedAt] = useState(() => Date.now());
  const pdf = useMemo(() => (req.pdfPath ? {
    key: `sign:${req.pdfPath}`,
    load: async () => {
      const buf = await (await fetch(await fileUrl(cloudEnabled ? "cloud" : "local", req.pdfPath!))).arrayBuffer();
      if (req.pdfHash && (await sha256Bytes(buf)) !== req.pdfHash) throw new Error("This PDF doesn't match the one that was sent. Don't sign it: ask the sender for a new link.");
      return buf;
    },
  } : null), [req.pdfPath, req.pdfHash]);
  const { bgs, error } = usePageBgs(req.body, req.pages ?? 1, pdf, { brand: req.brand ?? plainBrand(req.orgName), title: req.title, roles: req.roles, pdfLetterhead: req.pdfLetterhead });

  useEffect(() => {
    let live = true;
    fingerprint(signedText(req.body, fields, req.pages ?? 1)).then((h) => { if (live) setMatches(h === req.hash); }).catch(() => {});
    return () => { live = false; };
  }, [req.body, req.hash, req.pages, fields]);

  const before = chain.filter(Boolean) as SignRequest[];
  const others = before.map(asSigner);
  const waitingOn = req.after ? chain.find((r) => !r?.signedAt) : undefined;
  const declinedBefore = before.find((r) => r.declinedAt);
  const expired = !!req.expiresAt && openedAt > new Date(req.expiresAt).getTime();
  const signers = [...others, asSigner(req)];

  const header = (
    <header className="text-center">
      <span className="muted text-[13px] font-semibold uppercase tracking-[0.08em]">{req.orgName}</span>
      <h1 className="text-[26px]">{req.title}</h1>
      <p className="muted text-[14px]">{req.signerName ? `For ${req.signerName}` : ""}{req.role ? ` · ${ROLE_LABEL[req.role]}` : ""}{req.of && req.of > 1 ? ` · signer ${req.step} of ${req.of}` : ""}</p>
    </header>
  );

  if (error) return <>{header}<p role="alert" className="card text-[14px] font-semibold text-[#b42318]">{error}</p></>;
  if (!bgs) return <>{header}<p className="card muted text-center text-[14px]" role="status">Opening the document…</p></>;

  const done = req.signedAt || req.declinedAt || viewer === "team";
  if (done) {
    return (
      <article className="flex flex-col gap-4">
        <style>{PAGE_PRINT_CSS}</style>
        {header}
        {req.declinedAt ? <p className="card text-[14px]"><b>Declined</b> {when(req.declinedAt)}{req.declineReason ? `: “${req.declineReason}”` : ""}. {req.orgName} has been told.</p> : null}
        {viewer === "team" && !req.signedAt && !req.declinedAt ? <p className="card muted text-[14px]">Not signed yet.{req.openedAt ? ` Opened ${when(req.openedAt)}.` : " Not opened yet."}</p> : null}
        <PagesView bgs={bgs} fields={fields} signers={signers} />
        {req.signedAt ? (
          <section className="card flex flex-col gap-2 print:break-inside-avoid" aria-label="Signature record">
            <p className="text-[14px]">Signed electronically by <b>{req.signedName}</b> on {when(req.signedAt)}, using a {req.method === "drawn" ? "drawn" : "typed"} signature.</p>
            <p className="faint break-all text-[11.5px]">Document fingerprint (SHA-256): {req.hash}{req.pdfHash ? ` · PDF file: ${req.pdfHash}` : ""}{matches === false ? " · does not match this text" : ""}</p>
            <button className="btn sm self-start print:hidden" onClick={() => window.print()}>Print or save as PDF</button>
          </section>
        ) : null}
      </article>
    );
  }

  if (expired) return <>{header}<section className="card text-center"><h2>This link has expired</h2><p className="muted text-[14px]">Ask {req.orgName} to send you a new one.</p></section></>;
  if (declinedBefore) return <>{header}<section className="card text-center"><h2>This document was declined</h2><p className="muted text-[14px]">{declinedBefore.signerName} declined to sign it, so it can&apos;t be signed. {req.orgName} will be in touch.</p></section></>;
  if (waitingOn !== undefined) {
    return (
      <>{header}
        <section className="card flex flex-col gap-1 text-center" role="status">
          <h2>Waiting for {waitingOn?.signerName ?? "the person before you"} to sign first</h2>
          <p className="muted text-[14px]">This page updates by itself as soon as it&apos;s your turn. You can read the document below.</p>
        </section>
        <PagesView bgs={bgs} fields={fields} signers={signers} />
      </>
    );
  }
  return <Fill req={req} fields={fields} bgs={bgs} others={others} matches={matches} header={header} />;
}

function Fill({ req, fields, bgs, others, matches, header }: { req: SignRequest; fields: DocField[]; bgs: NonNullable<ReturnType<typeof usePageBgs>["bgs"]>; others: DocSigner[]; matches: boolean | null; header: React.ReactNode }) {
  const mine = useMemo(() => myFields(fields, req.role), [fields, req.role]);
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(mine.filter((f) => f.value).map((f) => [f.id, f.value!])));
  const [adopted, setAdopted] = useState<Adopted | null>(null);
  const [picking, setPicking] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");
  const refs = useRef<Record<string, HTMLElement | null>>({});
  const allow = req.sigTypes?.length ? req.sigTypes : ["typed" as const];
  const consent = req.consent !== false;

  const answers = { name: adopted?.name ?? "", values, method: adopted?.method ?? "typed", signature: adopted?.signature, initials: adopted?.initials, agreed };
  const needsSig = mine.some((f) => f.type === "signature" || f.type === "initials");
  const problems = [...(needsSig && !adopted ? ["Adopt your signature."] : []), ...signingProblems(fields, req.role, { ...answers, name: adopted?.name ?? req.signerName }, consent)];
  const required = mine.filter((f) => f.required && !autoFilled(f));
  const filled = required.filter((f) => (f.type === "signature" || f.type === "initials" ? !!adopted : !valueProblem(f, values[f.id]))).length;

  const next = () => {
    const f = required.find((x) => (x.type === "signature" || x.type === "initials" ? !adopted : !!valueProblem(x, values[x.id])));
    const el = f ? refs.current[f.id] : document.getElementById("finish");
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    if (f && (f.type === "signature" || f.type === "initials")) setPicking(true);
    else (el as HTMLElement | null)?.focus?.();
  };

  const finish = async () => {
    if (problems.length) return setError(problems[0]);
    setBusy(true);
    setError(null);
    try {
      const a = { ...answers, name: adopted?.name ?? req.signerName };
      await signWithFields(req.token, { name: a.name, values: valuesToSave(fields, req.role, a), method: a.method, signature: a.method === "drawn" ? a.signature : undefined });
    } catch {
      setError("That didn't go through. Check your connection and try again. If it keeps failing, the link may have expired.");
    } finally {
      setBusy(false);
    }
  };

  const input = "h-full w-full rounded-[0.4cqw] border-[0.15cqw] bg-[#fffbea] px-[0.5cqw] text-inherit outline-none focus:border-[var(--acc)] focus:bg-white";
  const render = (f: DocField) => {
    if (f.role !== req.role) return <FieldValue f={f} signers={others} />;
    const v = values[f.id] ?? "";
    const set = (x: string) => setValues((o) => ({ ...o, [f.id]: x }));
    const bad = f.required && !autoFilled(f) && (f.type === "signature" || f.type === "initials" ? !adopted : !!valueProblem(f, v));
    const border = bad ? "border-[#e0b43a]" : "border-[#9fb5ad]";
    const reg = (el: HTMLElement | null) => { refs.current[f.id] = el; };
    const locked = f.prefill === "locked" && !!f.value;
    if (f.type === "signature" || f.type === "initials") {
      return (
        <button ref={reg} type="button" className={`${input} ${border} flex items-center overflow-hidden`} onClick={() => setPicking(true)} aria-label={adopted ? `${f.label}: signed` : `${f.label}: click to sign`}>
          {!adopted ? <span className="font-semibold text-[#8a6d1a]">{f.type === "signature" ? "Sign here" : "Initial"}</span>
            // eslint-disable-next-line @next/next/no-img-element
            : adopted.method === "drawn" && adopted.signature && f.type === "signature" ? <img src={adopted.signature} alt="Your signature" className="h-full w-auto object-contain" />
            : <span className="font-[cursive]" style={{ fontSize: f.type === "signature" ? "2.4cqw" : undefined }}>{f.type === "signature" ? adopted.name : adopted.initials || initialsOf(adopted.name)}</span>}
        </button>
      );
    }
    if (f.type === "date_signed") return <div className="flex h-full items-center px-[0.5cqw] text-[#5d6c70]">{signedDay(new Date().toISOString())}</div>;
    if (f.type === "checkbox") return (
      // What they're ticking is in the document's text beside the box; the label names it for screen readers.
      <input ref={reg} type="checkbox" aria-label={f.label} title={f.label} className="block h-full w-full accent-[var(--acc)]" checked={v === "yes"} onChange={(e) => set(e.target.checked ? "yes" : "")} />
    );
    if (f.type === "dropdown") return <select ref={reg} aria-label={f.label} className={`${input} ${border}`} value={v} onChange={(e) => set(e.target.value)}><option value="">{f.label}</option>{(f.options ?? []).map((o) => <option key={o}>{o}</option>)}</select>;
    if (f.type === "long_text") return <textarea ref={reg} aria-label={f.label} placeholder={f.label} className={`${input} ${border} resize-none`} value={v} maxLength={2000} readOnly={locked} onChange={(e) => set(e.target.value)} />;
    return <input ref={reg} aria-label={f.label} placeholder={f.label} className={`${input} ${border}`} type={f.type === "date" ? "date" : f.type === "email" ? "email" : f.type === "phone" ? "tel" : "text"} value={v} maxLength={2000} readOnly={locked} onChange={(e) => set(e.target.value)} />;
  };

  return (
    <article className="flex flex-col gap-4">
      {header}
      <div className="card sticky top-2 z-10 flex flex-wrap items-center gap-2 !py-2.5 print:hidden">
        <span className="mr-auto text-[14px]"><b>{filled} of {required.length}</b> required fields done</span>
        <button className="btn sm" onClick={next}>{filled < required.length ? "Next field" : "Go to finish"}</button>
        <button className="btn sm ghost" onClick={() => setDeclining(true)}>Decline</button>
      </div>
      {matches === false ? <p role="alert" className="card text-[13.5px] font-semibold text-[#b42318]">This document doesn&apos;t match what was sent. Don&apos;t sign it: ask {req.orgName} for a new link.</p> : null}
      {bgs.map((bg, i) => <DocPage key={i} n={i + 1} bg={bg} fields={fields.filter((f) => f.page === i + 1)} mode="fill" renderField={render} />)}
      <section id="finish" tabIndex={-1} className="card flex flex-col gap-3 print:hidden" aria-label="Finish signing">
        <h2 className="text-[18px]">Finish</h2>
        {consent ? (
          <label className="flex items-start gap-2 text-[14px]">
            <input type="checkbox" className="mt-0.5 h-5 w-5 flex-none accent-[var(--acc)]" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
            <span>I&apos;ve read this document and agree to sign it electronically. My electronic signature counts the same as signing on paper. I can ask {req.orgName} for a paper copy at any time.</span>
          </label>
        ) : null}
        {!adopted && needsSig ? <button className="btn self-start" onClick={() => setPicking(true)}>Adopt your signature</button> : null}
        {error ? <p role="alert" className="text-[13.5px] font-semibold text-[#b42318]">{error}</p> : null}
        <button className="btn pri" disabled={busy || matches === false || !!problems.length} onClick={finish}>{busy ? "Signing…" : "Finish and sign"}</button>
        {problems.length ? <p className="faint text-[12.5px]">Still to do: {problems.join(" ")}</p> : <p className="faint text-[12.5px]">Signing saves your answers, your signature and the time with this exact document.</p>}
      </section>
      {picking ? <SignatureDialog allow={allow} initial={adopted ?? { method: allow[0], name: req.signerName, initials: initialsOf(req.signerName) }} onClose={() => setPicking(false)} onAdopt={(a) => { setAdopted(a); setPicking(false); }} /> : null}
      {declining ? (
        <Modal title="Decline to sign" onClose={() => setDeclining(false)} footer={<>
          <button className="btn" onClick={() => setDeclining(false)}>Go back</button>
          <button className="btn danger" disabled={busy} onClick={async () => {
            setBusy(true);
            try { await declineRequest(req.token, reason); setDeclining(false); } catch { setError("That didn't go through. Try again."); } finally { setBusy(false); }
          }}>Decline</button>
        </>}>
          <p className="text-[14px]">{req.orgName} will see that you declined. You won&apos;t be able to sign this link afterwards.</p>
          <label className="field">Why (optional)<textarea className="textarea" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} /></label>
        </Modal>
      ) : null}
    </article>
  );
}
