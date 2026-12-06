"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useRef, useState } from "react";
import { useStore } from "@/lib/store";
import { addLead, startDeal, type NewLead } from "@/lib/ops";
import { isPlaceholder, leadRows, rowFor, STAGES, outreachToday, type LeadRow, type Stage } from "@/lib/leads";
import { dueFollowUps, followTarget } from "@/lib/follow-ups";
import type { LeadSource } from "@/lib/types";
import { Icon } from "@/components/Icon";
import { Empty, SOURCE_LABEL, money, NumberField, TextField, ago, fmtDate, useToast } from "@/components/ui";
import { LeadPanel } from "@/components/leads/LeadPanel";
import { PostPanel } from "@/components/leads/PostPanel";
import { AddPost } from "@/components/leads/AddPost";
import { StandbyCard } from "@/components/leads/StandbyCard";
import { Pipeline, TodayLine } from "@/components/leads/hunt/Pipeline";
import { Picture, photoOf, useMinute } from "@/components/leads/hunt/parts";
import { areaClass, yearOf } from "@/lib/area-class";
import { voucherView, zipOf } from "@/lib/voucher";
import { useVoucherRents } from "@/lib/voucher-rents";
import "@/components/leads/hunt/hunt.css";

const BLANK: NewLead = { address: "", city: "", bedrooms: 4, askingRent: 0, source: "listing", listingUrl: "", ownerName: "", phone: "", email: "", textOk: false };
const STAGE_KEYS = new Set<string>(STAGES.map((s) => s.key));
type Sort = "best" | "newest" | "profit";
const DOT: Record<Stage, string> = { found: "#7aa7f0", contact: "var(--gold)", waiting: "#e6b400", interested: "var(--acc)", deal: "var(--ink)", standby: "#7aa7f0", closed: "#b8c3c0" };

export default function LeadsPage() {
  return (
    <Suspense fallback={null}>
      <Leads />
    </Suspense>
  );
}

/** What the row's button says: the lead's next step. */
function nextStep(r: LeadRow): { text: string; gold?: boolean } | null {
  switch (r.stage) {
    case "found": return { text: "Look at it" };
    case "contact": return { text: r.lead?.attempts ? "Try again" : "Reach out", gold: true };
    case "waiting": return { text: "Nudge" };
    case "interested": return { text: "Start the deal", gold: true };
    case "deal": return { text: "Open the deal" };
    case "standby": return { text: "See when" };
    default: return null;
  }
}

function Leads() {
  const { state, act } = useStore();
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();
  const now = useMinute();
  const initial = params.get("stage");
  const [stage, setStage] = useState<Stage | "all">(initial && STAGE_KEYS.has(initial) ? (initial as Stage) : "all");
  const [source, setSource] = useState<LeadSource | "all">("all");
  const [works, setWorks] = useState(params.get("works") === "1");
  const [sort, setSort] = useState<Sort>("best");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<string | null>(params.get("sel"));
  const panel = useRef<HTMLDivElement>(null);
  // On narrow screens the lead's panel sits under the list, so bring it into view when one is picked.
  const pick = (key: string) => {
    setSel(key);
    if (window.matchMedia("(max-width: 1279px)").matches) requestAnimationFrame(() => panel.current?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }));
  };
  const showAll = () => { setStage("all"); setSource("all"); setWorks(false); setQ(""); };
  const [adding, setAdding] = useState<"" | "form" | "post">("");
  const [form, setForm] = useState<NewLead>({ ...BLANK, city: state.org.city });

  const all = useMemo(() => leadRows(state), [state]);
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const out = all
      .filter((r) => stage === "all" || r.stage === stage)
      .filter((r) => source === "all" || r.source === source)
      .filter((r) => !works || r.check.tone === "g")
      .filter((r) => !needle || `${r.title} ${r.sub} ${r.person?.name ?? ""} ${r.person?.phone ?? ""} ${r.person?.email ?? ""} ${r.post?.author ?? ""} ${r.post?.text ?? ""}`.toLowerCase().includes(needle));
    if (sort === "newest") return [...out].sort((a, b) => b.at.localeCompare(a.at));
    if (sort === "profit") return [...out].sort((a, b) => (b.check.profit ?? -1e9) - (a.check.profit ?? -1e9));
    return out;
  }, [all, stage, source, works, sort, q]);
  const selected = rowFor(rows, sel) ?? rowFor(all, sel) ?? rows[0];
  const selAge = selected && now ? areaClass(yearOf(selected.house, selected.post), now) : null;
  const vouchers = useVoucherRents(rows.map((r) => zipOf(r.house, r.post)));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.address.trim() || !form.ownerName.trim()) return toast.show("Add the address and the owner's name.");
    if (!form.phone?.trim() && !form.email?.trim()) return toast.show("Add a phone number or an email so someone can reach the owner.");
    let result: { leadId: string; reused: { person: boolean; house: boolean } } | undefined;
    act((s, at) => {
      const r = addLead(s, { ...form, askingRent: form.askingRent || undefined }, at);
      result = r;
      return r.state;
    });
    setAdding("");
    setForm({ ...BLANK, city: state.org.city });
    showAll();
    if (!result) return;
    setSel(result.leadId);
    const bits = [result.reused.person && "this owner was already in Contacts", result.reused.house && "this house was already a lead"].filter(Boolean);
    toast.show(bits.length ? `Saved. No duplicate: ${bits.join(" and ")}.` : "Lead saved. It's ready to call.");
  }

  function openDeal(leadId: string) {
    let dealId = "";
    act((s, at) => {
      const r = startDeal(s, leadId, at);
      dealId = r.dealId;
      return r.state;
    });
    if (dealId) router.push(`/deals/${dealId}`);
  }

  const sources = (Object.keys(SOURCE_LABEL) as LeadSource[]).filter((k) => all.some((r) => r.source === k));
  const next = useMemo(() => nextMove(state, all, now), [state, all, now]);

  return (
    <div className="hn">
      <Pipeline rows={all} now={now} stage={stage} onStage={(s) => { setStage(s); setSel(null); }} />
      <TodayLine now={now} />
      {next ? (
        <div className="hn-next">
          <span className="hn-bolt" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" /></svg></span>
          <div className="hn-next-t"><b>Next: {next.title}</b><p>{next.why}</p></div>
          <button type="button" className="btn gold sm" onClick={() => { showAll(); pick(next.key); }}>{next.button}</button>
        </div>
      ) : null}

      <div className="hn-cmd">
        <label className="hn-search">
          <Icon name="search" size={17} />
          <span className="sr-only">Search leads</span>
          <input placeholder="Search an address, owner, phone or email" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <label className="hn-chip" aria-label="Where the lead came from">
          <select value={source} onChange={(e) => setSource(e.target.value as LeadSource | "all")}>
            <option value="all">Every source</option>
            {sources.map((k) => <option key={k} value={k}>{SOURCE_LABEL[k]}</option>)}
          </select>
        </label>
        <button type="button" className="hn-chip" aria-pressed={works} onClick={() => setWorks(!works)}>Works on the deal check</button>
        <label className="hn-chip" aria-label="Sort">
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            <option value="best">Sort: what to do next</option>
            <option value="newest">Sort: newest first</option>
            <option value="profit">Sort: most money for you</option>
          </select>
        </label>
        <Link className="btn" href="/leads/find"><Icon name="search" size={16} /> Find leads</Link>
        <button className="btn gold" onClick={() => setAdding(adding ? "" : "form")} aria-expanded={!!adding}>
          <Icon name="plus" size={16} strokeWidth={2.4} /> Add a lead
        </button>
      </div>

      {adding ? (
        <section className="hn-add grid gap-4" aria-label="Add a lead">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="mr-auto text-[22px]">Add a lead</h2>
            <div className="hn-tabs" role="tablist">
              <button role="tab" aria-selected={adding === "form"} onClick={() => setAdding("form")}>Type it in</button>
              <button role="tab" aria-selected={adding === "post"} onClick={() => setAdding("post")}>Paste a listing</button>
            </div>
          </div>
          {adding === "form" ? (
            <form className="grid gap-4" onSubmit={submit}>
              <p className="muted text-sm">If the owner or house is already saved, CoBunk uses that record instead of making a copy.</p>
              <div className="grid gap-4 md:grid-cols-4">
                <div className="md:col-span-2"><TextField label="House address" required value={form.address} onChange={(v) => setForm({ ...form, address: v })} placeholder="14 Aspen Dr" /></div>
                <TextField label="City" value={form.city} onChange={(v) => setForm({ ...form, city: v })} />
                <label className="field">
                  Where you found it
                  <select className="select" value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value as LeadSource })}>
                    {Object.entries(SOURCE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </label>
                <NumberField label="Bedrooms" value={form.bedrooms} onChange={(v) => setForm({ ...form, bedrooms: v })} />
                <NumberField label="Asking rent" prefix="$" value={form.askingRent ?? 0} onChange={(v) => setForm({ ...form, askingRent: v })} step={50} />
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
                <button className="btn ghost" type="button" onClick={() => setAdding("")}>Cancel</button>
              </div>
            </form>
          ) : (
            <AddPost onAdded={(id, m) => { setAdding(""); showAll(); setSel(id); toast.show(m); }} />
          )}
        </section>
      ) : null}

      <div className="hn-split">
        <div className="hn-rows">
          {rows.length ? (
            <ul>
              {rows.map((r, i) => {
                const st = STAGES.find((s) => s.key === r.stage)!;
                const head = sort === "best" && (i === 0 || rows[i - 1].stage !== r.stage);
                const isSel = selected?.key === r.key;
                const who = r.post && !r.lead ? r.post.author : isPlaceholder(r.person) ? "Owner not known yet" : r.person?.name;
                const reach = r.post && !r.lead ? (r.post.phone || r.post.email || (r.post.site && r.post.site !== "facebook" ? "reply on the listing" : "Facebook message")) : r.person?.phone || r.person?.email || (isPlaceholder(r.person) ? "look up the owner" : "no contact yet");
                const tries = r.lead?.attempts ? ` · ${r.lead.attempts} ${r.lead.attempts === 1 ? "call" : "calls"}, last ${ago(r.lead.lastCallAt)}` : "";
                const profit = r.check.profit;
                const tone = !profit && r.check.tone !== "r" ? "n" : r.check.tone === "g" ? "" : r.check.tone === "r" ? "r" : "y";
                const step = nextStep(r);
                const age = now ? areaClass(yearOf(r.house, r.post), now) : null;
                const zip = vouchers.on ? zipOf(r.house, r.post) : undefined;
                const voucher = zip ? voucherView(vouchers.rents.get(zip), r.bedrooms, r.rent) : undefined;
                return (
                  <li key={r.key}>
                    {head ? <p className="hn-group">{st.label} · {rows.filter((x) => x.stage === r.stage).length}</p> : null}
                    <button type="button" className="hn-lr" aria-current={isSel} onClick={() => pick(r.key)}>
                      <span className="hn-thumb"><Picture seed={r.house?.id ?? r.key} photo={photoOf(r.house, r.post)} /></span>
                      <span className="hn-lr-a">
                        <b>{r.title}</b>
                        <span>{r.sub || "details not known"}{age ? ` · ${age.tag}` : ""} · {r.post && !r.lead && r.post.site ? r.post.where : SOURCE_LABEL[r.source]}{r.house?.listing?.sample || r.post?.sample ? " · sample" : ""}</span>
                        {voucher ? <em className={`chip ${voucher.tone} mt-1 not-italic`} title={voucher.line}>{voucher.chip}</em> : null}
                      </span>
                      <span className="hn-who"><b>{who}</b><span>{reach}{tries}</span></span>
                      <span className={`hn-profit ${tone}`}>
                        <b>{profit ? `${profit > 0 ? "+" : "−"}${money(Math.abs(profit))}/mo` : r.check.label}</b>
                        {profit ? <span className="hn-bar"><i style={{ width: `${Math.max(4, Math.min(100, (Math.max(0, profit) / 2500) * 100))}%` }} /></span> : null}
                      </span>
                      <span className="hn-st">
                        <span className="hn-st-l"><span className="hn-dot" style={{ background: DOT[r.stage] }} />{st.label}</span>
                        {step ? <span className={`hn-go ${step.gold ? "gold" : ""}`}>{step.text}</span> : null}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="py-8">
              <Empty title={all.length ? "No leads here" : "No leads yet"}>
                {all.length ? <>Try another stage or source, or <button type="button" className="underline" onClick={showAll}>show every lead</button>.</> : <>Search houses for rent in <Link className="underline" href="/leads/find">Find leads</Link>, paste a listing, or add one you found yourself.</>}
              </Empty>
            </div>
          )}
        </div>

        <div ref={panel} className="hn-dossier">
          {selected ? <div className="hn-dossier-art"><Picture seed={selected.house?.id ?? selected.key} photo={photoOf(selected.house, selected.post)} alt={selected.title} />{selAge ? <span className={`hn-cls ${selAge.cls}`}>{selAge.tag}</span> : null}</div> : null}
          {selected?.lead ? (
            <>
              <aside className="card"><LeadPanel key={selected.key} row={selected} onDone={toast.show} onDeal={openDeal} /></aside>
              <StandbyCard key={`standby-${selected.key}`} row={selected} onDone={toast.show} onOpen={(id) => { showAll(); pick(id); }} />
            </>
          ) : selected?.post ? (
            <PostPanel key={selected.key} p={selected.post} onDone={toast.show} />
          ) : (
            <Empty title="Pick a lead">You&apos;ll see who to reach, what to say, the deal check and where it came from.</Empty>
          )}
        </div>
      </div>
      {toast.node}
    </div>
  );
}

/** The one thing to do next: a nudge that's due, an owner who said yes, the next owner to reach, or a new find. */
function nextMove(s: Parameters<typeof leadRows>[0], rows: LeadRow[], now: string | null): { key: string; title: string; why: string; button: string } | null {
  if (!now) return null;
  const due = dueFollowUps(s, now)[0];
  if (due?.followUp) {
    const who = followTarget(s, due.followUp);
    const key = who.lead?.id ?? who.post?.id;
    if (key) return { key, title: `send nudge ${due.followUp.n} of 2 to ${who.name}`, why: `${who.house?.address ?? who.post?.title ?? ""}${due.due ? ` · due ${fmtDate(due.due)}` : ""}. A short nudge often gets the reply.`, button: "Open it" };
  }
  const yes = rows.find((r) => r.stage === "interested");
  if (yes) return { key: yes.key, title: `start the deal on ${yes.title}`, why: `${yes.person?.name ?? "The owner"} is interested. Start the deal to book the tour and run the numbers.`, button: "Open it" };
  const { count, goal } = outreachToday(s, now);
  const reach = rows.find((r) => r.stage === "contact");
  if ((!goal || count < goal) && reach) return { key: reach.key, title: `reach out about ${reach.title}`, why: `${goal ? `${count} of ${goal}` : count} ${!goal && count === 1 ? "owner" : "owners"} so far today. ${isPlaceholder(reach.person) ? "Find the owner first." : `Call, text or email ${reach.person?.name ?? "the owner"}.`}`, button: "Reach out" };
  const look = rows.find((r) => r.stage === "found");
  if (look) return { key: look.key, title: `look at ${look.title}`, why: "A new find. Check who listed it and the deal check, then message the owner or skip it.", button: "Look at it" };
  return null;
}
