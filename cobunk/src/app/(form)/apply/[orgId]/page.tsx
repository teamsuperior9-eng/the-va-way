"use client";

// The Member Application as a page anyone can open on a phone: cobunk.com/apply/{orgId}, or
// ?h={houseId} with that house's name and address filled in at the top. An applicant fills it in,
// or their caseworker does it for them. The questions are the application's own, in its order,
// the same for everyone.

import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useId, useRef, useState } from "react";
import { loadPublicApplication, sendApplication } from "@/lib/application-store";
import { formTheme, okOrgId } from "../../../../../functions/src/webform";
import {
  AFTER_YES, APP_LIMITS, APP_MESSAGES, APP_WORDS, BLANK_ANSWERS, BLANK_FILLER, QUESTIONS, applicationProblem,
  type AnswerKey, type ApplicationAnswers, type ApplicationInput, type Filler, type PublicApplicationDoc, type YesNo,
} from "../../../../../functions/src/member-application";

const SMS = "Yes, text me about my application. Msg & data rates may apply. Msg frequency varies. Reply STOP to opt out, HELP for help. Consent isn't a condition of renting.";
const LONG: AnswerKey[] = ["livingNow", "whyNow"];
const maxOf = (k: AnswerKey) => (k === "fullName" || k === "emergencyName" || k === "signature" ? APP_LIMITS.name : k === "email" ? APP_LIMITS.email : k === "phone" || k === "emergencyPhone" ? APP_LIMITS.phone : LONG.includes(k) ? APP_LIMITS.long : APP_LIMITS.short);
const todayLocal = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

function Application({ orgId, form, houseId: linkedHouse, byCaseworker = false }: { orgId: string; form: PublicApplicationDoc; houseId: string; byCaseworker?: boolean }) {
  const fixed = form.houses.find((h) => h.id === linkedHouse);
  const [houseId, setHouseId] = useState(fixed?.id ?? (form.houses.length === 1 ? form.houses[0].id : ""));
  const [a, setA] = useState<ApplicationAnswers>(() => ({ ...BLANK_ANSWERS, signedOn: todayLocal() }));
  // ?by=caseworker: opened from the partner portal, so the caseworker box starts ticked.
  const [byCw, setByCw] = useState(byCaseworker);
  const [cw, setCw] = useState<Filler>(BLANK_FILLER);
  const [textOk, setTextOk] = useState(false);
  const [website, setWebsite] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const started = useRef(0);
  const done = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => { started.current = Date.now(); }, []);
  useEffect(() => { if (sentTo !== null) done.current?.focus(); }, [sentTo]);

  const set = <K extends AnswerKey>(k: K, v: ApplicationAnswers[K]) => { setA((x) => ({ ...x, [k]: v })); setError(""); };
  const setFiller = (k: keyof Filler, v: string) => { setCw((x) => ({ ...x, [k]: v })); setError(""); };
  const house = form.houses.find((h) => h.id === houseId);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const input: ApplicationInput = { orgId, houseId, answers: a, byCaseworker: byCw, caseworker: byCw ? cw : BLANK_FILLER, textOk, website, elapsed: Date.now() - started.current };
    const problem = applicationProblem(input);
    if (problem) { setError(problem); return; }
    setBusy(true);
    setError("");
    const r = await sendApplication(input);
    setBusy(false);
    if (r.ok) setSentTo(byCw ? cw.name.trim().split(/\s+/)[0] ?? "" : a.fullName.trim().split(/\s+/)[0] ?? "");
    else setError(r.error);
  };

  if (sentTo !== null) {
    return (
      <div className="wf-note" ref={done} tabIndex={-1} role="status" aria-live="polite">
        <h1>Thanks, {sentTo}.</h1>
        <p>{byCw ? `Your client's application is in. ${form.orgName || "The team"} will be in touch with you.` : `Your application is in. ${form.orgName || "The team"} will be in touch.`}</p>
      </div>
    );
  }

  const input = (k: AnswerKey, kind: string, label: string) => {
    const fid = `${id}-${k}`;
    if (kind === "yesno") {
      return (
        <fieldset key={k}>
          <legend>{label}</legend>
          <div className="ap-yn">
            {(["yes", "no"] as YesNo[]).map((v) => (
              <label key={v}><input type="radio" name={fid} value={v} checked={a[k] === v} onChange={() => set(k, v as never)} />{v === "yes" ? "Yes" : "No"}</label>
            ))}
          </div>
        </fieldset>
      );
    }
    const after = AFTER_YES[k];
    if (after && a[after] !== "yes") return null;
    const auto = k === "fullName" ? "name" : k === "email" ? "email" : k === "phone" ? "tel" : "off";
    return (
      <div key={k}>
        <label className="wf-label" htmlFor={fid}>{label}</label>
        {kind === "long" ? (
          <textarea id={fid} maxLength={maxOf(k)} value={a[k] as string} onChange={(e) => set(k, e.target.value as never)} />
        ) : (
          <input id={fid} type={kind === "date" ? "date" : kind === "email" ? "email" : kind === "tel" ? "tel" : "text"} inputMode={kind === "tel" ? "tel" : kind === "email" ? "email" : undefined}
            autoComplete={auto} maxLength={maxOf(k)} value={a[k] as string} onChange={(e) => set(k, e.target.value as never)} />
        )}
      </div>
    );
  };

  return (
    <>
      <h1>{APP_WORDS.title}</h1>
      {form.orgName ? <p className="wf-sub">{form.orgName}</p> : null}
      <form onSubmit={submit} noValidate aria-describedby={`${id}-err`}>
        {fixed ? (
          <div className="ap-prop">
            <span><b>{APP_WORDS.propertyName}</b> {fixed.name}</span>
            <span><b>{APP_WORDS.propertyAddress}</b> {fixed.address}</span>
          </div>
        ) : form.houses.length ? (
          <div>
            <label className="wf-label" htmlFor={`${id}-house`}>{APP_WORDS.propertyName}</label>
            <select id={`${id}-house`} value={houseId} onChange={(e) => setHouseId(e.target.value)}>
              <option value="">Not sure yet</option>
              {form.houses.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
            </select>
            {house ? <span className="wf-hint">{APP_WORDS.propertyAddress} {house.address}</span> : null}
          </div>
        ) : null}

        <p className="ap-note" style={{ color: "inherit" }}>{APP_WORDS.intro}</p>

        <label className="wf-check">
          <input type="checkbox" checked={byCw} onChange={(e) => { setByCw(e.target.checked); setError(""); }} />
          <span>I&apos;m a caseworker filling this in for my client.</span>
        </label>
        {byCw ? (
          <div className="ap-who">
            <span className="wf-hint" style={{ marginTop: 0 }}>Your details, so the team can reach you about your client. Then answer each question for your client.</span>
            <div className="wf-row">
              <div>
                <label className="wf-label" htmlFor={`${id}-cwname`}>Your name</label>
                <input id={`${id}-cwname`} type="text" autoComplete="name" maxLength={APP_LIMITS.name} value={cw.name} onChange={(e) => setFiller("name", e.target.value)} />
              </div>
              <div>
                <label className="wf-label" htmlFor={`${id}-cworg`}>Your organization <span className="wf-opt">(optional)</span></label>
                <input id={`${id}-cworg`} type="text" autoComplete="organization" maxLength={APP_LIMITS.short} value={cw.organization} onChange={(e) => setFiller("organization", e.target.value)} />
              </div>
            </div>
            <div className="wf-row">
              <div>
                <label className="wf-label" htmlFor={`${id}-cwemail`}>Your email</label>
                <input id={`${id}-cwemail`} type="email" inputMode="email" autoComplete="email" maxLength={APP_LIMITS.email} value={cw.email} onChange={(e) => setFiller("email", e.target.value)} />
              </div>
              <div>
                <label className="wf-label" htmlFor={`${id}-cwphone`}>Your phone</label>
                <input id={`${id}-cwphone`} type="tel" inputMode="tel" autoComplete="tel" maxLength={APP_LIMITS.phone} value={cw.phone} onChange={(e) => setFiller("phone", e.target.value)} />
              </div>
            </div>
          </div>
        ) : null}

        {QUESTIONS.map((q) => (
          <section key={q.section} className="ap-sec" aria-label={q.section}>
            <h2>{q.section}</h2>
            {q.items.map((i) => input(i.key, i.kind, i.label))}
            {q.note ? <p className="ap-note">{q.note}</p> : null}
          </section>
        ))}

        <section className="ap-sec" aria-label={APP_WORDS.ack}>
          <h2>{APP_WORDS.ack}</h2>
          <label className="wf-check" style={{ color: "inherit" }}>
            <input type="checkbox" checked={a.ack} onChange={(e) => set("ack", e.target.checked)} />
            <span className="ap-ack">{APP_WORDS.ackText}</span>
          </label>
          <div className="wf-row">
            <div>
              <label className="wf-label" htmlFor={`${id}-sig`}>{APP_WORDS.signature}</label>
              <input id={`${id}-sig`} type="text" autoComplete="name" maxLength={APP_LIMITS.name} value={a.signature} onChange={(e) => set("signature", e.target.value)} aria-describedby={`${id}-sighint`} />
              <span className="wf-hint" id={`${id}-sighint`}>{byCw ? "Your client types their full name. If they aren't with you, leave this empty and they'll sign with the team." : "Type your full name."}</span>
            </div>
            <div>
              <label className="wf-label" htmlFor={`${id}-date`}>{APP_WORDS.date}</label>
              <input id={`${id}-date`} type="date" value={a.signedOn} onChange={(e) => set("signedOn", e.target.value)} />
            </div>
          </div>
        </section>

        <div className="wf-trap" aria-hidden="true">
          <label htmlFor={`${id}-website`}>Leave this empty</label>
          <input id={`${id}-website`} type="text" name="website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
        </div>

        {!byCw ? (
          <label className="wf-check">
            <input type="checkbox" checked={textOk} onChange={(e) => { setTextOk(e.target.checked); setError(""); }} />
            <span>{SMS}</span>
          </label>
        ) : null}

        <p className="wf-error" id={`${id}-err`} role="alert" aria-live="assertive">{error}</p>
        <button className="wf-send" type="submit" disabled={busy}>{busy ? "Sending…" : "Send application"}</button>
      </form>
    </>
  );
}

function ApplyPage() {
  const { orgId } = useParams<{ orgId: string }>();
  const params = useSearchParams();
  const [form, setForm] = useState<PublicApplicationDoc | null | undefined>(undefined);
  const valid = okOrgId(orgId);
  useEffect(() => {
    if (!valid) return;
    let live = true;
    loadPublicApplication(orgId).then((x) => { if (live) setForm(x); }).catch(() => { if (live) setForm(null); });
    return () => { live = false; };
  }, [orgId, valid]);

  const t = formTheme(params);
  const style = { "--wf-accent": t.accent, "--wf-on-accent": t.onAccent, "--wf-ink": t.ink, "--wf-bg": t.bg === "transparent" ? "#fbfaf7" : t.bg, "--wf-radius": `${t.radius}px` } as React.CSSProperties;

  return (
    <main className="wf wf-filled wf-apply" style={style}>
      <div className="wf-in">
        {valid && form === undefined ? (
          <p className="wf-sub" role="status">Loading…</p>
        ) : !valid || !form || !form.enabled ? (
          <div className="wf-note" role="status"><p>{APP_MESSAGES.closed}</p></div>
        ) : (
          <Application orgId={orgId} form={form} houseId={params.get("h") ?? ""} byCaseworker={params.get("by") === "caseworker"} />
        )}
      </div>
    </main>
  );
}

export default function Page() {
  return (
    <Suspense fallback={null}>
      <ApplyPage />
    </Suspense>
  );
}
