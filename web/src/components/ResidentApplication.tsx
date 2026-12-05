"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { BRAND } from "@/content/site";
import {
  CERTIFY_TEXT, RESIDENT_APPLICATION, asSent, questionsFor, stepProblem,
  type Answers, type LineQuestion, type Question,
} from "@/content/resident-application";

// A resident's application. It goes into CoBunk (our CRM) as a room message through the same webForm
// function the contact and referral forms use, with the answers carried section by section, so the team
// reads the application itself rather than a summary of it.
//   NEXT_PUBLIC_REFERRAL_ENDPOINT  the webForm function's address. CoBunk only takes posts from sites on its
//                                  allowed list (APP_ORIGINS), so fortwellliving.com has to be on it first.
//   NEXT_PUBLIC_CONTACT_FORM_URL   the contact form's address (…/form/<company id>); the company id comes from it.
// Without both, the Apply section offers text, call and CoBunk's own Member Application instead of a form
// that cannot send.
//
// The questions are the reference application's, unchanged: that is the point. The answers are kept as
// written and nothing is scored here.

const ENDPOINT = process.env.NEXT_PUBLIC_REFERRAL_ENDPOINT ?? "";
const FORM_URL = process.env.NEXT_PUBLIC_CONTACT_FORM_URL ?? "";

function cobunk() {
  try {
    const u = new URL(FORM_URL);
    const orgId = u.pathname.match(/\/form\/([A-Za-z0-9_-]{1,80})\/?$/)?.[1] ?? "";
    return orgId ? { orgId, applyUrl: `${u.origin}/apply/${orgId}` } : null;
  } catch {
    return null;
  }
}

/** The reference form's move-in choices, from the date they picked. Matches MOVE_IN in webform.ts. */
function whenOf(date: string) {
  if (!date) return "";
  const days = (Date.parse(`${date}T12:00:00`) - Date.now()) / 86_400_000;
  if (!Number.isFinite(days)) return "";
  if (days <= 0) return "Now";
  if (days <= 30) return "Within 30 days";
  if (days <= 90) return "1–3 months";
  return "Just looking";
}

const list = (v?: string) => (v ?? "").split(", ").filter(Boolean);

/** The message that sits above the application in CoBunk: what they want, in a few lines. */
function summary(a: Answers) {
  const lines = [
    a.first || a.last ? `Resident application: ${[a.first, a.last].filter(Boolean).join(" ").trim()}.` : "",
    a.room ? `Room: ${a.room}` : "",
    a.stay ? `Stay: ${a.stay}` : "",
    a.moveIn ? `Move-in: ${a.moveIn}` : "",
    a.areas ? `Area: ${a.areas}` : "",
    a.payHow ? `Pays: ${a.payHow}${a.payWhen ? `, ${a.payWhen}` : ""}` : "",
    a.comms ? `Preferred contact: ${a.comms}` : "",
    a.heard ? `Heard about us: ${a.heard}` : "",
    "The full application is attached, section by section.",
  ].filter(Boolean);
  return lines.join("\n").slice(0, 990);
}

const INPUT =
  "mt-2 block w-full rounded-2xl border-0 bg-white px-4 py-3.5 text-base text-ink outline-none ring-1 ring-line transition placeholder:text-ink/35 focus:ring-2 focus:ring-forest aria-[invalid=true]:ring-2 aria-[invalid=true]:ring-terra";
const CHIP =
  "flex cursor-pointer items-center gap-2 rounded-full bg-white px-4 py-2.5 text-sm font-medium ring-1 ring-line transition hover:ring-forest has-[:checked]:bg-forest has-[:checked]:text-paper has-[:checked]:ring-forest has-[:focus-visible]:outline has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-terra";

/** Text, call and CoBunk's own application: what this section offers when the form cannot send yet. */
function SendItAnotherWay({ applyUrl }: { applyUrl?: string }) {
  return (
    <div className="rounded-[28px] bg-card p-7 ring-1 ring-line sm:p-9">
      <p className="text-2xl font-bold tracking-[-0.035em]">Apply by phone or text</p>
      <p className="mt-2 max-w-xl text-ink/70">
        Text or call with your name, the room you want and your move-in date. {BRAND.replyPromise}
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <a href={BRAND.smsHref} className="rounded-full bg-forest px-6 py-3.5 font-semibold text-paper transition hover:bg-ink">
          Text us
        </a>
        <a href={BRAND.phoneHref} className="rounded-full px-6 py-3.5 font-semibold ring-1 ring-line transition hover:bg-paper-2">
          Call {BRAND.phone}
        </a>
        <a
          href={`mailto:${BRAND.email}?subject=${encodeURIComponent("Room application")}`}
          className="rounded-full px-6 py-3.5 font-semibold ring-1 ring-line transition hover:bg-paper-2"
        >
          Email us
        </a>
      </div>
      {applyUrl ? (
        <p className="mt-6 border-t border-line pt-6 text-ink/70">
          Rather fill it in on the computer?{" "}
          <a
            href={applyUrl}
            target="_blank"
            rel="noopener"
            className="font-semibold text-forest underline decoration-sun decoration-2 underline-offset-4 hover:text-ink"
          >
            Open the full application
          </a>
          .
        </p>
      ) : null}
    </div>
  );
}

function Tick({
  id, checked, onChange, invalid, children,
}: { id: string; checked: boolean; onChange: (v: boolean) => void; invalid?: boolean; children: React.ReactNode }) {
  return (
    <label
      htmlFor={id}
      className={`flex cursor-pointer gap-3 rounded-2xl bg-white p-4 ring-1 transition hover:ring-forest has-[:checked]:bg-forest/[0.06] has-[:checked]:ring-forest ${invalid ? "ring-2 ring-terra" : "ring-line"}`}
    >
      <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[#1d4634]" />
      <span className="text-ink/85">{children}</span>
    </label>
  );
}

export default function ResidentApplication() {
  const link = cobunk();
  const live = !!ENDPOINT && !!link;
  const id = useId();
  const [a, setA] = useState<Answers>({});
  const [step, setStep] = useState(0);
  const [certified, setCertified] = useState(false);
  const [bad, setBad] = useState<[string, string] | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [website, setWebsite] = useState("");
  const started = useRef(0);
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => { started.current = Date.now(); }, []);
  useEffect(() => { if (sent) top.current?.focus(); }, [sent]);

  if (!live) return <SendItAnotherWay applyUrl={link?.applyUrl} />;

  const section = RESIDENT_APPLICATION[step];
  const last = step === RESIDENT_APPLICATION.length - 1;
  const fid = (k: string) => `${id}-${k}`;
  const isBad = (k: string) => bad?.[0] === k || undefined;

  const set = (k: string, v: string) => { setA((x) => ({ ...x, [k]: v })); setBad(null); };

  const stop = (p: [string, string]) => {
    setBad(p);
    // after the render, so a field on a step we just moved to is there to focus
    setTimeout(() => {
      const el = document.getElementById(fid(p[0]));
      el?.focus({ preventScroll: true });
      el?.scrollIntoView({ block: "center", behavior: "smooth" });
    }, 60);
  };

  const submit = async () => {
    if (busy) return;
    for (let i = 0; i < RESIDENT_APPLICATION.length; i++) {
      const p = stepProblem(RESIDENT_APPLICATION[i], a);
      if (p) { setStep(i); stop(p); return; }
    }
    if (!certified) { stop(["certify", "Tick the box to confirm the information is true."]); return; }
    setBusy(true);
    try {
      const res = await fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orgId: link!.orgId,
          kind: "room",
          name: [a.first, a.last].filter(Boolean).join(" ").trim().slice(0, 80),
          email: (a.email ?? "").trim(),
          phone: (a.phone ?? "").trim(),
          moveIn: whenOf(a.moveIn ?? ""),
          city: "",
          message: summary(a),
          application: asSent(a),
          textOk: false,
          website,
          elapsed: Date.now() - started.current,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (res.ok && body.ok) setSent(a.first?.trim() || "there");
      else setBad(["send", body.error || "Something went wrong. Please try again in a minute, or text or call us."]);
    } catch {
      setBad(["send", "We couldn't reach the server. Check your connection and try again, or text or call us."]);
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <div ref={top} tabIndex={-1} role="status" aria-live="polite" className="rounded-[28px] bg-forest p-8 text-paper outline-none sm:p-12">
        <span className="grid h-14 w-14 place-items-center rounded-full bg-sun text-2xl text-ink" aria-hidden="true">✓</span>
        <h2 className="mt-6 text-[clamp(2.2rem,4vw,3.4rem)] font-bold leading-[0.95] tracking-[-0.05em]">
          Application Received!
        </h2>
        <p className="mt-4 max-w-lg text-lg text-paper/85">
          Thank you for applying to {BRAND.name}, {sent}. We&rsquo;ll review your application and be in touch.{" "}
          {BRAND.replyPromise}
        </p>
        <p className="mt-2 text-paper/85">Questions? Call or text us at {BRAND.phone}</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <a href={BRAND.smsHref} className="rounded-full bg-paper px-6 py-3.5 font-semibold text-ink transition hover:bg-sun">
            Text us
          </a>
          <Link href="/#rooms" className="rounded-full px-6 py-3.5 font-semibold ring-1 ring-paper/60 transition hover:bg-paper/10">
            See what&rsquo;s open
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div ref={top} className="rounded-[28px] bg-card p-6 ring-1 ring-line sm:p-9">
      <div className="mb-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="font-mono text-xs uppercase tracking-[0.16em] text-muted">
            Step {step + 1} of {RESIDENT_APPLICATION.length} — {section.title}
          </p>
          <p className="font-mono text-xs text-muted">{Math.round(((step + 1) / RESIDENT_APPLICATION.length) * 100)}% complete</p>
        </div>
        <div className="mt-2.5 h-1 overflow-hidden rounded-full bg-ink/10" aria-hidden="true">
          <span
            className="block h-full rounded-full bg-terra transition-[width] duration-300"
            style={{ width: `${((step + 1) / RESIDENT_APPLICATION.length) * 100}%` }}
          />
        </div>
      </div>

      <h3 className="flex items-baseline gap-3 text-2xl font-bold tracking-[-0.035em]">
        <span className="font-mono text-sm text-terra">{String(step + 1).padStart(2, "0")}</span>
        {section.title}
      </h3>
      {section.intro ? <p className="mt-2 max-w-xl text-ink/70">{section.intro}</p> : null}

      <div className="mt-6 grid gap-5">
        {questionsFor(section, a).map((q) => (
          <One key={q.k} q={q} value={a[q.k] ?? ""} onChange={(v) => set(q.k, v)} id={fid(q.k)} invalid={isBad(q.k)} />
        ))}
      </div>

      {last ? (
        <div className="mt-8 border-t border-line pt-6">
          <p className="mb-4 text-sm text-ink/75">{CERTIFY_TEXT}</p>
          <Tick id="certify" checked={certified} onChange={(v) => { setCertified(v); setBad(null); }} invalid={isBad("certify")}>
            I certify that all information is true and correct<span className="text-terra"> *</span>
            <span className="mt-1 block text-sm text-muted">
              By sending, you agree to our{" "}
            <Link href="/privacy" className="underline underline-offset-2 hover:text-ink">Privacy Policy</Link> and{" "}
            <Link href="/terms" className="underline underline-offset-2 hover:text-ink">Terms</Link>, and to us contacting
            you about this application.
            </span>
          </Tick>
        </div>
      ) : null}

      {/* honeypot: hidden from people, so it stays empty */}
      <div className="absolute -left-[9999px] h-px w-px overflow-hidden" aria-hidden="true">
        <label htmlFor={fid("website")}>Leave this empty</label>
        <input id={fid("website")} name="website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
      </div>

      <p id={`${id}-err`} role="alert" aria-live="assertive" className="mt-5 min-h-6 font-semibold text-terra">
        {bad?.[1] ?? ""}
      </p>

      <div className="mt-2 flex flex-wrap items-center gap-3">
        {step > 0 ? (
          <button
            type="button"
            onClick={() => { setStep((s) => s - 1); setBad(null); }}
            className="rounded-full px-6 py-3.5 font-semibold ring-1 ring-line transition hover:bg-paper-2"
          >
            &larr; Back
          </button>
        ) : null}
        {last ? (
          <button
            type="button"
            onClick={submit}
            disabled={busy}
            className="group inline-flex items-center gap-2 rounded-full bg-forest px-8 py-4 text-lg font-semibold text-paper transition hover:bg-ink disabled:opacity-60"
          >
            {busy ? "Submitting…" : "Submit Application"}
            <span className="transition group-hover:translate-x-1" aria-hidden="true">&rarr;</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              const p = stepProblem(section, a);
              if (p) { stop(p); return; }
              setStep((s) => s + 1);
              setBad(null);
              top.current?.scrollIntoView({ block: "start", behavior: "smooth" });
            }}
            className="group inline-flex items-center gap-2 rounded-full bg-ink px-7 py-3.5 font-semibold text-paper transition hover:bg-forest"
          >
            Next Step
            <span className="transition group-hover:translate-x-1" aria-hidden="true">&rarr;</span>
          </button>
        )}
      </div>
    </div>
  );
}

/** One question, rendered by its type. */
function One({
  q, value, onChange, id, invalid,
}: { q: Question; value: string; onChange: (v: string) => void; id: string; invalid?: boolean }) {
  if (q.type === "note") {
    return q.heading ? (
      <p className="-mb-1 mt-2 font-mono text-xs uppercase tracking-[0.16em] text-terra">{q.label}</p>
    ) : (
      <p className="-mb-1 text-sm font-semibold text-ink/80">{q.label}</p>
    );
  }

  const star = q.required ? <span className="text-terra"> *</span> : null;

  if (q.type === "confirm") {
    return (
      <Tick id={id} checked={value === "Yes"} onChange={(v) => onChange(v ? "Yes" : "")} invalid={invalid}>
        {q.label}
        {star}
      </Tick>
    );
  }

  if (q.type === "choice" || q.type === "multi") {
    const picked = q.type === "multi" ? list(value) : [];
    const toggle = (o: string) => {
      if (q.type === "choice") return onChange(value === o ? "" : o);
      const next = picked.includes(o) ? picked.filter((x) => x !== o) : [...picked, o];
      onChange(next.join(", "));
    };
    return (
      <fieldset id={id} tabIndex={-1} aria-invalid={invalid} className="min-w-0 scroll-mt-32 rounded-2xl outline-none aria-[invalid=true]:ring-2 aria-[invalid=true]:ring-terra aria-[invalid=true]:ring-offset-4 aria-[invalid=true]:ring-offset-card">
        <legend className="text-sm font-semibold">
          {q.label}
          {star}
        </legend>
        <div className="mt-3 flex flex-wrap gap-2">
          {q.options.map((o) => (
            <label key={o} className={CHIP}>
              <input
                type={q.type === "multi" ? "checkbox" : "radio"}
                name={id}
                value={o}
                checked={q.type === "multi" ? picked.includes(o) : value === o}
                onChange={() => toggle(o)}
                className="sr-only"
              />
              {o}
            </label>
          ))}
        </div>
      </fieldset>
    );
  }

  if (q.type === "long") {
    return (
      <div className="scroll-mt-32">
        <label htmlFor={id} className="text-sm font-semibold">
          {q.label}
          {star}
        </label>
        {q.hint ? <p className="mt-0.5 text-xs text-muted">{q.hint}</p> : null}
        <textarea
          id={id}
          rows={q.rows ?? 3}
          maxLength={q.max ?? 400}
          placeholder={q.placeholder}
          aria-invalid={invalid}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={`${INPUT} resize-y`}
        />
      </div>
    );
  }

  // a text box: the only kinds left are the one-line ones
  const free = q as LineQuestion;
  return (
    <div className="scroll-mt-32">
      <label htmlFor={id} className="text-sm font-semibold">
        {free.label}
        {star}
      </label>
      {free.hint ? <p className="mt-0.5 text-xs text-muted">{free.hint}</p> : null}
      <input
        id={id}
        type={free.type === "date" ? "date" : free.type === "email" ? "email" : free.type === "tel" ? "tel" : "text"}
        inputMode={free.type === "tel" ? "tel" : free.type === "email" ? "email" : undefined}
        autoComplete={free.k === "email" ? "email" : free.k === "phone" ? "tel" : "off"}
        maxLength={free.type === "date" ? undefined : free.max ?? 160}
        placeholder={free.placeholder}
        aria-invalid={invalid}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={INPUT}
      />
    </div>
  );
}
