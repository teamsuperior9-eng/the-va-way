"use client";

// Partner portal › Open beds: how this partner hears about open beds (email, text, here), each their own
// choice, and the latest bed alerts. The housing company sends them (alerts.ts, alerts-send.ts).

import { useState } from "react";
import { usePartner } from "@/lib/partner-app";
import { PARTNER_DEFAULT, type PartnerAlerts } from "@/lib/alerts";
import { SectionTitle } from "@/components/member/kit";

function Switch({ on, onChange, busy, label }: { on: boolean; onChange: (v: boolean) => void; busy?: boolean; label: string }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={busy} onClick={() => onChange(!on)} className="mp-switch mp-tap" />;
}

const when = (iso: string) => new Date(iso).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export function BedAlerts() {
  const p = usePartner();
  const saved = p.page.alerts;
  const [mine, setMine] = useState<PartnerAlerts | null>(null);
  const cur: PartnerAlerts = mine ?? { ...PARTNER_DEFAULT, ...(saved ? { email: saved.email, text: saved.text, app: saved.app, weekly: saved.weekly === true } : {}) };
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [askPhone, setAskPhone] = useState(false);
  const [phone, setPhone] = useState("");

  const save = async (patch: Partial<PartnerAlerts> & { phone?: string }) => {
    setBusy(true);
    setMsg(null);
    try {
      await p.setAlerts(patch);
      const { phone: _p, ...choice } = patch;
      void _p;
      setMine({ ...cur, ...choice });
      setAskPhone(false);
      setMsg({ ok: true, text: "Saved." });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  const turnText = (on: boolean) => {
    if (on && !saved?.phoneEnd) { setAskPhone(true); return; }
    void save({ text: on });
  };

  const latest = p.page.bedAlerts ?? [];
  const rows: { k: keyof PartnerAlerts; label: string; sub: string; onChange: (v: boolean) => void }[] = [
    { k: "email", label: "Email", sub: saved?.emailTo ? `To ${saved.emailTo}` : "The team doesn't have your email yet.", onChange: (v) => void save({ email: v }) },
    { k: "text", label: "Text", sub: saved?.phoneEnd ? `To your mobile ending ${saved.phoneEnd}. Reply STOP any time.` : "Add your mobile number to get texts.", onChange: turnText },
    { k: "app", label: "Here in your portal", sub: "The latest show below.", onChange: (v) => void save({ app: v }) },
    {
      k: "weekly", label: "Weekly email with current openings",
      sub: !saved?.emailTo ? "The team doesn't have your email yet." : cur.email ? `Every Monday, every open bed, to ${saved.emailTo}.` : "Every Monday. Turn on Email above to get it.",
      onChange: (v) => void save({ weekly: v }),
    },
  ];

  return (
    <section className="mp-card flex flex-col gap-3 p-4" aria-labelledby="bed-alerts">
      <SectionTitle id="bed-alerts">Bed alerts</SectionTitle>
      <p className="-mt-1 text-[13px] text-[var(--muted)]">Hear the moment a bed opens, so your client gets the first look. Choose how.</p>
      <ul className="flex flex-col">
        {rows.map((r) => (
          <li key={r.k} className="flex items-center gap-3 border-t border-[#eef2f0] py-3 first:border-t-0">
            <div className="min-w-0 flex-1">
              <b className="block text-[14.5px]">{r.label}</b>
              <span className="text-[12.5px] text-[var(--muted)]">{r.sub}</span>
            </div>
            <Switch on={cur[r.k]} onChange={r.onChange} busy={busy} label={r.k === "app" ? "Bed alerts in your portal" : r.k === "weekly" ? "Weekly email with current openings" : `Bed alerts by ${r.label.toLowerCase()}`} />
          </li>
        ))}
      </ul>
      {askPhone ? (
        <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); void save({ text: true, phone }); }}>
          <label className="pp-field min-w-[200px] flex-1">Your mobile number
            <input type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(555) 123-4567" />
          </label>
          <button className="mp-big mp-tap px-4" type="submit" disabled={busy || phone.replace(/\D/g, "").length < 10}>Text me</button>
          <button className="btn sm" type="button" onClick={() => setAskPhone(false)}>Cancel</button>
          <p className="w-full text-[12px] text-[var(--faint)]">By turning on texts you agree to get bed alerts from {p.page.orgName} by text. Message and data rates may apply. Reply STOP to stop.</p>
        </form>
      ) : null}
      {msg ? <p role={msg.ok ? "status" : "alert"} className={`text-[13px] font-semibold ${msg.ok ? "text-[var(--acc-ink)]" : "text-[#b42318]"}`}>{msg.text}</p> : null}

      {cur.app && latest.length ? (
        <div className="flex flex-col gap-2 border-t border-[#eef2f0] pt-3">
          <b className="text-[13.5px]">Latest</b>
          <ul className="flex flex-col gap-2">
            {latest.map((a) => (
              <li key={`${a.at}${a.title}`} className="rounded-[12px] bg-[#f3f8f6] px-3 py-2">
                <b className="block text-[13.5px]">{a.title}</b>
                {a.body ? <span className="block whitespace-pre-line text-[12.5px] text-[var(--muted)]">{a.body}</span> : null}
                <span className="text-[11.5px] text-[var(--faint)]">{when(a.at)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
