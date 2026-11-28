"use client";

// A company's website contact form, made to sit in an iframe on their own site:
//   <iframe src="https://cobunk.com/form/{orgId}?accent=%231d4634">
// It tells the page around it how tall it is ({ type: "cobunk-form-height", height }), so the
// iframe can grow and shrink with it. Fair housing: it asks only how to get back to someone.

import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useId, useRef, useState } from "react";
import { loadPublicForm, sendWebForm } from "@/lib/web-form-store";
import { FORM_MESSAGES, KINDS, KIND_LABEL, LIMITS, MOVE_IN, formProblem, formTheme, okOrgId, type InquiryKind, type PublicFormDoc, type WebFormInput } from "../../../../../functions/src/webform";

const SMS = "Yes, text me about my inquiry. Msg & data rates may apply. Msg frequency varies. Reply STOP to opt out, HELP for help. Consent isn't a condition of renting.";

/** Posts the form's height to the page around it, now and whenever it changes. */
function useHeightToParent(ref: React.RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el || window.parent === window) return;
    let last = 0;
    const send = () => {
      const style = getComputedStyle(el);
      const height = Math.ceil(el.getBoundingClientRect().height + parseFloat(style.marginTop) + parseFloat(style.marginBottom));
      if (height === last) return;
      last = height;
      window.parent.postMessage({ type: "cobunk-form-height", height }, "*");
    };
    send();
    const ro = new ResizeObserver(send);
    ro.observe(el);
    window.addEventListener("load", send);
    window.addEventListener("resize", send);
    return () => {
      ro.disconnect();
      window.removeEventListener("load", send);
      window.removeEventListener("resize", send);
    };
  }, [ref]);
}

type Fields = Omit<WebFormInput, "orgId" | "elapsed">;
const BLANK: Fields = { kind: "", name: "", email: "", phone: "", moveIn: "", city: "", message: "", textOk: false, website: "" };

function Form({ orgId, form }: { orgId: string; form: PublicFormDoc }) {
  const [f, setF] = useState<Fields>(BLANK);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const started = useRef(0);
  const done = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => { started.current = Date.now(); }, []);
  useEffect(() => { if (sentTo !== null) done.current?.focus(); }, [sentTo]);

  const set = <K extends keyof Fields>(k: K, v: Fields[K]) => { setF((x) => ({ ...x, [k]: v })); setError(""); };
  const kind = f.kind as InquiryKind | "";
  const contactMissing = !!error && error.startsWith("Add an email or a phone");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const input: WebFormInput = {
      ...f, orgId,
      moveIn: kind === "room" ? f.moveIn : "",
      city: kind === "landlord" ? f.city : "",
      elapsed: Date.now() - started.current,
    };
    const problem = formProblem(input);
    if (problem) { setError(problem); return; }
    setBusy(true);
    setError("");
    const r = await sendWebForm(input);
    setBusy(false);
    if (r.ok) setSentTo(f.name.trim().split(/\s+/)[0] ?? "");
    else setError(r.error);
  };

  if (sentTo !== null) {
    return (
      <div className="wf-note" ref={done} tabIndex={-1} role="status" aria-live="polite">
        <h1>Thanks, {sentTo}.</h1>
        <p>We&apos;ll get back to you within one business day.</p>
      </div>
    );
  }

  const legal = form.privacyUrl || form.termsUrl;
  return (
    <>
      <h1>Contact {form.orgName || "us"}</h1>
      <p className="wf-sub">Send us a message and we&apos;ll get back to you within one business day.</p>
      <form onSubmit={submit} noValidate aria-describedby={`${id}-err`}>
        <fieldset>
          <legend>I&apos;m…</legend>
          <div className="wf-kinds">
            {KINDS.map((k) => (
              <label key={k} className="wf-kind">
                <input type="radio" name="kind" value={k} checked={f.kind === k} onChange={() => set("kind", k)} required />
                <span>{KIND_LABEL[k]}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div>
          <label className="wf-label" htmlFor={`${id}-name`}>Name</label>
          <input id={`${id}-name`} type="text" autoComplete="name" maxLength={LIMITS.name} required aria-required="true" value={f.name} onChange={(e) => set("name", e.target.value)} />
        </div>

        <div>
          <div className="wf-row">
            <div>
              <label className="wf-label" htmlFor={`${id}-email`}>Email</label>
              <input id={`${id}-email`} type="email" autoComplete="email" inputMode="email" maxLength={LIMITS.email} aria-invalid={contactMissing || undefined} aria-describedby={`${id}-reach`} value={f.email} onChange={(e) => set("email", e.target.value)} />
            </div>
            <div>
              <label className="wf-label" htmlFor={`${id}-phone`}>Phone</label>
              <input id={`${id}-phone`} type="tel" autoComplete="tel" inputMode="tel" maxLength={LIMITS.phone} aria-invalid={contactMissing || undefined} aria-describedby={`${id}-reach`} value={f.phone} onChange={(e) => set("phone", e.target.value)} />
            </div>
          </div>
          <span className="wf-hint" id={`${id}-reach`}>Add at least one, so we can reach you.</span>
        </div>

        {kind === "room" ? (
          <div>
            <label className="wf-label" htmlFor={`${id}-move`}>When do you need to move in? <span className="wf-opt">(optional)</span></label>
            <select id={`${id}-move`} value={f.moveIn} onChange={(e) => set("moveIn", e.target.value)}>
              <option value="">Choose one</option>
              {MOVE_IN.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>
        ) : null}

        {kind === "landlord" ? (
          <div>
            <label className="wf-label" htmlFor={`${id}-city`}>City <span className="wf-opt">(optional)</span></label>
            <input id={`${id}-city`} type="text" autoComplete="address-level2" maxLength={LIMITS.city} value={f.city} onChange={(e) => set("city", e.target.value)} />
          </div>
        ) : null}

        <div>
          <label className="wf-label" htmlFor={`${id}-msg`}>Message <span className="wf-opt">(optional)</span></label>
          <textarea id={`${id}-msg`} maxLength={LIMITS.message} aria-describedby={`${id}-count`} value={f.message} onChange={(e) => set("message", e.target.value)} />
          <div className="wf-count" id={`${id}-count`}>{f.message.length} / {LIMITS.message.toLocaleString("en-US")}</div>
        </div>

        <div className="wf-trap" aria-hidden="true">
          <label htmlFor={`${id}-website`}>Leave this empty</label>
          <input id={`${id}-website`} type="text" name="website" tabIndex={-1} autoComplete="off" value={f.website} onChange={(e) => set("website", e.target.value)} />
        </div>

        <label className="wf-check">
          <input type="checkbox" checked={f.textOk} onChange={(e) => set("textOk", e.target.checked)} />
          <span>{SMS}</span>
        </label>

        {legal ? (
          <p className="wf-legal">
            By sending, you agree to our{" "}
            {form.privacyUrl ? <a href={form.privacyUrl} target="_top">Privacy Policy</a> : null}
            {form.privacyUrl && form.termsUrl ? " and " : null}
            {form.termsUrl ? <a href={form.termsUrl} target="_top">Terms</a> : null}.
          </p>
        ) : null}

        <p className="wf-error" id={`${id}-err`} role="alert" aria-live="assertive">{error}</p>
        <button className="wf-send" type="submit" disabled={busy}>{busy ? "Sending…" : "Send"}</button>
      </form>
    </>
  );
}

function FormPage() {
  const { orgId } = useParams<{ orgId: string }>();
  const params = useSearchParams();
  const [form, setForm] = useState<PublicFormDoc | null | undefined>(undefined);
  const box = useRef<HTMLDivElement>(null);
  useHeightToParent(box);

  const valid = okOrgId(orgId);
  useEffect(() => {
    if (!valid) return;
    let live = true;
    loadPublicForm(orgId).then((x) => { if (live) setForm(x); }).catch(() => { if (live) setForm(null); });
    return () => { live = false; };
  }, [orgId, valid]);

  const t = formTheme(params, form?.accent);
  const style = { "--wf-accent": t.accent, "--wf-on-accent": t.onAccent, "--wf-ink": t.ink, "--wf-bg": t.bg, "--wf-radius": `${t.radius}px` } as React.CSSProperties;

  return (
    <main className={`wf${t.bg === "transparent" ? "" : " wf-filled"}`} style={style} ref={box}>
      <div className="wf-in">
        {valid && form === undefined ? (
          <p className="wf-sub" role="status">Loading…</p>
        ) : !valid || !form || !form.enabled ? (
          <div className="wf-note" role="status"><p>{FORM_MESSAGES.closed}</p></div>
        ) : (
          <Form orgId={orgId} form={form} />
        )}
      </div>
    </main>
  );
}

export default function Page() {
  return (
    <Suspense fallback={null}>
      <FormPage />
    </Suspense>
  );
}
