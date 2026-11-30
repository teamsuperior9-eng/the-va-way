"use client";

import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { dayString } from "@/lib/ops";
import { readXlsx, XLSX_MAX } from "@/lib/xlsx";
import { importLedger, planLedger, readLedger, type LedgerChoice, type LedgerTenant } from "@/lib/rent-ledger";
import { fmtDate, money, useToast } from "@/components/ui";

/** Money › Import rent ledger: a Rent Ledger workbook (one tab per tenant) into members, rent and payments. */
export default function ImportLedger() {
  const { state, act } = useStore();
  const toast = useToast();
  const today = dayString(new Date());
  const [file, setFile] = useState<{ name: string; tenants: LedgerTenant[] } | null>(null);
  const [choices, setChoices] = useState<Record<string, LedgerChoice>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const houses = state.houses.filter((h) => h.status !== "lead").sort((a, b) => a.address.localeCompare(b.address));
  const rows = file ? planLedger(state, file.tenants, choices, today) : [];
  const ready = rows.filter((r) => !r.skip);
  const choose = (sheet: string, c: LedgerChoice) => setChoices((x) => ({ ...x, [sheet]: { ...x[sheet], ...c } }));

  const pick = async (f: File | undefined) => {
    setError(null);
    if (!f) return;
    if (f.size > XLSX_MAX) return setError("That file is over 5 MB. Remove the tabs you don't need and try again.");
    setBusy(true);
    try {
      const tenants = readLedger(await readXlsx(new Uint8Array(await f.arrayBuffer())));
      if (!tenants.length) return setError("No tenant tabs with a name were found. Each tenant needs a tab with \"Tenant Name\" filled in.");
      setChoices({});
      setFile({ name: f.name, tenants });
    } catch (e) {
      setError((e as Error).message || "CoBunk couldn't read that file. Download it again as Microsoft Excel (.xlsx).");
    } finally {
      setBusy(false);
    }
  };

  const run = () => {
    let res = { members: 0, payments: 0 };
    act((s, now) => {
      const r = importLedger(s, planLedger(s, file!.tenants, choices, dayString(new Date(now))), now);
      res = { members: r.members, payments: r.payments };
      return r.state;
    });
    toast.show(res.members ? `Imported ${res.members} ${res.members === 1 ? "member" : "members"} and ${res.payments} ${res.payments === 1 ? "payment" : "payments"}. They're in Rent & bills now.` : "Nothing new to import.");
    setFile(null);
  };

  return (
    <div className="flex flex-col gap-5">
      <section className="card flex flex-col gap-3">
        <div>
          <h3>Import your rent ledger</h3>
          <p className="muted text-[14px]">
            Already tracking rent in the Rent Ledger spreadsheet? Bring it in. Each tenant tab becomes a member with monthly rent, every payment it logged, the security deposit and the admin fee. What&apos;s still owed shows as late in Rent &amp; bills.
          </p>
        </div>
        <ol className="muted list-decimal pl-5 text-[13.5px]">
          <li>Open your ledger in Google Sheets.</li>
          <li>Click File › Download › Microsoft Excel (.xlsx).</li>
          <li>Pick that file here. You&apos;ll check every tenant before anything is saved.</li>
        </ol>
        <label className="field max-w-[420px]">
          Excel file (.xlsx)
          <input className="input" type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" disabled={busy} onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
        {busy ? <p role="status" className="muted text-[13.5px]">Reading it…</p> : null}
        {error ? <p role="alert" className="text-[13.5px] font-semibold text-[#b42318]">{error}</p> : null}
        <p className="faint text-[12.5px]">The file is read in your browser. Only the tenants you import are saved.</p>
      </section>

      {file ? (
        <section className="card flex flex-col gap-4" aria-label="Check the import">
          <h3>{file.name} <span className="muted text-[13px] font-normal">· {file.tenants.length} {file.tenants.length === 1 ? "tenant" : "tenants"}</span></h3>
          {!houses.length ? <p role="alert" className="text-[13.5px] font-semibold text-[#b42318]">Add your house first (<Link className="underline" href="/houses">Run houses</Link>), then import the ledger.</p> : null}
          <ul className="flex flex-col divide-y divide-[var(--line)]">
            {rows.map((r) => {
              const t = r.tenant;
              const house = houses.find((h) => h.id === r.houseId);
              const beds = house?.rooms.flatMap((room) => room.beds.map((b) => ({ ...b, room: room.name }))) ?? [];
              const paid = r.payments.reduce((n, p) => n + p.amount, 0);
              const left = !!choices[t.sheet]?.skip;
              return (
                <li key={t.sheet} className={`flex flex-col gap-2 py-3 ${r.skip ? "opacity-80" : ""}`}>
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <b className="text-[15px]">{t.name}</b>
                    <span className="faint text-[12.5px]">{t.sheet}{t.address ? ` · ${t.address}` : ""}</span>
                    <span className="ml-auto text-[13.5px]">{money(t.rent)} a month{r.startOn ? ` from ${fmtDate(r.startOn, { month: "short", day: "numeric", year: "numeric" })}` : ""}</span>
                  </div>
                  <p className="muted text-[13px]">
                    {r.payments.length} {r.payments.length === 1 ? "payment" : "payments"} ({money(paid)}){t.deposit > 0 ? ` · ${money(t.deposit)} deposit` : ""}{t.fee ? ` · ${money(t.fee.amount)} ${t.fee.label.toLowerCase()}` : ""}{r.personId ? " · matches a contact you have" : ""}
                  </p>
                  <div className="flex flex-wrap items-end gap-2">
                    <label className="field min-w-[220px] flex-1">
                      House
                      <select className="input" value={r.houseId ?? ""} disabled={left} onChange={(e) => choose(t.sheet, { houseId: e.target.value || undefined, bedId: undefined })}>
                        <option value="">Pick a house…</option>
                        {houses.map((h) => <option key={h.id} value={h.id}>{h.address}</option>)}
                      </select>
                    </label>
                    <label className="field min-w-[180px] flex-1">
                      Bed
                      <select className="input" value={r.bedId ?? ""} disabled={left || !house} onChange={(e) => choose(t.sheet, { bedId: e.target.value || undefined })}>
                        <option value="">Not set</option>
                        {beds.map((b) => <option key={b.id} value={b.id} disabled={!!b.memberId && b.memberId !== r.personId}>{b.room} · {b.label}{b.memberId && b.memberId !== r.personId ? " (taken)" : ""}</option>)}
                      </select>
                    </label>
                    <label className="flex items-center gap-2 pb-2 text-[13.5px]">
                      <input type="checkbox" className="h-[18px] w-[18px] accent-[var(--acc)]" checked={left} onChange={(e) => choose(t.sheet, { skip: e.target.checked })} />
                      Leave out
                    </label>
                  </div>
                  {r.skip ? <p className={`text-[13px] font-semibold ${left ? "muted" : "text-[#b42318]"}`}>{r.skip}</p> : null}
                  {r.notes.map((n) => <p key={n} className="faint text-[12.5px]">{n}</p>)}
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap items-center gap-3">
            <button className="btn pri" disabled={!ready.length} onClick={run}>{ready.length ? `Import ${ready.length} ${ready.length === 1 ? "member" : "members"}` : "Nothing to import yet"}</button>
            <button className="btn ghost" onClick={() => setFile(null)}>Cancel</button>
            <span className="faint text-[12.5px]">Each payment pays its own month first; anything extra pays what&apos;s still owed. Rent goes monthly, due on the day it started.</span>
          </div>
        </section>
      ) : null}
      {toast.node}
    </div>
  );
}
