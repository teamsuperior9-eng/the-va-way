"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { BRAND } from "@/content/site";

// The caseworker referral form. Each referral goes into CoBunk (our CRM) as a caseworker message, through the
// same webForm function the contact form uses, so it lands with the team like any other inquiry.
//   NEXT_PUBLIC_REFERRAL_ENDPOINT  the webForm function's address. CoBunk only takes posts from sites on its
//                                  allowed list (APP_ORIGINS), so fortwellliving.com has to be on it first.
//   NEXT_PUBLIC_CONTACT_FORM_URL   the contact form's address (…/form/<company id>); the company id comes from it.
// Without both, the page offers text, call and CoBunk's Member Application instead of a form that can't send.
//
// Fields, in order:
//   Your information   name*, agency / organization*, phone*, email*
//   Client information first name*, phone, income source* (one), room preference (No preference | Private |
//                      Shared), desired move-in date, notes, and an opt-in to the weekly bed availability email.
// It posts { orgId, kind: "caseworker", name, email, phone, moveIn: "", city: "", message: notes,
//   referral: { org, orgType: "", title: "", first, last: "", clientPhone, staying: [], room, when: "", area: "",
//   funding: [incomeSource], income: 0, notes, moveInDate ("YYYY-MM-DD" or ""), weeklyList }, textOk: false,
//   website (honeypot), elapsed }.
//
// Fair housing: no questions about health, disability, diagnoses, medication, records, age, sex or family.

const ENDPOINT = process.env.NEXT_PUBLIC_REFERRAL_ENDPOINT ?? "";
const FORM_URL = process.env.NEXT_PUBLIC_CONTACT_FORM_URL ?? "";

function cobunk() {
  try {
    const u = new URL(FORM_URL);
    const orgId = u.pathname.match(/\/form\/([A-Za-z0-9_-]{1,80})\/?$/)?.[1] ?? "";
    return orgId ? { orgId, applyUrl: `${u.origin}/apply/${orgId}?by=caseworker` } : null;
  } catch {
    return null;
  }
}

const INCOME_SOURCES = ["SSI", "SSDI", "Employment", "VA Benefits", "Pension", "Family Support", "Other"];
const ROOMS = ["No preference", "Private", "Shared"];

const LIMIT = { short: 80, email: 120, phone: 30, notes: 1000 };

type Fields = {
  yourName: string;
  agency: string;
  yourPhone: string;
  yourEmail: string;
  clientFirst: string;
  clientPhone: string;
  incomeSource: string;
  roomPreference: string;
  moveInDate: string;
  notes: string;
  weeklyList: boolean;
  website: string; // honeypot
};
const BLANK: Fields = {
  yourName: "", agency: "", yourPhone: "", yourEmail: "", clientFirst: "", clientPhone: "",
  incomeSource: "", roomPreference: "No preference", moveInDate: "", notes: "", weeklyList: false, website: "",
};

const digits = (s: string) => s.replace(/\D/g, "");
const okPhone = (s: string) => digits(s).length >= 10 && digits(s).length <= 15 && !/[^\d\s()+.\-x]/i.test(s);
const okEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s);

const REQUIRED = ["yourName", "agency", "yourPhone", "yourEmail", "clientFirst", "incomeSource"] as const;

/** What's wrong, as [field, message], or null when it can be sent. */
function problem(f: Fields): [string, string] | null {
  const missing = REQUIRED.find((k) => !f[k].trim());
  if (missing) return [missing, "Please fill in all required fields."];
  if (!okPhone(f.yourPhone)) return ["yourPhone", "Please enter a phone number with at least 10 digits."];
  if (!okEmail(f.yourEmail.trim())) return ["yourEmail", "Please enter a valid email address."];
  if (f.clientPhone.trim() && !okPhone(f.clientPhone)) return ["clientPhone", "Please check your client's phone number, or leave it empty."];
  return null;
}

// ---------- pieces ----------

const INPUT =
  "mt-2 block w-full rounded-2xl border-0 bg-white px-4 py-3.5 text-base text-ink outline-none ring-1 ring-line transition placeholder:text-ink/35 focus:ring-2 focus:ring-forest aria-[invalid=true]:ring-2 aria-[invalid=true]:ring-terra";

function Part({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <div className="border-t border-line pt-8 first:border-t-0 first:pt-0">
      <fieldset className="min-w-0">
        <legend className="float-left flex w-full items-baseline gap-3 text-2xl font-bold tracking-[-0.035em]">
          <span className="font-mono text-sm text-terra">{String(n).padStart(2, "0")}</span>
          {title}
        </legend>
        <div className="clear-left grid gap-5 pt-6">{children}</div>
      </fieldset>
    </div>
  );
}

function Field({ id, label, required, children }: { id: string; label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
        {required ? <span className="text-terra" aria-hidden="true"> *</span> : null}
      </label>
      {children}
    </div>
  );
}

function Tick({ id, checked, onChange, invalid, children }: { id: string; checked: boolean; onChange: (v: boolean) => void; invalid?: boolean; children: React.ReactNode }) {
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

/** Text, call and the full Member Application: what the page offers when the form can't send yet. */
export function ReachUs({ applyUrl }: { applyUrl?: string }) {
  return (
    <div className="rounded-[28px] bg-card p-7 ring-1 ring-line sm:p-9">
      <p className="text-2xl font-bold tracking-[-0.035em]">Send us a referral directly</p>
      <p className="mt-2 max-w-xl text-ink/70">
        Text or call with your client&rsquo;s first name, their income source and when they&rsquo;d like to move in.{" "}
        {BRAND.replyPromise}
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <a href={BRAND.smsHref} className="rounded-full bg-forest px-6 py-3.5 font-semibold text-paper transition hover:bg-ink">
          Text us
        </a>
        <a href={BRAND.phoneHref} className="rounded-full px-6 py-3.5 font-semibold ring-1 ring-line transition hover:bg-paper-2">
          Call {BRAND.phone}
        </a>
        <a href={`mailto:${BRAND.email}?subject=${encodeURIComponent("Referral")}`} className="rounded-full px-6 py-3.5 font-semibold ring-1 ring-line transition hover:bg-paper-2">
          Email us
        </a>
      </div>
      {applyUrl ? (
        <p className="mt-6 border-t border-line pt-6 text-ink/70">
          Sitting with your client now?{" "}
          <a href={applyUrl} target="_blank" rel="noopener" className="font-semibold text-forest underline decoration-sun decoration-2 underline-offset-4 hover:text-ink">
            Fill in the full application together
          </a>
          . It opens in caseworker mode, so we can reach you too.
        </p>
      ) : null}
    </div>
  );
}

// ---------- the form ----------

export default function ReferralForm() {
  const link = cobunk();
  const live = !!ENDPOINT && !!link;
  const id = useId();
  const [f, setF] = useState<Fields>(BLANK);
  const [bad, setBad] = useState<[string, string] | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const started = useRef(0);
  const done = useRef<HTMLDivElement>(null);
  useEffect(() => { started.current = Date.now(); }, []);
  useEffect(() => { if (sent) done.current?.focus(); }, [sent]);

  if (!live) return <ReachUs applyUrl={link?.applyUrl} />;

  const set = <K extends keyof Fields>(k: K, v: Fields[K]) => { setF((x) => ({ ...x, [k]: v })); setBad(null); };
  const isBad = (k: string) => bad?.[0] === k || undefined;
  const fid = (k: string) => `${id}-${k}`;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const p = problem(f);
    if (p) {
      setBad(p);
      const el = document.getElementById(fid(p[0]));
      el?.focus({ preventScroll: true });
      el?.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    setBusy(true);
    const notes = f.notes.trim();
    try {
      const res = await fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orgId: link.orgId,
          kind: "caseworker",
          name: f.yourName.trim().slice(0, LIMIT.short),
          email: f.yourEmail.trim(),
          phone: f.yourPhone.trim(),
          moveIn: "",
          city: "",
          message: notes,
          // The answers, field by field, so CoBunk puts the client on the waitlist from this caseworker.
          referral: {
            org: f.agency.trim(), orgType: "", title: "",
            first: f.clientFirst.trim(), last: "", clientPhone: f.clientPhone.trim(),
            staying: [], room: f.roomPreference, when: "", area: "",
            funding: f.incomeSource ? [f.incomeSource] : [], income: 0, notes,
            moveInDate: f.moveInDate,
            weeklyList: f.weeklyList,
          },
          textOk: false,
          website: f.website,
          elapsed: Date.now() - started.current,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (res.ok && body.ok) setSent(true);
      else setBad(["send", body.error || "Something went wrong. Please try again in a minute, or text or call us."]);
    } catch {
      setBad(["send", "We couldn't reach the server. Check your connection and try again, or text or call us."]);
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <div ref={done} tabIndex={-1} role="status" aria-live="polite" className="rounded-[28px] bg-forest p-8 text-paper outline-none sm:p-12">
        <span className="grid h-14 w-14 place-items-center rounded-full bg-sun text-2xl text-ink" aria-hidden="true">✓</span>
        <h2 className="mt-6 text-[clamp(2.2rem,4vw,3.4rem)] font-bold leading-[0.95] tracking-[-0.05em]">
          Referral received!
        </h2>
        <p className="mt-4 max-w-lg text-lg text-paper/85">
          We&rsquo;ll be in touch within one business day. Thank you for partnering with us.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => { setF(BLANK); setSent(false); started.current = Date.now(); }}
            className="rounded-full bg-paper px-6 py-3.5 font-semibold text-ink transition hover:bg-sun"
          >
            Refer another client
          </button>
          <Link href="/#rooms" className="rounded-full px-6 py-3.5 font-semibold ring-1 ring-paper/60 transition hover:bg-paper/10">
            Check availability
          </Link>
        </div>
      </div>
    );
  }

  type TextKey = Exclude<keyof Fields, "weeklyList">;
  const text = (k: TextKey, label: string, o: { type?: string; auto?: string; optional?: boolean; max?: number; mode?: React.HTMLAttributes<HTMLInputElement>["inputMode"]; placeholder?: string } = {}) => (
    <Field id={fid(k)} label={label} required={!o.optional}>
      <input
        id={fid(k)}
        type={o.type ?? "text"}
        autoComplete={o.auto ?? "off"}
        inputMode={o.mode}
        maxLength={o.max ?? LIMIT.short}
        placeholder={o.placeholder}
        aria-invalid={isBad(k)}
        aria-describedby={isBad(k) ? `${id}-err` : undefined}
        required={!o.optional}
        value={f[k]}
        onChange={(e) => set(k, e.target.value)}
        className={INPUT}
      />
    </Field>
  );

  return (
    <form onSubmit={submit} noValidate className="relative rounded-[28px] bg-card p-6 ring-1 ring-line sm:p-9">
      <div className="mb-8">
        <h2 className="text-[clamp(1.8rem,3vw,2.4rem)] font-bold leading-none tracking-[-0.045em]">Submit a Referral</h2>
        <p className="mt-2 text-ink/70">We&rsquo;ll follow up within one business day.</p>
      </div>
      <div className="grid gap-10">
        <Part n={1} title="Your Information">
          <div className="grid gap-5 sm:grid-cols-2">
            {text("yourName", "Your Name", { auto: "name", placeholder: "Sarah Johnson" })}
            {text("agency", "Agency / Organization", { auto: "organization", placeholder: "Rock Hill Hope Center" })}
            {text("yourPhone", "Your Phone", { type: "tel", auto: "tel", mode: "tel", max: LIMIT.phone, placeholder: "(803) 555-0000" })}
            {text("yourEmail", "Your Email", { type: "email", auto: "email", mode: "email", max: LIMIT.email, placeholder: "you@agency.org" })}
          </div>
        </Part>

        <Part n={2} title="Client Information">
          <div className="grid gap-5 sm:grid-cols-2">
            {text("clientFirst", "Client First Name", { placeholder: "First name only" })}
            {text("clientPhone", "Client Phone", { type: "tel", mode: "tel", max: LIMIT.phone, optional: true, placeholder: "(803) 555-0000" })}
            <Field id={fid("incomeSource")} label="Income Source" required>
              <select
                id={fid("incomeSource")}
                required
                value={f.incomeSource}
                aria-invalid={isBad("incomeSource")}
                aria-describedby={isBad("incomeSource") ? `${id}-err` : undefined}
                onChange={(e) => set("incomeSource", e.target.value)}
                className={INPUT}
              >
                <option value="">Select one</option>
                {INCOME_SOURCES.map((o) => <option key={o}>{o}</option>)}
              </select>
            </Field>
            <Field id={fid("roomPreference")} label="Room Preference">
              <select id={fid("roomPreference")} value={f.roomPreference} onChange={(e) => set("roomPreference", e.target.value)} className={INPUT}>
                {ROOMS.map((o) => <option key={o}>{o}</option>)}
              </select>
            </Field>
            <Field id={fid("moveInDate")} label="Desired Move-In Date">
              <input id={fid("moveInDate")} type="date" value={f.moveInDate} onChange={(e) => set("moveInDate", e.target.value)} className={INPUT} />
            </Field>
          </div>
          <Field id={fid("notes")} label="Notes / Special Circumstances">
            <textarea
              id={fid("notes")}
              rows={4}
              maxLength={LIMIT.notes}
              placeholder="Any context that would help us serve this client well…"
              value={f.notes}
              onChange={(e) => set("notes", e.target.value)}
              aria-describedby={`${id}-count`}
              className={`${INPUT} resize-y`}
            />
            <p id={`${id}-count`} className="mt-1.5 text-right font-mono text-xs text-muted">
              {f.notes.length} / {LIMIT.notes}
            </p>
          </Field>
          <Tick id={fid("weeklyList")} checked={f.weeklyList} onChange={(v) => set("weeklyList", v)}>
            Add me to the weekly bed availability list &mdash; I&rsquo;ll get a short email each week with current openings.
          </Tick>
        </Part>

        {/* honeypot: hidden from people, so it stays empty */}
        <div className="absolute -left-[9999px] h-px w-px overflow-hidden" aria-hidden="true">
          <label htmlFor={fid("website")}>Leave this empty</label>
          <input id={fid("website")} name="website" tabIndex={-1} autoComplete="off" value={f.website} onChange={(e) => set("website", e.target.value)} />
        </div>

        <div className="border-t border-line pt-8">
          <p className="text-sm text-muted">
            By sending, you agree to our{" "}
            <Link href="/privacy" className="underline underline-offset-2 hover:text-ink">Privacy Policy</Link> and{" "}
            <Link href="/terms" className="underline underline-offset-2 hover:text-ink">Terms</Link>.
          </p>
          <p id={`${id}-err`} role="alert" aria-live="assertive" className="mt-4 min-h-6 font-semibold text-terra">
            {bad?.[1] ?? ""}
          </p>
          <div className="mt-2 grid gap-3">
            <button
              type="submit"
              disabled={busy}
              className="group inline-flex w-full items-center justify-center gap-2 rounded-full bg-forest px-8 py-4 text-lg font-semibold text-paper transition hover:bg-ink disabled:opacity-60 sm:w-auto sm:justify-self-start"
            >
              {busy ? "Sending…" : "Submit Referral"}
              <span className="transition group-hover:translate-x-1" aria-hidden="true">&rarr;</span>
            </button>
            <span className="text-sm text-muted">{BRAND.replyPromise}</span>
          </div>
        </div>
      </div>
    </form>
  );
}
