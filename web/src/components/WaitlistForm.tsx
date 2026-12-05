"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useId, useRef, useState } from "react";
import { BRAND } from "@/content/site";

// The waitlist sign-up that opens in place when every room is taken. It posts a "room" inquiry to CoBunk's
// webForm function, which puts the person on the waitlist with a move-in date worked out from their answer.
// Without the CoBunk settings it falls back to the contact section, as the button did before.

const ENDPOINT = process.env.NEXT_PUBLIC_REFERRAL_ENDPOINT ?? "";
const FORM_URL = process.env.NEXT_PUBLIC_CONTACT_FORM_URL ?? "";

function orgId(): string {
  try {
    return new URL(FORM_URL).pathname.match(/\/form\/([A-Za-z0-9_-]{1,80})\/?$/)?.[1] ?? "";
  } catch {
    return "";
  }
}

// The same choices CoBunk accepts (functions/src/webform.ts MOVE_IN).
const WHEN = ["Now", "Within 30 days", "1–3 months", "Just looking"] as const;

type Fields = { name: string; phone: string; email: string; moveIn: string; website: string };
const BLANK: Fields = { name: "", phone: "", email: "", moveIn: "", website: "" };

function problem(f: Fields): [keyof Fields, string] | null {
  if (!f.name.trim()) return ["name", "Add your name."];
  const phone = f.phone.trim();
  const email = f.email.trim();
  if (!phone && !email) return ["phone", "Add a phone number or an email so we can reach you."];
  const digits = phone.replace(/\D/g, "");
  if (phone && (digits.length < 10 || digits.length > 15)) return ["phone", "Check your phone number."];
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return ["email", "Check your email address."];
  if (!f.moveIn) return ["moveIn", "Pick when you need to move in."];
  return null;
}

export default function WaitlistForm() {
  const org = orgId();
  const live = !!ENDPOINT && !!org;
  const id = useId();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState<Fields>(BLANK);
  const [bad, setBad] = useState<[string, string] | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const started = useRef(0);
  const first = useRef<HTMLInputElement>(null);
  const done = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      started.current = Date.now();
      first.current?.focus({ preventScroll: true });
    }
  }, [open]);
  useEffect(() => { if (sent) done.current?.focus(); }, [sent]);

  const join = "rounded-full bg-ink px-5 py-2.5 text-sm font-semibold text-paper hover:bg-forest";

  if (!live) {
    return <a href="#contact" className={join}>Join the waitlist →</a>;
  }

  const set = <K extends keyof Fields>(k: K, v: Fields[K]) => { setF((x) => ({ ...x, [k]: v })); setBad(null); };
  const fid = (k: string) => `${id}-${k}`;
  const field = "mt-1.5 block w-full rounded-xl bg-paper px-4 py-3 text-base ring-1 ring-line outline-none focus:ring-2 focus:ring-forest";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const p = problem(f);
    if (p) {
      setBad(p);
      document.getElementById(fid(p[0]))?.focus();
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orgId: org,
          kind: "room",
          name: f.name.trim().slice(0, 80),
          email: f.email.trim(),
          phone: f.phone.trim(),
          moveIn: f.moveIn,
          city: "",
          message: "Joined the waitlist from the website: every room was taken.",
          textOk: false,
          website: f.website,
          elapsed: Date.now() - started.current,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (res.ok && body.ok) setSent(true);
      else setBad(["send", body.error || "Something went wrong. Try again in a minute, or text or call us."]);
    } catch {
      setBad(["send", "We couldn't reach the server. Check your connection and try again, or text or call us."]);
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <div ref={done} tabIndex={-1} role="status" aria-live="polite" className="flex w-full items-center gap-4 rounded-2xl bg-forest p-5 text-paper outline-none">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-sun text-lg font-bold text-ink" aria-hidden="true">✓</span>
        <span>
          <span className="block text-lg font-bold tracking-[-0.03em]">You&apos;re on the waitlist</span>
          <span className="block text-sm text-paper/85">We&apos;ll reach out first when a room opens. {BRAND.replyPromise}</span>
        </span>
      </div>
    );
  }

  return (
    <>
      {!open ? (
        <button type="button" onClick={() => setOpen(true)} aria-expanded={false} className={join}>
          Join the waitlist →
        </button>
      ) : null}
      <AnimatePresence initial={false}>
        {open ? (
          <motion.form
            key="waitlist"
            onSubmit={submit}
            noValidate
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            transition={{ duration: 0.3 }}
            className="w-full overflow-hidden"
            aria-label="Join the waitlist"
          >
            <div className="grid gap-4 rounded-2xl bg-paper-2 p-5 sm:grid-cols-2 sm:p-6">
              <label className="text-sm font-semibold sm:col-span-2" htmlFor={fid("name")}>
                Your name
                <input ref={first} id={fid("name")} autoComplete="name" value={f.name} onChange={(e) => set("name", e.target.value)} aria-invalid={bad?.[0] === "name" || undefined} className={field} />
              </label>
              <label className="text-sm font-semibold" htmlFor={fid("phone")}>
                Phone
                <input id={fid("phone")} type="tel" inputMode="tel" autoComplete="tel" value={f.phone} onChange={(e) => set("phone", e.target.value)} aria-invalid={bad?.[0] === "phone" || undefined} className={field} />
              </label>
              <label className="text-sm font-semibold" htmlFor={fid("email")}>
                Email <span className="font-normal text-muted">(or phone)</span>
                <input id={fid("email")} type="email" autoComplete="email" value={f.email} onChange={(e) => set("email", e.target.value)} aria-invalid={bad?.[0] === "email" || undefined} className={field} />
              </label>
              <fieldset className="sm:col-span-2">
                <legend className="text-sm font-semibold">When do you need to move in?</legend>
                <div className="mt-2 flex flex-wrap gap-2">
                  {WHEN.map((w, i) => (
                    <button
                      key={w}
                      id={i === 0 ? fid("moveIn") : undefined}
                      type="button"
                      aria-pressed={f.moveIn === w}
                      onClick={() => set("moveIn", w)}
                      className={`rounded-full px-4 py-2 text-sm font-semibold ring-1 transition ${f.moveIn === w ? "bg-forest text-paper ring-forest" : "bg-card ring-line hover:ring-ink"}`}
                    >
                      {w}
                    </button>
                  ))}
                </div>
              </fieldset>
              <div className="absolute -left-[9999px]" aria-hidden="true">
                <label htmlFor={fid("website")}>Leave this empty</label>
                <input id={fid("website")} tabIndex={-1} autoComplete="off" value={f.website} onChange={(e) => set("website", e.target.value)} />
              </div>
              {bad ? (
                <p role="alert" className="text-sm font-semibold text-terra-2 sm:col-span-2">{bad[1]}</p>
              ) : null}
              <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
                <button type="submit" disabled={busy} className="rounded-full bg-forest px-6 py-3 font-semibold text-paper hover:bg-forest-2 disabled:opacity-60">
                  {busy ? "Adding you…" : "Put me on the waitlist"}
                </button>
                <button type="button" onClick={() => { setOpen(false); setBad(null); }} className="text-sm font-semibold text-muted underline-offset-4 hover:underline">
                  Cancel
                </button>
              </div>
            </div>
          </motion.form>
        ) : null}
      </AnimatePresence>
    </>
  );
}
