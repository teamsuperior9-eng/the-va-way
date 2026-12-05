"use client";

// Settings › Alerts: for each alert (alerts.ts ALERT_DEFS), which team roles get it and how: in the app, by
// email, by text. Quiet hours hold texts until morning, except emergencies. Below, where your own texts go,
// who on the team can get them, and each referral partner's bed alerts.

import { Fragment, useEffect, useState } from "react";
import Link from "next/link";
import { useStore } from "@/lib/store";
import { updateSettings } from "@/lib/ops-fill";
import { useAccount } from "@/lib/cloud/auth";
import { firebase } from "@/lib/cloud/firebase";
import { watchTeam } from "@/lib/cloud/sync";
import { ROLE_LABEL, type Member } from "@/lib/cloud/team";
import { useMyPhone } from "@/lib/contact";
import { toE164 } from "../../../../../functions/src/sms";
import {
  ALERT_DEFS, ROLE_OWNER, TEAM_ROLES, bedAlertPartners, partnerAlertsOf, resetAlertRule, ruleOf, setAlertRule, setPartnerAlerts,
  type AlertChannel, type AlertGroup,
} from "@/lib/alerts";
import type { TaskOwner } from "@/lib/types";
import { TextField } from "@/components/ui";
import { playAlertSound, useAlertSoundSetting } from "@/lib/alert-sound";

const CH: { k: AlertChannel; label: string }[] = [
  { k: "app", label: "In the app" },
  { k: "email", label: "Email" },
  { k: "text", label: "Text" },
];
const GROUPS: AlertGroup[] = ["Houses", "Members", "Leads", "Money", "System"];
const SHORT: Record<TaskOwner, string> = { Owner: "Owner", VA: "VA", "House manager": "House manager", Bookkeeper: "Bookkeeper" };
const ZONES = ["America/New_York", "America/Chicago", "America/Denver", "America/Phoenix", "America/Los_Angeles", "America/Anchorage", "Pacific/Honolulu"];
const ZONE_LABEL: Record<string, string> = { "America/New_York": "Eastern", "America/Chicago": "Central", "America/Denver": "Mountain", "America/Phoenix": "Arizona", "America/Los_Angeles": "Pacific", "America/Anchorage": "Alaska", "Pacific/Honolulu": "Hawaii" };

export default function AlertsPage() {
  const { state, act } = useStore();
  const st = state.settings;
  const cloud = !!useAccount()?.orgId;

  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
      <section className="card !p-0">
        <div className="p-5 pb-2">
          <h3>Who gets what</h3>
          <p className="muted text-[14px]">Each alert goes to the roles you pick, the way you pick. You see yours under the bell, in Today › Alerts.</p>
        </div>
        <div className="overflow-x-auto"><table className="tbl">
          <thead><tr><th>Alert</th><th>Who gets it</th>{CH.map((c) => <th key={c.k} className="text-center">{c.label}</th>)}</tr></thead>
          <tbody>
            {GROUPS.map((g) => (
              <Fragment key={g}>
                <tr><td colSpan={5} className="!pb-1 !pt-4"><span className="faint text-[11.5px] font-extrabold uppercase tracking-[0.08em]">{g}</span></td></tr>
                {ALERT_DEFS.filter((d) => d.group === g).map((d) => {
                  const r = ruleOf(state, d.key);
                  const changed = !!st.alertRules?.[d.key];
                  return (
                    <tr key={d.key}>
                      <td className="min-w-[220px]">
                        <b className="block text-[14px]">{d.label}{d.urgent ? <span className="chip r ml-2">Urgent</span> : null}</b>
                        <span className="faint text-[12.5px]">{d.when}</span>
                        {changed ? <button className="ml-2 text-[12px] font-semibold text-[var(--acc-ink)] underline" onClick={() => act((s) => resetAlertRule(s, d.key))}>Back to the default</button> : null}
                      </td>
                      <td>
                        <div className="flex min-w-[200px] flex-wrap gap-1">
                          {TEAM_ROLES.map((role) => {
                            const on = r.roles.includes(role);
                            return (
                              <button key={role} type="button" aria-pressed={on} className={`chip ${on ? "g" : ""} cursor-pointer`} title={on && r.roles.length === 1 ? "Someone has to get it" : undefined}
                                onClick={() => act((s) => setAlertRule(s, d.key, { roles: on ? r.roles.filter((x) => x !== role) : [...r.roles, role] }))}>
                                {on ? "✓ " : ""}{SHORT[role]}
                              </button>
                            );
                          })}
                        </div>
                      </td>
                      {CH.map((c) => (
                        <td key={c.k} className="text-center">
                          <input type="checkbox" className="h-[18px] w-[18px] accent-[var(--acc)]" checked={r[c.k]} onChange={(e) => act((s) => setAlertRule(s, d.key, { [c.k]: e.target.checked }))} aria-label={`${d.label}: ${c.label}`} />
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </Fragment>
            ))}
          </tbody>
        </table></div>
        <p className="faint px-5 py-3 text-[12.5px]">
          {cloud
            ? "Emails go to each person's sign-in email. Texts go from your company's Twilio number to the mobile number each person saves here, and count toward the day's texts."
            : "This is the sample company in this browser: alerts show in the app, and nothing is emailed or texted."}
        </p>
      </section>

      <aside className="flex flex-col gap-4">
        <AlertSound />
        <YourPhone />
        {cloud ? <TeamReach /> : null}
        <section className="card flex flex-col gap-3">
          <h3>Quiet hours</h3>
          <div className="grid grid-cols-2 gap-3">
            <TextField label="No texts from" type="time" value={st.quietFrom} onChange={(v) => act((s) => updateSettings(s, (x) => ({ ...x, quietFrom: v })))} />
            <TextField label="Until" type="time" value={st.quietTo} onChange={(v) => act((s) => updateSettings(s, (x) => ({ ...x, quietTo: v })))} />
          </div>
          <label className="field">Time zone
            <select className="select" value={st.alertsTimeZone || "America/New_York"} onChange={(e) => act((s) => updateSettings(s, (x) => ({ ...x, alertsTimeZone: e.target.value })))}>
              {ZONES.map((z) => <option key={z} value={z}>{ZONE_LABEL[z]}</option>)}
            </select>
          </label>
          <p className="faint text-[12.5px]">Texts wait until the morning. Emails and in-app alerts still come. Emergencies at a house text right away.</p>
        </section>
        <PartnerBedAlerts />
        <section className="card flex flex-col gap-2 text-[13.5px]">
          <h3>Emergencies</h3>
          <p className="muted">A member&apos;s report of water, gas, smoke, fire, no heat or a break-in, or an open incident, goes to the owner and house manager right away. If anyone may be in danger, call 911. For a veteran in crisis, call 988 and press 1.</p>
        </section>
      </aside>
    </div>
  );
}

/** The chime when an alert comes in, on this computer. */
function AlertSound() {
  const [on, setOn] = useAlertSoundSetting();
  return (
    <section className="card flex flex-col gap-2">
      <h3>Sound</h3>
      <label className="flex items-center gap-2 text-[14px] font-semibold">
        <input type="checkbox" className="h-[18px] w-[18px] accent-[var(--acc)]" checked={on} onChange={(e) => setOn(e.target.checked)} />
        Play a chime when an alert comes in
      </label>
      <p className="faint text-[12.5px]">On this computer, while CoBunk is open in a tab. Urgent alerts get a stronger chime. Your browser plays sound only after you&apos;ve clicked somewhere in CoBunk once.</p>
      <button type="button" className="btn sm self-start" onClick={() => playAlertSound(false)}>▶ Play the chime</button>
      <button type="button" className="btn sm ghost self-start" onClick={() => playAlertSound(true)}>▶ Play the urgent chime</button>
    </section>
  );
}

/** Where your own alert texts go. */
function YourPhone() {
  const me = useMyPhone();
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);
  const saved = toE164(me.phone);
  return (
    <section className="card flex flex-col gap-2">
      <h3>Your mobile number</h3>
      {saved ? (
        <p className="text-[13.5px]">Your alert texts go to <b>{me.phone}</b>. <button type="button" className="underline" onClick={() => me.save("")}>Change</button></p>
      ) : (
        <form className="flex flex-wrap items-end gap-2" onSubmit={async (e) => { e.preventDefault(); setError(null); try { await me.save(phone); } catch (err) { setError((err as Error).message); } }}>
          <label className="field min-w-[160px] flex-1 text-[12.5px]">For alert texts<input className="input" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(555) 555-0100" /></label>
          <button className="btn sm pri" disabled={!toE164(phone)}>Save</button>
        </form>
      )}
      {error ? <p role="alert" className="text-[12.5px] font-semibold text-[#b42318]">{error}</p> : null}
      <p className="faint text-[12px]">The same number rings first when you call an owner from CoBunk.</p>
    </section>
  );
}

/** Who on the team can get alerts how. */
function TeamReach() {
  const acc = useAccount()!;
  const [members, setMembers] = useState<Member[]>([]);
  const orgId = acc.orgId!;
  useEffect(() => watchTeam(firebase().db, orgId, (t) => setMembers(t.members), () => setMembers([])), [orgId]);
  if (!members.length) return null;
  return (
    <section className="card flex flex-col gap-2">
      <h3>Your team</h3>
      <ul className="flex flex-col gap-1 text-[13px]">
        {members.map((m) => (
          <li key={m.uid} className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate"><b>{m.name || m.email}</b> <span className="muted">· {ROLE_LABEL[m.role]} ({ROLE_OWNER[m.role]} alerts)</span></span>
            <span className={`chip ${m.phone ? "g" : ""}`}>{m.phone ? "Texts" : "No mobile"}</span>
          </li>
        ))}
      </ul>
      <p className="faint text-[12px]">Each person saves their own mobile number on this page. <Link href="/settings/team" className="underline">Team</Link> sets their role.</p>
    </section>
  );
}

/** Each referral partner's own choice for bed alerts. They change it in their partner portal; you can too. */
function PartnerBedAlerts() {
  const { state, act } = useStore();
  const partners = state.people.filter((p) => p.roles.includes("caseworker")).sort((a, b) => a.name.localeCompare(b.name));
  const getting = bedAlertPartners(state).length;
  return (
    <section className="card flex flex-col gap-2">
      <h3>Referral partners: bed alerts</h3>
      <p className="muted text-[13px]">When a bed opens, partners hear about it the way each one chooses in their portal: the city, the street, the price. Never who lives there. {getting} of {partners.length} get them. The weekly list is one email every Monday with every open bed; it goes to partners with Email on.</p>
      {partners.length ? (
        <div className="overflow-x-auto"><table className="tbl text-[13px]">
          <thead><tr><th>Partner</th><th className="text-center">Email</th><th className="text-center">Text</th><th className="text-center">Portal</th><th className="text-center">Weekly list</th></tr></thead>
          <tbody>
            {partners.map((p) => {
              const a = partnerAlertsOf(p);
              const cell = (k: "email" | "text" | "app" | "weekly", can: boolean, why: string) => (
                <td className="text-center">
                  <input type="checkbox" className="h-[16px] w-[16px] accent-[var(--acc)]" checked={a[k] && can} disabled={!can} title={can ? undefined : why}
                    onChange={(e) => act((s) => setPartnerAlerts(s, p.id, { [k]: e.target.checked }))} aria-label={k === "weekly" ? `${p.name}: weekly email of open beds` : `${p.name}: bed alerts by ${k === "app" ? "portal" : k}`} />
                </td>
              );
              return (
                <tr key={p.id}>
                  <td><b>{p.name}</b>{p.company ? <span className="faint block text-[11.5px]">{p.company}</span> : null}</td>
                  {cell("email", !!p.email && !p.unsubscribed, "No email on their record")}
                  {cell("text", !!p.phone && p.textOk && !p.textOptOut, "They turn on texts themselves, in their portal")}
                  {cell("app", true, "")}
                  {cell("weekly", !!p.email && !p.unsubscribed, "No email on their record")}
                </tr>
              );
            })}
          </tbody>
        </table></div>
      ) : <p className="faint text-[12.5px]">No referral partners yet. <Link href="/partners" className="underline">Add one</Link>.</p>}
    </section>
  );
}
