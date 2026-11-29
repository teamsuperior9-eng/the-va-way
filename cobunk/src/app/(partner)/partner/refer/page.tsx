"use client";

import Link from "next/link";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { usePartner } from "@/lib/partner-app";
import { BLANK_REFERRAL, INCOME, referralProblem, type ReferralInput } from "@/lib/partner";
import { usePublicApplication } from "@/lib/application-store";
import { applicationUrl } from "@/lib/member-application";
import { formOrigin } from "@/lib/web-form-store";
import { EmptyState, MIcon, PageHeader, Segmented, usd } from "@/components/member/kit";
import { SpotArt } from "@/components/member/art";
import { OpenBedsHouse } from "@/components/partner/art";

export default function ReferPage() {
  return <Suspense><Refer /></Suspense>;
}

type Way = "quick" | "application";

function Refer() {
  const p = usePartner();
  const params = useSearchParams();
  const houseId = params.get("h") ?? "";
  const [way, setWay] = useState<Way>(params.get("way") === "application" ? "application" : "quick");
  const bed = p.page.beds.find((b) => b.houseId === houseId);

  return (
    <>
      <PageHeader title="Refer a client" subtitle={`Two ways to send a client to ${p.page.orgName}. Either one puts them on the waitlist.`} />
      {bed ? (
        <div className="mp-card mp-rise flex items-center gap-3 p-3">
          <OpenBedsHouse open={bed.count} size={56} soon={bed.when !== "Open now"} />
          <div className="min-w-0 flex-1">
            <b className="block truncate text-[14.5px]">{bed.city} · near {bed.near}</b>
            <span className="text-[12.5px] text-[var(--muted)]">{bed.when} · {usd(bed.price)} / month</span>
          </div>
          <Link href="/partner/refer" className="text-[12.5px] font-bold text-[var(--faint)] underline">Any house</Link>
        </div>
      ) : null}
      <Segmented<Way> label="How to refer" value={way} onChange={setWay} options={[{ id: "quick", label: "Quick referral" }, { id: "application", label: "Member Application" }]} />
      {way === "quick" ? <QuickReferral houseLine={bed ? `Interested in the room near ${bed.near}, ${bed.city} (${bed.when.toLowerCase()}).` : ""} /> : <FullApplication houseId={bed ? houseId : ""} />}
    </>
  );
}

function QuickReferral({ houseLine }: { houseLine: string }) {
  const p = usePartner();
  const [f, setF] = useState<ReferralInput>(() => ({ ...BLANK_REFERRAL, note: houseLine }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const problem = referralProblem(f);
  const set = (patch: Partial<ReferralInput>) => { setF((x) => ({ ...x, ...patch })); setError(null); };

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      await p.sendReferral(f);
      setSent(f.first.trim());
      setF({ ...BLANK_REFERRAL });
      setTried(false);
    } catch (err) {
      setError((err as Error).message || "That didn't send. Try again.");
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <section className="mp-card mp-pop flex flex-col items-center gap-3 px-6 py-8 text-center" role="status" aria-live="polite">
        <div className="relative">
          <span className="mp-glow absolute inset-0 rounded-full bg-[#4fd1a1]/40 blur-xl" aria-hidden="true" />
          <span className="relative flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-b from-[#13a674] to-[#0b7a55] text-white shadow-[0_14px_28px_-12px_rgba(11,122,85,.9)]">
            <svg width="30" height="30" viewBox="0 0 24 24" aria-hidden="true"><path className="mp-check" d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </span>
        </div>
        <h2 className="mp-title text-[22px]">Referral sent for {sent}</h2>
        <p className="max-w-[340px] text-[14px] text-[var(--muted)]">
          {p.mode === "cloud" ? `${p.page.orgName} adds ${sent} to the waitlist when they open CoBunk, and you can follow each step under Clients.` : `${sent} is on the waitlist now. Follow each step under Clients.`}
        </p>
        <div className="mt-1 flex flex-wrap justify-center gap-2">
          <Link href="/partner/clients" className="btn pri mp-tap">See your clients</Link>
          <button type="button" className="btn mp-tap" onClick={() => setSent(null)}>Refer another client</button>
        </div>
      </section>
    );
  }

  const wrong = tried && problem ? fieldOf(problem) : null;
  const bad = (k: keyof ReferralInput) => wrong === k;

  return (
    <form className="mp-card pad mp-rise flex flex-col gap-4" onSubmit={send} noValidate>
      <div className="flex items-start gap-3">
        <span className="mp-ico g h-10 w-10"><MIcon name="send" size={18} /></span>
        <div>
          <h2 className="text-[16px]">Quick referral</h2>
          <p className="text-[13px] text-[var(--muted)]">A minute to fill in. The team calls your client to take it from there.</p>
        </div>
      </div>
      <div className="grid grid-cols-[1fr_110px] gap-3">
        <label className="pp-field">Client&apos;s first name<input value={f.first} maxLength={60} autoComplete="off" aria-invalid={bad("first") || undefined} onChange={(e) => set({ first: e.target.value })} /></label>
        <label className="pp-field">Last initial<input value={f.last} maxLength={1} autoComplete="off" aria-invalid={bad("last") || undefined} onChange={(e) => set({ last: e.target.value.replace(/[^A-Za-z]/g, "").slice(0, 1).toUpperCase() })} /></label>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="pp-field">Client&apos;s phone<input type="tel" inputMode="tel" value={f.phone} maxLength={30} aria-invalid={bad("phone") || undefined} onChange={(e) => set({ phone: e.target.value })} /></label>
        <label className="pp-field">Needs a bed by<input type="date" value={f.by} onChange={(e) => set({ by: e.target.value })} /></label>
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-[13px] font-bold text-[var(--muted)]">Where their monthly income comes from</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {INCOME.map((x) => (
            <button key={x} type="button" aria-pressed={f.income === x} className="pp-choice mp-tap" onClick={() => set({ income: f.income === x ? "" : x })}>{x}</button>
          ))}
        </div>
      </fieldset>
      <label className="pp-field">Monthly income, in dollars (optional)<input inputMode="numeric" value={f.amount} onChange={(e) => set({ amount: e.target.value.replace(/[^\d]/g, "").slice(0, 6) })} placeholder="1450" /></label>
      <label className="pp-field">Anything the team should know (optional)<textarea maxLength={1000} value={f.note} onChange={(e) => set({ note: e.target.value })} placeholder="Prefers ground floor. Can move in any weekday." /></label>
      <p className="flex gap-2 rounded-[14px] bg-[var(--gold-l)] p-3 text-[12.5px] text-[var(--gold-ink)]"><MIcon name="lock" size={16} className="mt-0.5 flex-none" /> Please don&apos;t include diagnoses or medical details. The team only needs what helps find the right bed.</p>
      {error ? <p role="alert" className="text-[13.5px] font-semibold text-[#b42318]">{error}</p> : null}
      <button type="submit" className="mp-big mp-tap" disabled={busy}>{busy ? "Sending…" : <><MIcon name="send" size={18} /> Send referral</>}</button>
    </form>
  );
}

/** Which field a problem is about, to mark it. */
function fieldOf(problem: string): keyof ReferralInput | null {
  if (problem.includes("first name")) return "first";
  if (problem.includes("last name")) return "last";
  if (problem.includes("phone")) return "phone";
  return null;
}

function FullApplication({ houseId }: { houseId: string }) {
  const p = usePartner();
  const [form] = usePublicApplication(p.orgId);
  const [origin, setOrigin] = useState("");
  // The address the form is served from is only known in the browser.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setOrigin(formOrigin()), []);
  const houses = useMemo(() => form?.houses ?? [], [form]);
  const link = (h?: string) => (origin ? `${applicationUrl(origin, p.orgId, h)}${h ? "&" : "?"}by=caseworker` : "#");

  if (form === undefined) return <div className="mp-card h-40 animate-pulse" aria-label="Loading" />;
  if (!form?.enabled) {
    return (
      <EmptyState icon="file" tone="y" title="The online application isn't on yet"
        text={`${p.page.orgName} hasn't turned on the Member Application link. Send a quick referral instead and the team will go through the application with your client.`} />
    );
  }
  const picked = houses.find((h) => h.id === houseId);
  return (
    <section className="mp-card mp-rise flex flex-col overflow-hidden">
      <div className="flex items-center gap-4 bg-gradient-to-br from-[#eef6ff] to-white p-4">
        <SpotArt kind="doc" size={72} />
        <div className="min-w-0">
          <h2 className="text-[16px]">Fill in the Member Application with your client</h2>
          <p className="text-[13px] text-[var(--muted)]">The same questions everyone answers. It opens with &quot;I&apos;m a caseworker filling this in for my client&quot; ticked, so the team can reach you too.</p>
        </div>
      </div>
      <ol className="flex flex-col gap-2 border-t border-[#eef2f0] p-4 text-[13.5px]">
        {["Sit down with your client, or call them.", "Answer each question for them, then have them read the acknowledgment.", "They type their name to sign, and you send it."].map((t, i) => (
          <li key={t} className="flex items-start gap-2.5"><span className="mp-num flex h-6 w-6 flex-none items-center justify-center rounded-full bg-[var(--mint)] text-[12px] font-extrabold text-[var(--acc-ink)]">{i + 1}</span><span className="pt-0.5">{t}</span></li>
        ))}
      </ol>
      <div className="flex flex-col gap-2 border-t border-[#eef2f0] p-4">
        {picked ? (
          <a href={link(picked.id)} target="_blank" rel="noopener" className="mp-big mp-tap no-underline"><MIcon name="file" size={18} /> Open it for {picked.name}</a>
        ) : null}
        <a href={link()} target="_blank" rel="noopener" className={`${picked ? "btn" : "mp-big"} mp-tap justify-center no-underline`}><MIcon name="file" size={18} /> {picked ? "Open it for any house" : "Open the Member Application"}</a>
        {houses.length > 1 && !picked ? (
          <details className="mt-1">
            <summary className="cursor-pointer text-[13px] font-bold text-[var(--muted)]">Or for one house</summary>
            <ul className="mt-2 flex flex-col gap-1.5">
              {houses.map((h) => (
                <li key={h.id}><a href={link(h.id)} target="_blank" rel="noopener" className="mp-tap flex items-center justify-between rounded-[14px] border border-[var(--line)] bg-white px-3 py-2.5 text-[14px] font-semibold no-underline">{h.name}<MIcon name="right" size={16} className="text-[var(--faint)]" /></a></li>
              ))}
            </ul>
          </details>
        ) : null}
      </div>
    </section>
  );
}
