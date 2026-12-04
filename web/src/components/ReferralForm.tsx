"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { BRAND, FUNDING, HOUSE_RULES } from "@/content/site";

// The caseworker referral form. Each referral goes into CoBunk (our CRM) as a caseworker message, through the
// same webForm function the contact form uses, so it lands with the team like any other inquiry.
//   NEXT_PUBLIC_REFERRAL_ENDPOINT  the webForm function's address. CoBunk only takes posts from sites on its
//                                  allowed list (APP_ORIGINS), so fortwellliving.com has to be on it first.
//   NEXT_PUBLIC_CONTACT_FORM_URL   the contact form's address (…/form/<company id>); the company id comes from it.
// Without both, the page offers text, call and CoBunk's Member Application instead of a form that can't send.
//
// Fair housing: no questions about health, disability, diagnoses, medication, records, age beyond 18+, sex or
// family. The old "clinical screen" is replaced by the caseworker confirming we provide housing only.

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

// The same choices as the referral form partners already know (hoathousing.com), in our wording.
const ORG_TYPES = [
  "Hospital",
  "Shelter",
  "Behavioral health provider",
  "Social work agency",
  "Reentry program",
  "Veterans organization or VA",
  "Government agency",
  "Community organization",
  "Employer or staffing agency",
  "Family referral",
  "Self referral",
  "Other",
];
const STAYING = ["Shelter", "Hospital", "Transitional housing", "Reentry program", "With family or friends", "Homeless", "Their own place", "Other"];
const ROOM = ["Private room", "Shared room", "Either"];
const WHEN = ["As soon as possible", "Within 7 days", "Within 30 days", "Flexible"];
const AREA = ["Rock Hill", "Charlotte", "Either"];

const CONFIRM = [
  { k: "adult", t: "My client is 18 or older." },
  { k: "consent", t: "My client agreed to this referral and to you contacting them." },
  { k: "shared", t: "My client knows this is a shared house: their own private or shared bedroom, with a shared kitchen, living room and laundry." },
  { k: "rules", t: `My client has seen the house rules (${HOUSE_RULES.map((r) => r.t.toLowerCase()).join(", ")}) and agrees to follow them.` },
  { k: "housing", t: "I understand you provide housing only: no nursing, medication help, personal care or overnight staff. Any support my client uses comes from their own providers." },
] as const;
type ConfirmKey = (typeof CONFIRM)[number]["k"];

const LIMIT = { short: 80, email: 120, phone: 30, notes: 400 };
const MESSAGE_MAX = 1000;

type Fields = {
  org: string;
  orgType: string;
  name: string;
  title: string;
  phone: string;
  email: string;
  first: string;
  last: string;
  clientPhone: string;
  staying: string[];
  room: string;
  when: string;
  area: string;
  funding: string[];
  income: string;
  notes: string;
  website: string; // honeypot
};
const BLANK: Fields = {
  org: "", orgType: "", name: "", title: "", phone: "", email: "", first: "", last: "", clientPhone: "",
  staying: [], room: "", when: "", area: "", funding: [], income: "", notes: "", website: "",
};

const digits = (s: string) => s.replace(/\D/g, "");
const okPhone = (s: string) => digits(s).length >= 10 && digits(s).length <= 15 && !/[^\d\s()+.\-x]/i.test(s);
const okEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s);

/** What's missing, as [field, message], or null when it can be sent. */
function problem(f: Fields, ok: Record<ConfirmKey, boolean>, certified: boolean): [string, string] | null {
  if (!f.org.trim()) return ["org", "Add your organization's name."];
  if (!f.orgType) return ["orgType", "Pick your organization type."];
  if (!f.name.trim()) return ["name", "Add your name."];
  if (!okPhone(f.phone)) return ["phone", "Add a phone number we can call you back on."];
  if (!okEmail(f.email.trim())) return ["email", "Check your email address."];
  if (!f.first.trim()) return ["first", "Add your client's first name."];
  if (!/^[A-Za-z]$/.test(f.last)) return ["last", "Add your client's last initial."];
  if (f.clientPhone.trim() && !okPhone(f.clientPhone)) return ["clientPhone", "Check your client's phone number, or leave it empty."];
  if (!f.room) return ["room", "Pick a room type."];
  if (!f.when) return ["when", "Pick a move-in timeline."];
  const missing = CONFIRM.find((c) => !ok[c.k]);
  if (missing) return [`c-${missing.k}`, "Tick each confirmation before you send."];
  if (!certified) return ["certify", "Tick the box to confirm the information is accurate."];
  return null;
}

/** The referral as one CoBunk message: short labelled lines, notes last and cut to fit. */
function message(f: Fields) {
  const line = (k: string, v: string) => (v ? `${k}: ${v}` : "");
  const head = [
    `Referral from ${f.org.trim()} (${f.orgType})${f.title.trim() ? `, ${f.title.trim()}` : ""}`,
    line("Client", `${f.first.trim()} ${f.last.toUpperCase()}.${f.clientPhone.trim() ? `, ${f.clientPhone.trim()}` : ""}`),
    line("Staying now", f.staying.join(", ")),
    line("Wants", [f.room, f.when, f.area && `area: ${f.area}`].filter(Boolean).join(", ")),
    line("Rent from", [f.funding.join(", "), f.income && `about $${Number(f.income).toLocaleString("en-US")}/month`].filter(Boolean).join("; ")),
    "Confirmed: 18+, client consent, shared living, house rules, housing only, info accurate",
  ].filter(Boolean).join("\n");
  const room = MESSAGE_MAX - head.length - 8;
  const notes = f.notes.trim().replace(/\s+/g, " ").slice(0, Math.max(0, room));
  return notes ? `${head}\nNotes: ${notes}` : head;
}

// ---------- pieces ----------

const INPUT =
  "mt-2 block w-full rounded-2xl border-0 bg-white px-4 py-3.5 text-base text-ink outline-none ring-1 ring-line transition placeholder:text-ink/35 focus:ring-2 focus:ring-forest aria-[invalid=true]:ring-2 aria-[invalid=true]:ring-terra";
const CHIP =
  "flex cursor-pointer items-center gap-2 rounded-full bg-white px-4 py-2.5 text-sm font-medium ring-1 ring-line transition hover:ring-forest has-[:checked]:bg-forest has-[:checked]:text-paper has-[:checked]:ring-forest has-[:focus-visible]:outline has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-terra";

function Part({ n, title, hint, children }: { n: number; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="border-t border-line pt-8 first:border-t-0 first:pt-0">
      <fieldset className="min-w-0">
        <legend className="float-left flex w-full items-baseline gap-3 text-2xl font-bold tracking-[-0.035em]">
          <span className="font-mono text-sm text-terra">{String(n).padStart(2, "0")}</span>
          {title}
        </legend>
        {hint ? <p className="clear-left pt-2 text-ink/65">{hint}</p> : null}
        <div className="clear-left grid gap-5 pt-6">{children}</div>
      </fieldset>
    </div>
  );
}

function Field({
  id, label, optional, children,
}: { id: string; label: string; optional?: boolean; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="text-sm font-semibold">
        {label} {optional ? <span className="font-normal text-muted">(optional)</span> : null}
      </label>
      {children}
    </div>
  );
}

function Choices({
  name, legend, options, value, onChange, invalid,
}: { name: string; legend: string; options: string[]; value: string; onChange: (v: string) => void; invalid?: boolean }) {
  return (
    <fieldset id={name} aria-invalid={invalid || undefined} tabIndex={-1} className="rounded-2xl outline-none aria-[invalid=true]:ring-2 aria-[invalid=true]:ring-terra aria-[invalid=true]:ring-offset-4 aria-[invalid=true]:ring-offset-card">
      <legend className="text-sm font-semibold">{legend}</legend>
      <div className="mt-3 flex flex-wrap gap-2">
        {options.map((o) => (
          <label key={o} className={CHIP}>
            <input type="radio" name={name} value={o} checked={value === o} onChange={() => onChange(o)} className="sr-only" />
            {o}
          </label>
        ))}
      </div>
    </fieldset>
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
        Text or call with your client&rsquo;s first name and last initial, their move-in timeline, and how rent will be
        paid. {BRAND.replyPromise}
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
  const [ok, setOk] = useState<Record<ConfirmKey, boolean>>({ adult: false, consent: false, shared: false, rules: false, housing: false });
  const [certified, setCertified] = useState(false);
  const [bad, setBad] = useState<[string, string] | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const started = useRef(0);
  const done = useRef<HTMLDivElement>(null);
  useEffect(() => { started.current = Date.now(); }, []);
  useEffect(() => { if (sent) done.current?.focus(); }, [sent]);

  if (!live) return <ReachUs applyUrl={link?.applyUrl} />;

  const set = <K extends keyof Fields>(k: K, v: Fields[K]) => { setF((x) => ({ ...x, [k]: v })); setBad(null); };
  const toggleFunding = (v: string) => set("funding", f.funding.includes(v) ? f.funding.filter((x) => x !== v) : [...f.funding, v]);
  const toggleStaying = (v: string) => set("staying", f.staying.includes(v) ? f.staying.filter((x) => x !== v) : [...f.staying, v]);
  const isBad = (k: string) => bad?.[0] === k || undefined;
  const fid = (k: string) => `${id}-${k}`;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const p = problem(f, ok, certified);
    if (p) {
      setBad(p);
      const el = document.getElementById(p[0].startsWith("c-") || p[0] === "certify" || p[0] === "room" || p[0] === "when" ? p[0] : fid(p[0]));
      el?.focus({ preventScroll: true });
      el?.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orgId: link.orgId,
          kind: "caseworker",
          name: f.name.trim().slice(0, LIMIT.short),
          email: f.email.trim(),
          phone: f.phone.trim(),
          moveIn: "",
          city: "",
          message: message(f),
          // The same answers, field by field, so CoBunk puts the client on the waitlist from this caseworker.
          referral: {
            org: f.org.trim(), orgType: f.orgType, title: f.title.trim(),
            first: f.first.trim(), last: f.last, clientPhone: f.clientPhone.trim(),
            staying: f.staying, room: f.room, when: f.when, area: f.area,
            funding: f.funding, income: Number(f.income) || 0, notes: f.notes.trim(),
          },
          textOk: false,
          website: f.website,
          elapsed: Date.now() - started.current,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (res.ok && body.ok) setSent(f.first.trim());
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
          Referral sent for {sent}.
        </h2>
        <p className="mt-4 max-w-lg text-lg text-paper/85">
          We&rsquo;ll call you within one business day to talk about open rooms and next steps.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => { setF(BLANK); setOk({ adult: false, consent: false, shared: false, rules: false, housing: false }); setCertified(false); setSent(null); started.current = Date.now(); }}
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

  const text = (k: keyof Fields, label: string, o: { type?: string; auto?: string; optional?: boolean; max?: number; mode?: React.HTMLAttributes<HTMLInputElement>["inputMode"]; placeholder?: string } = {}) => (
    <Field id={fid(k)} label={label} optional={o.optional}>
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
        value={f[k] as string}
        onChange={(e) => set(k, e.target.value as never)}
        className={INPUT}
      />
    </Field>
  );

  return (
    <form onSubmit={submit} noValidate className="relative rounded-[28px] bg-card p-6 ring-1 ring-line sm:p-9">
      <div className="grid gap-10">
        <Part n={1} title="About you">
          <div className="grid gap-5 sm:grid-cols-2">
            {text("org", "Organization", { auto: "organization" })}
            <Field id={fid("orgType")} label="Organization type">
              <select id={fid("orgType")} value={f.orgType} aria-invalid={isBad("orgType")} onChange={(e) => set("orgType", e.target.value)} className={INPUT}>
                <option value="">Choose one</option>
                {ORG_TYPES.map((o) => <option key={o}>{o}</option>)}
              </select>
            </Field>
            {text("name", "Your name", { auto: "name" })}
            {text("title", "Job title", { auto: "organization-title", optional: true })}
            {text("phone", "Phone", { type: "tel", auto: "tel", mode: "tel", max: LIMIT.phone })}
            {text("email", "Email", { type: "email", auto: "email", mode: "email", max: LIMIT.email })}
          </div>
        </Part>

        <Part n={2} title="Your client" hint="Just enough for us to reach them. Please leave out diagnoses, medical details and records.">
          <div className="grid gap-5 sm:grid-cols-[1fr_9rem_1fr]">
            {text("first", "First name")}
            <Field id={fid("last")} label="Last initial">
              <input
                id={fid("last")}
                maxLength={1}
                autoComplete="off"
                required
                aria-invalid={isBad("last")}
                value={f.last}
                onChange={(e) => set("last", e.target.value.replace(/[^A-Za-z]/g, "").slice(0, 1).toUpperCase())}
                className={INPUT}
              />
            </Field>
            {text("clientPhone", "Their phone", { type: "tel", mode: "tel", max: LIMIT.phone, optional: true })}
          </div>
        </Part>

        <Part n={3} title="Where they're staying now" hint="Optional. Tick all that apply. It helps us plan the move.">
          <div className="flex flex-wrap gap-2">
            {STAYING.map((o) => (
              <label key={o} className={CHIP}>
                <input type="checkbox" checked={f.staying.includes(o)} onChange={() => toggleStaying(o)} className="sr-only" />
                {o}
              </label>
            ))}
          </div>
        </Part>

        <Part n={4} title="What they're looking for">
          <Choices name="room" legend="Room type" options={ROOM} value={f.room} onChange={(v) => set("room", v)} invalid={isBad("room")} />
          <Choices name="when" legend="Move-in timeline" options={WHEN} value={f.when} onChange={(v) => set("when", v)} invalid={isBad("when")} />
          <Choices name="area" legend="Area (optional)" options={AREA} value={f.area} onChange={(v) => set("area", v)} />
        </Part>

        <Part n={5} title="How rent will be paid" hint="Optional. Tick all that apply. Every lawful source counts, and we send programs the paperwork they need.">
          <div className="flex flex-wrap gap-2">
            {FUNDING.map((o) => (
              <label key={o} className={CHIP}>
                <input type="checkbox" checked={f.funding.includes(o)} onChange={() => toggleFunding(o)} className="sr-only" />
                {o}
              </label>
            ))}
          </div>
          <div className="max-w-xs">
            <Field id={fid("income")} label="Monthly income, in dollars" optional>
              <input id={fid("income")} inputMode="numeric" autoComplete="off" value={f.income} onChange={(e) => set("income", e.target.value.replace(/\D/g, "").slice(0, 6))} className={INPUT} />
            </Field>
          </div>
        </Part>

        <Part n={6} title="Please confirm" hint="Each of these, so we're starting from the same page.">
          <div className="grid gap-3">
            {CONFIRM.map((c) => (
              <Tick key={c.k} id={`c-${c.k}`} checked={ok[c.k]} invalid={isBad(`c-${c.k}`)} onChange={(v) => { setOk((x) => ({ ...x, [c.k]: v })); setBad(null); }}>
                {c.t}
              </Tick>
            ))}
          </div>
        </Part>

        <Part n={7} title="Anything else" hint="Timing, a preferred area, the best hours to call. No diagnoses or medical details, please.">
          <Field id={fid("notes")} label="Notes" optional>
            <textarea
              id={fid("notes")}
              rows={4}
              maxLength={LIMIT.notes}
              value={f.notes}
              onChange={(e) => set("notes", e.target.value)}
              aria-describedby={`${id}-count`}
              className={`${INPUT} resize-y`}
            />
            <p id={`${id}-count`} className="mt-1.5 text-right font-mono text-xs text-muted">
              {f.notes.length} / {LIMIT.notes}
            </p>
          </Field>
        </Part>

        {/* honeypot: hidden from people, so it stays empty */}
        <div className="absolute -left-[9999px] h-px w-px overflow-hidden" aria-hidden="true">
          <label htmlFor={fid("website")}>Leave this empty</label>
          <input id={fid("website")} name="website" tabIndex={-1} autoComplete="off" value={f.website} onChange={(e) => set("website", e.target.value)} />
        </div>

        <div className="border-t border-line pt-8">
          <Tick id="certify" checked={certified} invalid={isBad("certify")} onChange={(v) => { setCertified(v); setBad(null); }}>
            I confirm this information is accurate to the best of my knowledge, and I&rsquo;m sharing it with my
            client&rsquo;s permission.
          </Tick>
          <p className="mt-4 text-sm text-muted">
            By sending, you agree to our{" "}
            <Link href="/privacy" className="underline underline-offset-2 hover:text-ink">Privacy Policy</Link> and{" "}
            <Link href="/terms" className="underline underline-offset-2 hover:text-ink">Terms</Link>.
          </p>
          <p id={`${id}-err`} role="alert" aria-live="assertive" className="mt-4 min-h-6 font-semibold text-terra">
            {bad?.[1] ?? ""}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-4">
            <button
              type="submit"
              disabled={busy}
              className="group inline-flex items-center gap-2 rounded-full bg-forest px-8 py-4 text-lg font-semibold text-paper transition hover:bg-ink disabled:opacity-60"
            >
              {busy ? "Sending…" : "Submit referral"}
              <span className="transition group-hover:translate-x-1" aria-hidden="true">&rarr;</span>
            </button>
            <span className="text-sm text-muted">{BRAND.replyPromise}</span>
          </div>
        </div>
      </div>
    </form>
  );
}
