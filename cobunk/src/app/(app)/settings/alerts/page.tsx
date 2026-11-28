"use client";

import { useStore } from "@/lib/store";
import { updateSettings } from "@/lib/ops-fill";
import type { AlertRule } from "@/lib/types";
import { TextField } from "@/components/ui";

const CH: { k: "app" | "email" | "text"; label: string }[] = [
  { k: "app", label: "In the app" },
  { k: "email", label: "Email" },
  { k: "text", label: "Text" },
];

export default function AlertsPage() {
  const { state, act } = useStore();
  const st = state.settings;
  const set = (id: string, patch: Partial<AlertRule>) => act((s) => updateSettings(s, (x) => ({ ...x, alerts: x.alerts.map((a) => (a.id === id ? { ...a, ...patch } : a)) })));

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
      <section className="card !p-0">
        <div className="p-5 pb-2">
          <h3>Alert rules</h3>
          <p className="muted text-[14px]">Who hears about what, how and when.</p>
        </div>
        <div className="overflow-x-auto"><table className="tbl">
          <thead><tr><th>Alert</th><th className="hidden md:table-cell">Who</th>{CH.map((c) => <th key={c.k}>{c.label}</th>)}</tr></thead>
          <tbody>
            {st.alerts.map((a) => (
              <tr key={a.id}>
                <td><b className="block text-[14px]">{a.label}</b><span className="faint text-[12.5px]">{a.when}</span></td>
                <td className="hidden text-[13.5px] md:table-cell">{a.who}</td>
                {CH.map((c) => (
                  <td key={c.k}>
                    <input type="checkbox" className="h-[18px] w-[18px] accent-[var(--acc)]" checked={a[c.k]} onChange={(e) => set(a.id, { [c.k]: e.target.checked })} aria-label={`${a.label}: ${c.label}`} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table></div>
        <p className="faint px-5 py-3 text-[12.5px]">Today shows every alert now. Email and text delivery arrive with cloud accounts; these choices are saved for then.</p>
      </section>

      <aside className="flex flex-col gap-4">
        <section className="card flex flex-col gap-3">
          <h3>Quiet hours &amp; digest</h3>
          <div className="grid grid-cols-2 gap-3">
            <TextField label="No texts from" type="time" value={st.quietFrom} onChange={(v) => act((s) => updateSettings(s, (x) => ({ ...x, quietFrom: v })))} />
            <TextField label="Until" type="time" value={st.quietTo} onChange={(v) => act((s) => updateSettings(s, (x) => ({ ...x, quietTo: v })))} />
          </div>
          <p className="faint text-[12.5px]">Safety alerts still come through.</p>
          <label className="check text-[14px]"><input type="checkbox" checked={st.digest} onChange={(e) => act((s) => updateSettings(s, (x) => ({ ...x, digest: e.target.checked })))} /><span>Morning email digest with everything due today</span></label>
        </section>
        <section className="card flex flex-col gap-2 text-[13.5px]">
          <h3>Members &amp; caseworkers</h3>
          <p className="muted">Members get rent reminders only after they say yes to texts. Caseworkers get an email when a referral&apos;s status changes.</p>
        </section>
        <section className="card flex flex-col gap-2 text-[13.5px]">
          <h3>Emergencies</h3>
          <p className="muted">A smoke alarm going offline, a flood or a crisis note from a house manager goes to you and the backup person right away. If anyone may be in danger, call 911. For a veteran in crisis, call 988 and press 1.</p>
        </section>
      </aside>
    </div>
  );
}
