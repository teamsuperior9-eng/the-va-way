"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useRef, useState } from "react";
import { useStore } from "@/lib/store";
import { addLead, startDeal, type NewLead } from "@/lib/ops";
import { isPlaceholder, leadRows, rowFor, STAGES, type Stage } from "@/lib/leads";
import type { LeadSource } from "@/lib/types";
import { Icon } from "@/components/Icon";
import { Empty, SOURCE_LABEL, money, NumberField, TextField, ago, useToast } from "@/components/ui";
import { LeadPanel } from "@/components/leads/LeadPanel";
import { PostPanel } from "@/components/leads/PostPanel";
import { AddPost } from "@/components/leads/AddPost";
import { OutreachTracker } from "@/components/leads/OutreachTracker";
import { StandbyCard } from "@/components/leads/StandbyCard";

const BLANK: NewLead = { address: "", city: "", bedrooms: 4, askingRent: 0, source: "listing", listingUrl: "", ownerName: "", phone: "", email: "", textOk: false };

export default function LeadsPage() {
  return (
    <Suspense fallback={null}>
      <Leads />
    </Suspense>
  );
}

function Leads() {
  const { state, act } = useStore();
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();
  const [stage, setStage] = useState<Stage | "all">("all");
  const [source, setSource] = useState<LeadSource | "all">("all");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<string | null>(params.get("sel"));
  const panel = useRef<HTMLDivElement>(null);
  // On phones the lead's panel sits under the list, so bring it into view when one is picked.
  const pick = (key: string) => {
    setSel(key);
    if (window.matchMedia("(max-width: 1279px)").matches) requestAnimationFrame(() => panel.current?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }));
  };
  const [adding, setAdding] = useState<"" | "form" | "post">("");
  const [form, setForm] = useState<NewLead>({ ...BLANK, city: state.org.city });

  const all = useMemo(() => leadRows(state), [state]);
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return all
      .filter((r) => stage === "all" || r.stage === stage)
      .filter((r) => source === "all" || r.source === source)
      .filter((r) => !needle || `${r.title} ${r.sub} ${r.person?.name ?? ""} ${r.person?.phone ?? ""} ${r.post?.author ?? ""} ${r.post?.text ?? ""}`.toLowerCase().includes(needle));
  }, [all, stage, source, q]);
  const count = (k: Stage | "all") => (k === "all" ? all : all.filter((r) => r.stage === k)).length;
  const selected = rowFor(rows, sel) ?? rowFor(all, sel) ?? rows[0];

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.address.trim() || !form.ownerName.trim()) return toast.show("Add the address and the owner's name.");
    if (!form.phone?.trim() && !form.email?.trim()) return toast.show("Add a phone number or an email so someone can reach the owner.");
    let result: { leadId: string; reused: { person: boolean; house: boolean } } | undefined;
    act((s, now) => {
      const r = addLead(s, { ...form, askingRent: form.askingRent || undefined }, now);
      result = r;
      return r.state;
    });
    setAdding("");
    setForm({ ...BLANK, city: state.org.city });
    setStage("all");
    setSource("all");
    if (!result) return;
    setSel(result.leadId);
    const bits = [result.reused.person && "this owner was already in People", result.reused.house && "this house was already a lead"].filter(Boolean);
    toast.show(bits.length ? `Saved. No duplicate: ${bits.join(" and ")}.` : "Lead saved. It's ready to call.");
  }

  function openDeal(leadId: string) {
    let dealId = "";
    act((s, now) => {
      const r = startDeal(s, leadId, now);
      dealId = r.dealId;
      return r.state;
    });
    if (dealId) router.push(`/deals/${dealId}`);
  }

  const sources = (Object.keys(SOURCE_LABEL) as LeadSource[]).filter((k) => all.some((r) => r.source === k));

  return (
    <div className="flex flex-col gap-5">
      <OutreachTracker onOpen={(k) => { setStage("all"); setSource("all"); pick(k); }} />
      <div className="flex flex-wrap items-center gap-2">
        {([["all", "All"], ...STAGES.map((s) => [s.key, s.label])] as [Stage | "all", string][]).map(([k, label]) => (
          <button key={k} className={`btn sm ${stage === k ? "pri" : ""}`} onClick={() => setStage(k)} aria-pressed={stage === k}>
            {label} <span className="opacity-70">{count(k)}</span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative">
          <span className="sr-only">Search leads</span>
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#7a888c]"><Icon name="search" size={16} /></span>
          <input className="input !min-h-[38px] !w-[240px] !pl-9" placeholder="Search leads" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <label className="flex items-center gap-2 text-[13.5px] font-semibold">
          <span className="sr-only md:not-sr-only">From</span>
          <select className="select !min-h-[38px] !w-auto" value={source} onChange={(e) => setSource(e.target.value as LeadSource | "all")} aria-label="Where the lead came from">
            <option value="all">Every source</option>
            {sources.map((k) => <option key={k} value={k}>{SOURCE_LABEL[k]}</option>)}
          </select>
        </label>
        <span className="mr-auto" />
        <Link className="btn" href="/leads/find"><Icon name="search" size={16} /> Find leads</Link>
        <button className="btn gold" onClick={() => setAdding(adding ? "" : "form")} aria-expanded={!!adding}>
          <Icon name="plus" size={16} strokeWidth={2.4} /> Add a lead
        </button>
      </div>

      {adding ? (
        <section className="card grid gap-4" aria-label="Add a lead">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="mr-auto">Add a lead</h2>
            <div className="flex gap-1.5" role="tablist">
              <button role="tab" aria-selected={adding === "form"} className={`btn sm ${adding === "form" ? "pri" : ""}`} onClick={() => setAdding("form")}>Type it in</button>
              <button role="tab" aria-selected={adding === "post"} className={`btn sm ${adding === "post" ? "pri" : ""}`} onClick={() => setAdding("post")}>Paste a listing</button>
            </div>
          </div>
          {adding === "form" ? (
            <form className="grid gap-4" onSubmit={submit}>
              <p className="muted text-sm">If the owner or house is already saved, CoBunk uses that record instead of making a copy. To search listings instead, use <Link className="underline" href="/leads/find">Find leads</Link>.</p>
              <div className="grid gap-4 md:grid-cols-4">
                <div className="md:col-span-2"><TextField label="House address" required value={form.address} onChange={(v) => setForm({ ...form, address: v })} placeholder="14 Aspen Dr" /></div>
                <TextField label="City" value={form.city} onChange={(v) => setForm({ ...form, city: v })} />
                <label className="field">
                  Where you found it
                  <select className="select" value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value as LeadSource })}>
                    {Object.entries(SOURCE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </label>
                <NumberField label="Bedrooms" value={form.bedrooms} onChange={(n) => setForm({ ...form, bedrooms: n })} />
                <NumberField label="Asking rent" prefix="$" value={form.askingRent ?? 0} onChange={(n) => setForm({ ...form, askingRent: n })} step={50} />
                <div className="md:col-span-2"><TextField label="Listing link" value={form.listingUrl ?? ""} onChange={(v) => setForm({ ...form, listingUrl: v })} placeholder="https://" /></div>
                <TextField label="Owner name" required value={form.ownerName} onChange={(v) => setForm({ ...form, ownerName: v })} />
                <TextField label="Owner phone" type="tel" value={form.phone ?? ""} onChange={(v) => setForm({ ...form, phone: v })} />
                <TextField label="Owner email" type="email" value={form.email ?? ""} onChange={(v) => setForm({ ...form, email: v })} />
                <label className="check self-end pb-2">
                  <input type="checkbox" checked={form.textOk} onChange={(e) => setForm({ ...form, textOk: e.target.checked })} />
                  <span>The owner said it&apos;s OK to text them</span>
                </label>
              </div>
              <div className="flex gap-2">
                <button className="btn pri" type="submit">Save lead</button>
                <button className="btn" type="button" onClick={() => setAdding("")}>Cancel</button>
              </div>
            </form>
          ) : (
            <AddPost onAdded={(id, m) => { setAdding(""); setStage("all"); setSource("all"); setSel(id); toast.show(m); }} />
          )}
        </section>
      ) : null}

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className="card !p-0 overflow-x-auto">
          {rows.length ? (
            <table className="tbl">
              <thead>
                <tr><th>House</th><th className="hidden sm:table-cell">Who to reach</th><th className="hidden sm:table-cell">Deal check</th><th className="hidden sm:table-cell">Stage</th></tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const st = STAGES.find((s) => s.key === r.stage)!;
                  const who = r.post && !r.lead ? r.post.author : isPlaceholder(r.person) ? "Owner not known yet" : r.person?.name;
                  const reach = r.post && !r.lead ? (r.post.phone || r.post.email || (r.post.site && r.post.site !== "facebook" ? "reply on the listing" : "Facebook message")) : r.person?.phone || r.person?.email || (isPlaceholder(r.person) ? "look up the owner" : "no contact yet");
                  const isSel = selected?.key === r.key;
                  return (
                    <tr key={r.key} className={`cursor-pointer ${isSel ? "sel" : ""}`} onClick={() => pick(r.key)}>
                      <td>
                        <button className="text-left font-bold hover:underline" onClick={(e) => { e.stopPropagation(); pick(r.key); }} aria-current={isSel}>{r.title}</button>
                        <div className="muted text-[13px]">{r.sub || "details not known"}</div>
                        <div className="mt-1 flex flex-wrap gap-1">
                          <span className="chip">{SOURCE_LABEL[r.source]}{r.house?.listing ? " · RentCast" : ""}</span>
                          {r.house?.listing?.sample || r.post?.sample ? <span className="chip y">Sample</span> : null}
                        </div>
                        {/* Phones: one stacked row instead of four columns. */}
                        <div className="mt-2 text-[13px] sm:hidden">{who}<div className="muted text-[12.5px]">{reach}</div></div>
                        <div className="mt-1.5 flex flex-wrap gap-1 sm:hidden">
                          <span className={`chip ${r.check.tone}`}>{r.check.label}{r.check.profit && r.check.profit > 0 ? ` · ${money(r.check.profit)}/mo` : ""}</span>
                          <span className={`chip ${st.tone}`}>{st.label}</span>
                        </div>
                      </td>
                      <td className="hidden text-[13.5px] sm:table-cell">
                        {who}
                        <div className="muted text-[12.5px]">{reach}{r.lead?.attempts ? ` · ${r.lead.attempts} ${r.lead.attempts === 1 ? "call" : "calls"}, last ${ago(r.lead.lastCallAt)}` : ""}</div>
                      </td>
                      <td className="hidden sm:table-cell"><span className={`chip ${r.check.tone}`}>{r.check.label}{r.check.profit && r.check.profit > 0 ? ` · ${money(r.check.profit)}/mo` : ""}</span></td>
                      <td className="hidden sm:table-cell"><span className={`chip ${st.tone}`}>{st.label}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <div className="p-6">
              <Empty title={all.length ? "No leads here" : "No leads yet"}>
                {all.length ? "Try another stage or source, or clear the search." : <>Search houses for rent in <Link className="underline" href="/leads/find">Find leads</Link>, paste a listing or Facebook post, or add one you found yourself.</>}
              </Empty>
            </div>
          )}
        </div>

        <div ref={panel} className="flex scroll-mt-16 flex-col gap-4 self-start xl:sticky xl:top-5">
          {selected?.lead ? (
            <>
              <aside className="card"><LeadPanel key={selected.key} row={selected} onDone={toast.show} onDeal={openDeal} /></aside>
              <StandbyCard key={`standby-${selected.key}`} row={selected} onDone={toast.show} onOpen={(id) => { setStage("all"); setSource("all"); pick(id); }} />
            </>
          ) : selected?.post ? (
            <PostPanel key={selected.key} p={selected.post} onDone={toast.show} />
          ) : (
            <aside className="card"><Empty title="Pick a lead">You&apos;ll see who to reach, what to say, the deal check and where it came from.</Empty></aside>
          )}
        </div>
      </div>
      {toast.node}
    </div>
  );
}
