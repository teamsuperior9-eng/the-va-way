"use client";

import Link from "next/link";
import { useRouteParam } from "@/lib/native-app";
import { usePartner } from "@/lib/partner-app";
import { CLIENT_STEPS, shortDay } from "@/lib/partner-clients";
import { EmptyState, MIcon, Pill, Ring, SectionTitle, usd } from "@/components/member/kit";
import { ClientTracker, VerticalTracker, initials } from "@/components/partner/kit";
import { PayArt } from "@/components/partner/art";

export default function ClientPage() {
  const p = usePartner();
  // /partner/clients/{id} on the website; ?id= in the partner app (useRouteParam).
  const id = useRouteParam("id");
  const c = p.clients.find((x) => x.id === id);

  if (!c) {
    return (
      <>
        <Back />
        <EmptyState icon="user" title="That client isn't here" text="They may have been referred from another account, or the team removed the referral." action={<Link href="/partner/clients" className="btn mp-tap">See your clients</Link>} />
      </>
    );
  }
  const done = c.track.filter((s) => s === "done").length;
  const open = c.pay.filter((x) => !x.paidAt);

  return (
    <>
      <Back />
      <section className={`mp-hero mp-rise ${c.stage === "declined" || c.stage === "withdrew" ? "late" : ""}`} aria-label={c.name}>
        <div className="mp-drift-a absolute -right-12 -top-14 h-48 w-48 rounded-full bg-white/10 blur-2xl" aria-hidden="true" />
        <div className="relative flex flex-col gap-4 p-5 lg:p-7">
          <div className="flex items-start gap-4">
            <span className="flex h-14 w-14 flex-none items-center justify-center rounded-full bg-white/15 text-[18px] font-extrabold text-[var(--gold)] ring-2 ring-white/20">{initials(c.name)}</span>
            <div className="min-w-0 flex-1">
              <h1 className="mp-title truncate text-[24px] text-white lg:text-[30px]">{c.name}</h1>
              <p className="mt-0.5 text-[13px] text-white/75">Referred {shortDay(c.sentOn)}</p>
              <span className="mt-2 inline-flex rounded-full bg-white/15 px-2.5 py-1 text-[12px] font-bold">{c.status}</span>
            </div>
            {c.track.length ? (
              <Ring value={done / CLIENT_STEPS.length} size={76} stroke={7} color="#ffffff" track="rgba(255,255,255,.18)" glow label={`${done} of ${CLIENT_STEPS.length} steps done`}>
                <span className="mp-num mp-title text-[19px] text-white">{done}/{CLIENT_STEPS.length}</span>
                <span className="text-[9px] font-semibold text-white/75">steps</span>
              </Ring>
            ) : null}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="mp-glass px-3 py-2.5">
              <span className="block text-[11px] text-white/70">{c.stage === "housed" ? "Moved in" : "Move-in"}</span>
              <span className="block text-[15px] font-extrabold">{c.stage === "housed" ? (c.movedInOn ? shortDay(c.movedInOn) : "Done") : c.moveIn ? shortDay(c.moveIn) : "Not set yet"}</span>
            </div>
            <div className="mp-glass px-3 py-2.5">
              <span className="block text-[11px] text-white/70">Where</span>
              <span className="block truncate text-[15px] font-extrabold">{c.near ?? "Bed not chosen yet"}</span>
            </div>
          </div>
          {c.track.length ? <div className="rounded-[20px] bg-white p-3 pt-4 text-[var(--ink)]"><ClientTracker c={c} /></div> : null}
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-5">
          {c.stage === "active" ? (
            <section className="flex flex-col gap-2" aria-label="What's still needed">
              <SectionTitle>What&apos;s still needed</SectionTitle>
              {c.needs.length ? (
                <ul className="mp-card divide-y divide-[#eef2f0]">
                  {c.needs.map((n, i) => (
                    <li key={n} className="mp-slide flex items-center gap-3 px-4 py-3" style={{ ["--i" as string]: i }}>
                      <span className="flex h-7 w-7 flex-none items-center justify-center rounded-full border-2 border-dashed border-[#cbd6d2]" aria-hidden="true" />
                      <span className="flex-1 text-[14px] font-semibold">{n}</span>
                    </li>
                  ))}
                  <li className="px-4 py-3 text-[12.5px] text-[var(--muted)]">Can you help with any of these? <Link className="mp-link" href="/partner/messages">Message the team</Link></li>
                </ul>
              ) : (
                <div className="mp-card flex items-center gap-3 p-4">
                  <span className="mp-ico g h-10 w-10"><MIcon name="checkCircle" size={20} /></span>
                  <span className="text-[14px]"><b>Nothing missing.</b> <span className="text-[var(--muted)]">The team has what it needs for this step.</span></span>
                </div>
              )}
            </section>
          ) : null}

          <section className="flex flex-col gap-2" aria-label="Every step">
            <SectionTitle>Every step</SectionTitle>
            <div className="mp-card pad">
              {c.track.length ? <VerticalTracker c={c} /> : <p className="text-[14px] text-[var(--muted)]">The steps show here the next time the team opens CoBunk.</p>}
            </div>
          </section>
        </div>

        <div className="flex min-w-0 flex-col gap-5">
          <section className="flex flex-col gap-2" aria-label="Payments">
            <SectionTitle>Hold &amp; deposit</SectionTitle>
            {c.pay.length ? (
              <ul className="flex flex-col gap-2">
                {c.pay.map((x, i) => {
                  const late = !x.paidAt && !!x.dueOn && x.dueOn < p.today;
                  return (
                    <li key={x.token} className="mp-card mp-rise flex items-center gap-3 p-3" style={{ ["--i" as string]: i }}>
                      <PayArt size={52} paid={!!x.paidAt} />
                      <div className="min-w-0 flex-1">
                        <b className="block text-[14px]">{x.kind === "deposit" ? "Deposit" : "Hold payment"} · <span className="mp-num">{usd(x.amount)}</span></b>
                        <span className="block text-[12.5px] text-[var(--muted)]">{x.paidAt ? `Paid ${shortDay(x.paidAt)}` : x.dueOn ? `Due ${shortDay(x.dueOn)}` : "Waiting"}</span>
                      </div>
                      {x.paidAt ? <Pill tone="g">Paid</Pill> : <a href={`/pay/${x.token}`} target="_blank" rel="noopener" className={`btn sm mp-tap ${late ? "danger" : "pri"}`}>Pay</a>}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="mp-card p-4 text-[13.5px] text-[var(--muted)]">No pay links yet. When the team sends a hold payment or deposit link, it shows here so your agency can pay it by card.</div>
            )}
            {open.length ? <p className="text-[12px] text-[var(--faint)]">Pay opens a secure page. Cards go through the company&apos;s own payment account.</p> : null}
          </section>

          <section className="flex flex-col gap-2" aria-label="Documents">
            <SectionTitle>Documents</SectionTitle>
            {c.docs.length ? (
              <ul className="mp-card divide-y divide-[#eef2f0]">
                {c.docs.map((d) => (
                  <li key={`${d.title}${d.sentOn}`} className="flex items-center gap-3 px-4 py-3">
                    <span className={`mp-ico ${d.signed ? "g" : "y"} h-9 w-9`}><MIcon name={d.signed ? "checkCircle" : "pen"} size={17} /></span>
                    <span className="min-w-0 flex-1"><b className="block truncate text-[14px]">{d.title}</b><span className="text-[12.5px] text-[var(--muted)]">{d.signed ? `Signed${d.signedOn ? ` ${shortDay(d.signedOn)}` : ""}` : `Sent to ${c.name.split(" ")[0]} ${shortDay(d.sentOn)}`}</span></span>
                    <span className={`chip ${d.signed ? "g" : "y"}`}>{d.signed ? "Signed" : "Waiting"}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="mp-card p-4 text-[13.5px] text-[var(--muted)]">Nothing sent for signing yet. The membership agreement shows here once it&apos;s sent to your client.</div>
            )}
          </section>
        </div>
      </div>
    </>
  );
}

function Back() {
  return <Link href="/partner/clients" className="mp-link w-fit"><MIcon name="left" size={15} /> Your clients</Link>;
}
