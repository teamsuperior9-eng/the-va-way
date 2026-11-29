"use client";

// The signing page for a document with fields (like Cycle Leads' recipient signing page), made for
// a phone first: the pages to read, and a sheet along the bottom that takes the signer through
// their fields one at a time (big buttons, "Next"), then the consent box and Finish. A typed or
// drawn signature is adopted once. Earlier signers' answers show in place. Once everyone has
// signed, their copy link (?copy=…) opens the signed PDF.

import { useEffect, useMemo, useRef, useState } from "react";
import { cloudEnabled } from "@/lib/cloud/firebase";
import { fileUrl } from "@/lib/files";
import { declineRequest, signWithFields, watchSignRequest } from "@/lib/signing-store";
import { fingerprint, type SignRequest } from "@/lib/signing";
import { autoFilled, initialsOf, plainBrand, myFields, signedText, signingProblems, valueProblem, valuesToSave } from "@/lib/esign";
import { sha256Bytes, signedDay, signingPdfPath } from "@/lib/esign-pdf";
import { ROLE_LABEL, type DocField, type DocSigner } from "@/lib/esign-types";
import { DocPage, PAGE_PRINT_CSS } from "./DocPage";
import { FieldValue, PagesView, usePageBgs } from "./DocPages";
import { Modal } from "./Modal";
import { SignatureDialog, type Adopted } from "./SignaturePad";
import { PaperArt, SealArt } from "./DocArt";

function when(iso: string) {
  return new Date(iso).toLocaleString("en-US", { month: "long", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" });
}

const KEY_RE = /^[A-Za-z0-9]{32,64}$/;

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

/** The signed PDF, from the signer's copy link. */
function CopyDownload({ req, copy }: { req: SignRequest; copy: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sha, setSha] = useState<string | null>(null);
  const get = async () => {
    setBusy(true);
    setError(null);
    try {
      const url = await fileUrl(cloudEnabled ? "cloud" : "local", signingPdfPath(req.orgId, copy));
      const buf = await (await fetch(url)).arrayBuffer();
      setSha(await sha256Bytes(buf));
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([buf], { type: "application/pdf" }));
      a.download = `${req.title} (signed).pdf`;
      a.click();
    } catch {
      setError(`The signed copy couldn't be opened. Ask ${req.orgName} to send it again.`);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-1.5">
      <button className="btn pri sg-big" disabled={busy} onClick={get}>{busy ? "Opening…" : "Download the signed copy (PDF)"}</button>
      {sha ? <p className="faint break-all text-[11.5px]">This file&apos;s SHA-256: {sha}</p> : null}
      {error ? <p role="alert" className="text-[13px] font-semibold text-[#b42318]">{error}</p> : null}
    </div>
  );
}

export function EsignSign({ req, viewer, copy, next }: { req: SignRequest; viewer: "signer" | "team"; copy?: string; next?: React.ReactNode }) {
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
  const { bgs, error } = usePageBgs(req.body, req.pages ?? 1, pdf, { brand: req.brand ?? plainBrand(req.orgName), title: req.title, roles: req.roles, pdfLetterhead: req.pdfLetterhead, noLetterhead: req.noLetterhead });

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
    <header className="sg-head">
      <span className="muted text-[12.5px] font-semibold uppercase tracking-[0.08em]">{req.orgName}</span>
      <h1>{req.title}</h1>
      <p className="muted text-[14px]">{req.signerName ? `For ${req.signerName}` : ""}{req.role ? ` · ${ROLE_LABEL[req.role]}` : ""}{req.of && req.of > 1 ? ` · signer ${req.step} of ${req.of}` : ""}</p>
    </header>
  );

  if (error) return <>{header}<p role="alert" className="card text-[14px] font-semibold text-[#b42318]">{error}</p></>;
  if (!bgs) return <>{header}<p className="card muted text-center text-[14px]" role="status">Opening the document…</p></>;

  const done = req.signedAt || req.declinedAt || viewer === "team";
  if (done) {
    const last = !req.of || req.step === req.of;
    return (
      <article className="flex flex-col gap-4">
        <style>{PAGE_PRINT_CSS}</style>
        {header}
        {req.signedAt && viewer === "signer" ? (
          <section className="card sg-done print:hidden" aria-label="Signed">
            <SealArt size={72} />
            <h2 className="text-[22px]">{copy ? "Everyone has signed" : "You signed it"}</h2>
            <p className="muted text-[14px]">{copy ? "Here's your signed copy, with the record of who signed and when." : `Thank you${req.signedName ? `, ${req.signedName.split(" ")[0]}` : ""}. ${req.orgName} can see it now.`}</p>
            <ol className="sg-next" aria-label="What happens next">
              <li className="done"><span>✓</span>Signed by you</li>
              {!last ? <li className={copy ? "done" : ""}><span>{copy ? "✓" : "2"}</span>The others sign</li> : null}
              <li className={copy ? "done" : ""}><span>{copy ? "✓" : last ? "2" : "3"}</span>Everyone gets the signed copy by email</li>
            </ol>
            {copy && KEY_RE.test(copy) ? <CopyDownload req={req} copy={copy} /> : null}
            {next}
          </section>
        ) : null}
        {req.declinedAt ? <p className="card text-[14px]"><b>Declined</b> {when(req.declinedAt)}{req.declineReason ? `: “${req.declineReason}”` : ""}. {req.orgName} has been told.</p> : null}
        {viewer === "team" && !req.signedAt && !req.declinedAt ? <p className="card muted text-[14px]">Not signed yet.{req.openedAt ? ` Opened ${when(req.openedAt)}.` : " Not opened yet."}</p> : null}
        <PagesView bgs={bgs} fields={fields} signers={signers} />
        {req.signedAt ? (
          <section className="card flex flex-col gap-2 print:break-inside-avoid" aria-label="Signature record">
            <p className="text-[14px]">Signed electronically by <b>{req.signedName}</b> on {when(req.signedAt)}, using a {req.method === "drawn" ? "drawn" : "typed"} signature.</p>
            <p className="faint break-all text-[11.5px]">Document fingerprint (SHA-256): {req.hash}{req.pdfHash ? ` · PDF file: ${req.pdfHash}` : ""}{matches === false ? " · does not match this text" : matches ? " · matches this text" : ""}</p>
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
        <section className="card flex flex-col items-center gap-2 text-center" role="status">
          <PaperArt size={40} />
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
  const steps = useMemo(() => mine.filter((f) => !autoFilled(f)), [mine]);
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(mine.filter((f) => f.value).map((f) => [f.id, f.value!])));
  const [adopted, setAdopted] = useState<Adopted | null>(null);
  const [picking, setPicking] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");
  // Where the signer is: -1 before they start, then each of their fields, then Finish.
  const [at, setAt] = useState(-1);
  const [tried, setTried] = useState(false);
  const refs = useRef<Record<string, HTMLElement | null>>({});
  const allow = req.sigTypes?.length ? req.sigTypes : ["typed" as const];
  const consent = req.consent !== false;

  const answers = { name: adopted?.name ?? "", values, method: adopted?.method ?? "typed", signature: adopted?.signature, initials: adopted?.initials, agreed };
  const needsSig = mine.some((f) => f.type === "signature" || f.type === "initials");
  const problems = [...(needsSig && !adopted ? ["Adopt your signature."] : []), ...signingProblems(fields, req.role, { ...answers, name: adopted?.name ?? req.signerName }, consent)];
  const required = mine.filter((f) => f.required && !autoFilled(f));
  const isSig = (f: DocField) => f.type === "signature" || f.type === "initials";
  const ok = (f: DocField) => (isSig(f) ? !!adopted || !f.required : !valueProblem(f, values[f.id]));
  const filled = required.filter(ok).length;
  const cur = at >= 0 && at < steps.length ? steps[at] : undefined;
  const finishing = at >= steps.length;

  // The field being filled in is scrolled into view on the page and outlined.
  useEffect(() => {
    if (cur) refs.current[cur.id]?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [cur]);

  const go = (i: number) => { setTried(false); setError(null); setAt(Math.max(0, Math.min(steps.length, i))); };
  const forward = () => {
    if (cur && !ok(cur)) return setTried(true);
    go(at + 1);
  };

  const finish = async () => {
    if (problems.length) {
      // Back to the first field that still needs something.
      const i = steps.findIndex((f) => f.required && !ok(f));
      if (i >= 0) { go(i); setTried(true); }
      return setError(problems[0]);
    }
    setBusy(true);
    setError(null);
    try {
      const a = { ...answers, name: adopted?.name ?? req.signerName };
      await signWithFields(req.token, { name: a.name, values: valuesToSave(fields, req.role, a), method: a.method, signature: a.method === "drawn" ? a.signature : undefined });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setError("That didn't go through. Check your connection and try again. If it keeps failing, the link may have expired.");
    } finally {
      setBusy(false);
    }
  };

  const set = (f: DocField, x: string) => setValues((o) => ({ ...o, [f.id]: x }));
  const input = "h-full w-full rounded-[0.4cqw] border-[0.15cqw] bg-[#fffbea] px-[0.5cqw] text-inherit outline-none focus:border-[var(--acc)] focus:bg-white";
  const render = (f: DocField) => {
    if (f.role !== req.role) return <FieldValue f={f} signers={others} />;
    const v = values[f.id] ?? "";
    const bad = f.required && !autoFilled(f) && !ok(f);
    const border = bad ? "border-[#e0b43a]" : "border-[#9fb5ad]";
    const reg = (el: HTMLElement | null) => { refs.current[f.id] = el; };
    const locked = f.prefill === "locked" && !!f.value;
    const i = steps.indexOf(f);
    const pick = () => { if (i >= 0) go(i); };
    const wrap = (el: React.ReactNode) => <div className={`h-full w-full ${cur?.id === f.id ? "sg-cur" : ""}`} onFocusCapture={pick}>{el}</div>;
    if (isSig(f)) {
      return wrap(
        <button ref={reg} type="button" className={`${input} ${border} flex items-center overflow-hidden`} onClick={() => { pick(); setPicking(true); }} aria-label={adopted ? `${f.label}: signed` : `${f.label}: tap to sign`}>
          {!adopted ? <span className="font-semibold text-[#8a6d1a]">{f.type === "signature" ? "Sign here" : "Initial"}</span>
            // eslint-disable-next-line @next/next/no-img-element
            : adopted.method === "drawn" && adopted.signature && f.type === "signature" ? <img src={adopted.signature} alt="Your signature" className="h-full w-auto object-contain" />
            : <span className="font-[cursive]" style={{ fontSize: f.type === "signature" ? "2.4cqw" : undefined }}>{f.type === "signature" ? adopted.name : adopted.initials || initialsOf(adopted.name)}</span>}
        </button>,
      );
    }
    if (f.type === "date_signed") return <div className="flex h-full items-center px-[0.5cqw] text-[#5d6c70]">{signedDay(new Date().toISOString())}</div>;
    if (f.type === "checkbox") return wrap(
      // What they're ticking is in the document's text beside the box; the label names it for screen readers.
      <input ref={reg} type="checkbox" aria-label={f.label} title={f.label} className="block h-full w-full accent-[var(--acc)]" checked={v === "yes"} onChange={(e) => set(f, e.target.checked ? "yes" : "")} />,
    );
    if (f.type === "dropdown") return wrap(<select ref={reg} aria-label={f.label} className={`${input} ${border}`} value={v} onChange={(e) => set(f, e.target.value)}><option value="">{f.label}</option>{(f.options ?? []).map((o) => <option key={o}>{o}</option>)}</select>);
    if (f.type === "long_text") return wrap(<textarea ref={reg} aria-label={f.label} placeholder={f.label} className={`${input} ${border} resize-none`} value={v} maxLength={2000} readOnly={locked} onChange={(e) => set(f, e.target.value)} />);
    return wrap(<input ref={reg} aria-label={f.label} placeholder={f.label} className={`${input} ${border}`} type={f.type === "date" ? "date" : f.type === "email" ? "email" : f.type === "phone" ? "tel" : "text"} value={v} maxLength={2000} readOnly={locked} onChange={(e) => set(f, e.target.value)} />);
  };

  return (
    <article className="sg-room flex flex-col gap-4">
      {header}
      <ol className="sg-track" aria-label="Your steps">
        <li className="done"><span>1</span>Read it</li>
        <li className={at >= 0 && !finishing ? "now" : finishing ? "done" : ""}><span>2</span>Fill in {steps.length}</li>
        <li className={finishing ? "now" : ""}><span>3</span>Sign</li>
      </ol>
      {matches === false ? <p role="alert" className="card text-[13.5px] font-semibold text-[#b42318]">This document doesn&apos;t match what was sent. Don&apos;t sign it: ask {req.orgName} for a new link.</p> : null}
      {bgs.map((bg, i) => <DocPage key={i} n={i + 1} bg={bg} fields={fields.filter((f) => f.page === i + 1)} mode="fill" renderField={render} />)}

      <section className="sg-sheet print:hidden" aria-label="Fill in and sign" aria-live="polite">
        <div className="sg-bar" aria-hidden="true"><span style={{ width: `${steps.length ? (Math.max(0, Math.min(at, steps.length)) / steps.length) * 100 : 100}%` }} /></div>
        {at < 0 ? (
          <div className="sg-body">
            <p className="text-[15px]"><b>{steps.length ? `${steps.length} ${steps.length === 1 ? "thing" : "things"} to fill in` : "Nothing to fill in"}</b>, then you sign. Read the document first; you can scroll it any time.</p>
            <div className="sg-row">
              <button className="btn ghost sg-big" onClick={() => setDeclining(true)}>Decline</button>
              <button className="btn pri sg-big flex-1" onClick={() => go(steps.length ? 0 : 1)}>{steps.length ? "Start" : "Go to sign"}</button>
            </div>
          </div>
        ) : cur ? (
          <div className="sg-body">
            <p className="faint text-[12.5px] font-semibold">{at + 1} of {steps.length} · {filled} of {required.length} required done</p>
            <label className="sg-label" htmlFor={`sg-${cur.id}`}>{cur.label}{!cur.required ? <span className="faint font-normal"> (optional)</span> : null}</label>
            <SheetControl f={cur} value={values[cur.id] ?? ""} onChange={(x) => set(cur, x)} adopted={adopted} onSign={() => setPicking(true)} />
            {tried && !ok(cur) ? <p role="alert" className="text-[13px] font-semibold text-[#b42318]">{isSig(cur) ? "Tap to sign first." : valueProblem(cur, values[cur.id])}</p> : null}
            <div className="sg-row">
              <button className="btn sg-big" onClick={() => go(at - 1)} disabled={at === 0}>Back</button>
              <button className="btn pri sg-big flex-1" onClick={forward}>{at === steps.length - 1 ? "Next: sign" : "Next"}</button>
            </div>
          </div>
        ) : (
          <div className="sg-body">
            {consent ? (
              <label className="sg-agree">
                <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
                <span>I&apos;ve read this document and agree to sign it electronically. My electronic signature counts the same as signing on paper. I can ask {req.orgName} for a paper copy at any time.</span>
              </label>
            ) : null}
            {!adopted && needsSig ? <button className="btn sg-big" onClick={() => setPicking(true)}>Adopt your signature</button> : null}
            {error ? <p role="alert" className="text-[13.5px] font-semibold text-[#b42318]">{error}</p> : null}
            <div className="sg-row">
              {steps.length ? <button className="btn sg-big" onClick={() => go(steps.length - 1)}>Back</button> : null}
              <button className="btn pri sg-big flex-1" disabled={busy || matches === false} onClick={finish}>{busy ? "Signing…" : "Finish and sign"}</button>
            </div>
            <p className="faint text-[12px]">{problems.length ? `Still to do: ${problems.join(" ")}` : "Signing saves your answers, your signature and the time with this exact document."}</p>
          </div>
        )}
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

/** The current field, big enough for a thumb: a text box, a list of choices, a tick, or "Tap to sign". */
function SheetControl({ f, value, onChange, adopted, onSign }: { f: DocField; value: string; onChange: (v: string) => void; adopted: Adopted | null; onSign: () => void }) {
  const id = `sg-${f.id}`;
  const locked = f.prefill === "locked" && !!f.value;
  if (f.type === "signature" || f.type === "initials") {
    return (
      <button id={id} type="button" className={`sg-sign ${adopted ? "on" : ""}`} onClick={onSign}>
        {!adopted ? <span>Tap to {f.type === "signature" ? "sign" : "add your initials"}</span>
          // eslint-disable-next-line @next/next/no-img-element
          : adopted.method === "drawn" && adopted.signature && f.type === "signature" ? <img src={adopted.signature} alt="Your signature" className="h-[52px] w-auto object-contain" />
          : <span className="font-[cursive] text-[26px]">{f.type === "signature" ? adopted.name : adopted.initials || initialsOf(adopted.name)}</span>}
        {adopted ? <span className="faint text-[12px]">Tap to change</span> : null}
      </button>
    );
  }
  if (f.type === "checkbox") {
    return (
      <button id={id} type="button" role="checkbox" aria-checked={value === "yes"} className={`sg-tick ${value === "yes" ? "on" : ""}`} onClick={() => onChange(value === "yes" ? "" : "yes")}>
        <span className="sg-box" aria-hidden="true">{value === "yes" ? "✓" : ""}</span>{value === "yes" ? "Ticked" : "Tap to tick"}
      </button>
    );
  }
  if (f.type === "dropdown") {
    return (
      <div id={id} role="radiogroup" aria-label={f.label} className="sg-opts">
        {(f.options ?? []).map((o) => <button key={o} type="button" role="radio" aria-checked={value === o} className={value === o ? "on" : ""} onClick={() => onChange(o)}>{o}</button>)}
      </div>
    );
  }
  if (f.type === "long_text") return <textarea id={id} className="sg-input min-h-[96px]" value={value} maxLength={2000} readOnly={locked} onChange={(e) => onChange(e.target.value)} />;
  return (
    <input id={id} className="sg-input" value={value} maxLength={2000} readOnly={locked}
      type={f.type === "date" ? "date" : f.type === "email" ? "email" : f.type === "phone" ? "tel" : "text"}
      inputMode={f.type === "phone" ? "tel" : f.type === "email" ? "email" : undefined}
      autoComplete={f.type === "full_name" ? "name" : f.type === "email" ? "email" : f.type === "phone" ? "tel" : "off"}
      onChange={(e) => onChange(e.target.value)} />
  );
}
