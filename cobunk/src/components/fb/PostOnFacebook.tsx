"use client";

// Fill rooms › Post on Facebook: what to post today, done in a click each.
//
//   Your Page     CoBunk posts it through Meta when you press Post (functions/src/facebook.ts).
//   Groups        with a paired computer (Settings › CoBunk helper), "Approve and post" queues it and the helper
//                 posts it itself, pressing Post, at its slow pace (functions/src/helper-fn.ts). Without one, the
//                 helper in this Chrome fills in the group's post box and you press Post on Facebook.
//   Marketplace   the helper fills in "Property for rent"; you press Publish. CoBunk reminds you to renew it,
//                 and to mark it rented once the bed fills.
// Without the helper, CoBunk copies the post and opens the group or Marketplace, and you paste it.
// Every post is written from the company's real rooms and passes the fair housing check before anything happens.

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "@/lib/store";
import { useAccount } from "@/lib/cloud/auth";
import { dayString, uid } from "@/lib/ops";
import { fileUrl } from "@/lib/files";
import { useFbPage } from "@/lib/fb-page";
import { photoForHelper, useFbHelper, type HelperJob, type HelperResult } from "@/lib/fb-helper";
import {
  CAP_LIMITS, KIND_LABEL, WHERE_LABEL, capsOf, fillBlock, haltPosting, photosFor, listingUrl, markListingFilled, markRenewed, noteFill, postFactsFor, postFlags,
  postedToday, postingOf, recordPublish, resumePosting, setCaps, todayPlan, topics, updatePublish, writePost,
  type Draft, type FbCaps, type FbGroup, type FbPostKind, type FbWhere, type TodayItem, type Topic,
} from "@/lib/fb-posting";
import { FbGroups } from "./FbGroups";
import { MarketplaceForm } from "./MarketplaceForm";
import { marketplaceFields } from "@/lib/listing-templates";
import { useHelperOffice, waiting } from "@/lib/helper-office";
import { Dot } from "@/components/helper/HelperSettings";
import { HelperFacebook } from "@/components/helper/HelperFacebook";
import { fmtDate, useToast } from "@/components/ui";

const MARKETPLACE_CREATE = "https://www.facebook.com/marketplace/create/rental";
const MARKETPLACE_SELLING = "https://www.facebook.com/marketplace/you/selling";

/** Jobs the helper is working on, by id, so its answers land on the right row. */
type Pending = { key: string; where: "group" | "marketplace"; topic: Topic; group?: FbGroup; draft: Draft; photos: number };
type RowState = { phase: "filling" | "waiting" | "ask" | "link" | "queued"; note?: string; job?: Pending; publishId?: string };

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

export function PostOnFacebook() {
  const { state, act, mode } = useStore();
  const acc = useAccount();
  const toast = useToast();
  const page = useFbPage();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 30_000); return () => clearInterval(t); }, []);
  const today = dayString(now);
  const p = postingOf(state);
  const caps = capsOf(p);
  const by = acc?.me?.name || state.org.ownerName || undefined;
  const plan = useMemo(() => todayPlan(state, now, { page: !!page.status?.connected }), [state, now, page.status?.connected]);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [rows, setRows] = useState<Record<string, RowState>>({});
  const pending = useRef(new Map<string, Pending>());
  const setRow = (key: string, r: RowState | null) => setRows((x) => { const n = { ...x }; if (r) n[key] = r; else delete n[key]; return n; });

  const record = useCallback((j: Pending, status: "posted" | "pending", url?: string) => {
    let id = "";
    act((s, at) => {
      const r = recordPublish(s, { where: j.where, groupId: j.group?.id, kind: j.topic.kind, houseId: j.draft.houseId ?? j.topic.houseId, bedIds: j.draft.bedIds, title: j.where === "marketplace" ? j.draft.title : undefined, text: j.draft.text, price: j.draft.price, photos: j.photos || undefined, url, status, by, simulated: mode === "local" ? true : undefined }, at);
      id = r.id;
      return r.state;
    });
    return id;
  }, [act, by, mode]);

  const onResult = useCallback((r: HelperResult) => {
    const j = pending.current.get(r.jobId);
    if (!j) return;
    if (r.outcome === "blocked") {
      pending.current.delete(r.jobId);
      act((s, at) => haltPosting(s, r.detail || "Facebook showed a warning", at));
      setRow(j.key, null);
      toast.show("Facebook showed a warning. All Facebook posting is stopped until you press Resume.");
      return;
    }
    if (r.stage === "fill") {
      if (r.outcome === "ready") setRow(j.key, { phase: "waiting", note: r.detail, job: j });
      else { pending.current.delete(r.jobId); setRow(j.key, { phase: "ask", note: `Not filled in: ${r.detail ?? r.outcome}.`, job: j }); }
      return;
    }
    pending.current.delete(r.jobId);
    if (r.outcome === "posted" || r.outcome === "pending") {
      const id = record(j, r.outcome, r.url);
      toast.show(r.outcome === "pending" ? "Recorded. The group holds posts for an admin to approve." : j.where === "group" ? `Posted in ${j.group?.name}. Recorded.` : "Listing published. Recorded.");
      setRow(j.key, j.where === "marketplace" && !r.url ? { phase: "link", publishId: id } : null);
    } else setRow(j.key, { phase: "ask", note: r.detail, job: j });
  }, [act, record, toast]);

  const { helper, fill, resume, stop } = useFbHelper(onResult);
  const office = useHelperOffice();
  // A paired computer posts approved group posts itself.
  const serverPosts = office.cloud && office.paired;
  const queuedFor = (groupId?: string) => !!groupId && !!waiting(office.jobs, "post", (j) => j.payload.groupId === groupId);

  const startFill = async (key: string, where: "group" | "marketplace", topic: Topic, draft: Draft, group: FbGroup | undefined, withPhotos: boolean) => {
    // The server keeps the pace for posts a paired computer makes; only a stop holds them here.
    const block = where === "group" && serverPosts && !postingOf(state).halted ? null : fillBlock(state, where, new Date());
    if (block) { toast.show(block.reason); return; }
    const photos = withPhotos && (where === "marketplace" || group?.photos) ? photosFor(state, draft.houseId ?? topic.houseId, where).slice(0, where === "group" ? 4 : 6) : [];
    const j: Pending = { key, where, topic, group, draft, photos: photos.length };
    if (where === "group" && serverPosts && group) {
      try {
        await office.queue("post", { url: group.url, groupId: group.id, text: draft.text, photos: photos.map((f) => f.path!).filter(Boolean), topic: topic.kind, houseId: draft.houseId ?? topic.houseId, bedIds: draft.bedIds });
        setRow(key, { phase: "queued", job: j });
        toast.show(`Approved. The helper posts it in ${group.name} at its slow pace, and CoBunk records it when it's up.`);
      } catch (e) {
        toast.show((e as Error).message);
      }
      return;
    }
    act((s, at) => noteFill(s, at));
    if (!helper.ready) {
      // No helper: copy it and open the place; the person pastes and posts.
      navigator.clipboard?.writeText(where === "marketplace" && draft.title ? `${draft.title}\n\n${draft.text}` : draft.text).catch(() => undefined);
      window.open(where === "group" ? group!.url : MARKETPLACE_CREATE, "_blank", "noopener,noreferrer");
      setRow(key, { phase: "ask", note: `Copied. Paste it ${where === "group" ? "into the group's post box" : "into the listing's description"}${photos.length ? " and add the photos" : ""}, then press ${where === "group" ? "Post" : "Publish"}.`, job: j });
      return;
    }
    const id = uid("fbj").replace(/[^A-Za-z0-9_-]/g, "");
    pending.current.set(id, j);
    setRow(key, { phase: "filling", job: j });
    let images: HelperJob["images"] = [];
    try {
      images = await Promise.all(photos.map(async (f) => photoForHelper(await fileUrl(mode === "cloud" ? "cloud" : "local", f.path!), f.name)));
    } catch {
      images = [];
      toast.show("The photos couldn't be read in this browser, so the helper fills in the text only.");
    }
    const h = state.houses.find((x) => x.id === (draft.houseId ?? topic.houseId));
    fill({ id, kind: where, url: group?.url, text: draft.text, title: where === "marketplace" ? draft.title : undefined, price: draft.price, bathrooms: h?.bathrooms, form: where === "marketplace" ? marketplaceFields(state, h?.id) : undefined, images });
  };

  // Stopped here, or on CoBunk's server (a warning on a paired computer, or Stop in Settings › CoBunk helper).
  const halted = p.halted ?? (office.cloud && office.state.halt ? { at: office.state.halt.at, reason: office.state.halt.reason } : undefined);
  const groupBlock = serverPosts && !p.halted ? null : fillBlock(state, "group", now);
  const listBlock = fillBlock(state, "marketplace", now);

  return (
    <div className="flex flex-col gap-5">
      <section className="card dusk flex flex-wrap items-center gap-5 !border-0">
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-bold text-[#8fb3b0]">Post on Facebook</div>
          <h2 className="mt-1 text-[26px] text-white">{plan.length ? `${plan.length} ${plan.length === 1 ? "thing" : "things"} to post today` : "Nothing to post today"}</h2>
          <p className="mt-1 max-w-[70ch] text-[14px] text-[#bcd2cf]">Written from your real open rooms and checked for fair housing wording. Nothing goes up until someone on your team presses Post, or Approve and post for the helper to post it.</p>
        </div>
        <ul className="flex flex-col gap-1.5 text-[13px] font-semibold text-[#d7e4e3]" aria-label="Connections">
          <li>{page.status?.connected ? <>Page: {page.status.pageName}</> : <Link className="underline" href="/settings/integrations?section=facebook">Connect your Page</Link>}</li>
          <li>{office.cloud ? <Link href="/settings/helper" className="hp-on-dark"><Dot {...office.dot} /></Link> : helper.ready ? <>Helper ready{helper.version ? ` (v${helper.version})` : ""}</> : <a className="underline" href="#fb-helper">Helper not installed: CoBunk copies and opens</a>}</li>
          <li>Groups today {postedToday(p, "group", now)} of {caps.groupsPerDay} · listings {postedToday(p, "marketplace", now)} of {caps.listingsPerDay}</li>
        </ul>
      </section>

      {halted ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-[14px] border border-[#f3c9c4] bg-[#fdf1ef] p-3.5">
          <div className="min-w-0 flex-1 text-[13.5px]"><b className="text-[#9b2c1f]">Facebook posting is stopped.</b> {halted.reason} ({fmtDate(dayString(new Date(halted.at)))} at {timeOf(halted.at)}). Open Facebook yourself and check the account&apos;s notifications before you go on.</div>
          {office.cloud && office.role !== "owner" && office.state.halt ? <span className="faint text-[12.5px]">An owner can resume it.</span> : (
            <button className="btn sm pri" onClick={async () => {
              if (office.cloud && office.state.halt) { try { await office.office("resume"); } catch (e) { toast.show((e as Error).message); return; } }
              act((s) => resumePosting(s)); resume(); toast.show("Resumed. CoBunk keeps the slow pace.");
            }}>Resume</button>
          )}
        </div>
      ) : (groupBlock || listBlock) && (groupBlock?.reason === listBlock?.reason) ? (
        <p className="rounded-[12px] border border-[var(--line)] bg-[#f7f9f8] px-3 py-2 text-[13px] font-semibold" role="status">{groupBlock!.reason}</p>
      ) : null}

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <section className="card flex flex-col gap-1" aria-labelledby="fb-today">
          <div className="flex flex-wrap items-center gap-2">
            <h3 id="fb-today" className="mr-auto">Today</h3>
            {!halted ? <button className="btn sm ghost" onClick={() => { act((s, at) => haltPosting(s, "Stopped by you", at)); stop(); if (office.cloud && office.paired) office.office("stop").catch(() => undefined); }}>Stop all Facebook posting</button> : null}
          </div>
          {plan.length ? (
            <ul className="flex flex-col divide-y divide-[#eef2f0]">
              {plan.map((it) => (
                <TodayRow key={it.key} it={it} open={openKey === it.key} onToggle={() => setOpenKey((k) => (k === it.key ? null : it.key))} row={rows[it.key]} setRow={(r) => setRow(it.key, r)}
                  block={it.where === "group" ? groupBlock : it.where === "marketplace" && it.action === "list" ? listBlock : null} helperReady={helper.ready}
                  serverPosts={serverPosts} queued={it.where === "group" && queuedFor(it.group.id)}
                  onFill={startFill} onRecord={record} onToast={toast.show} today={today} page={page} by={by} />
              ))}
            </ul>
          ) : (
            <p className="muted py-3 text-[14px]">{topics(state, today).length ? "Every group has had its post, and your listings are up to date. Check back tomorrow." : "No open rooms, no house opening and no waitlist to post about."}</p>
          )}
          <WriteAny today={today} page={page} onToast={toast.show} by={by} />
        </section>

        <div className="flex flex-col gap-5">
          <FbGroups onToast={toast.show} />
          <MarketplaceForm onToast={toast.show} />
          <Pace caps={caps} />
        </div>
      </div>

      <HelperFacebook onToast={toast.show} />
      <Record today={today} />
      <HelperHelp ready={helper.ready} />
      {toast.node}
    </div>
  );
}

// ---------- one row of today's list ----------

type PageApi = ReturnType<typeof useFbPage>;

function TodayRow({ it, open, onToggle, row, setRow, block, helperReady, serverPosts, queued, onFill, onRecord, onToast, today, page, by }: {
  it: TodayItem; open: boolean; onToggle: () => void; row?: RowState; setRow: (r: RowState | null) => void; block: { reason: string } | null; helperReady: boolean;
  serverPosts: boolean; queued: boolean;
  onFill: (key: string, where: "group" | "marketplace", topic: Topic, draft: Draft, group: FbGroup | undefined, withPhotos: boolean) => void;
  onRecord: (j: Pending, status: "posted" | "pending", url?: string) => string; onToast: (m: string) => void; today: string; page: PageApi; by?: string;
}) {
  const { state, act } = useStore();
  const [link, setLink] = useState("");

  if (it.where === "marketplace" && it.action !== "list") {
    const l = it.listing;
    const h = state.houses.find((x) => x.id === l.houseId);
    return (
      <li className="flex flex-wrap items-center gap-3 py-3">
        <span className={`chip ${it.action === "mark_filled" ? "y" : "b"}`}>{it.action === "mark_filled" ? "Mark rented" : "Renew"}</span>
        <div className="min-w-0 flex-1">
          <div className="text-[14px] font-bold">Marketplace · {l.title ?? KIND_LABEL[l.kind]}{h ? ` · ${h.address}` : ""}</div>
          <div className="muted text-[12.5px]">{it.why}</div>
        </div>
        <a className="btn sm" href={l.url ?? MARKETPLACE_SELLING} target="_blank" rel="noopener noreferrer">Open the listing</a>
        {it.action === "renew"
          ? <button className="btn sm pri" onClick={() => { act((s, at) => markRenewed(s, l.id, at)); onToast("Renewed. CoBunk reminds you again next week."); }}>I renewed it</button>
          : <button className="btn sm pri" onClick={() => { act((s, at) => markListingFilled(s, l.id, at)); onToast("Marked rented. It's off the list."); }}>I marked it rented</button>}
      </li>
    );
  }

  const where: FbWhere = it.where;
  const group = it.where === "group" ? it.group : undefined;
  const title = it.where === "page" ? `Your Page · ${page.status?.pageName ?? ""}` : it.where === "group" ? it.group.name : "Marketplace · new listing";

  return (
    <li className="flex flex-col gap-2 py-3">
      <div className="flex flex-wrap items-center gap-3">
        <span className={`chip ${where === "page" ? "g" : where === "group" ? "b" : "dark"}`}>{WHERE_LABEL[where]}</span>
        <div className="min-w-0 flex-1">
          <div className="text-[14px] font-bold">{title}</div>
          <div className="muted text-[12.5px]">{it.topic.label} · {it.why}</div>
        </div>
        {queued && !row ? <span className="chip b">Approved: the helper posts it</span>
          : !row ? <button className={`btn sm ${open ? "" : "pri"}`} aria-expanded={open} onClick={onToggle}>{open ? "Close" : where === "page" ? "Write & post" : where === "group" && serverPosts ? "Write & approve" : helperReady ? "Fill in on Facebook" : where === "group" ? "Copy & open group" : "Copy & open Marketplace"}</button> : null}
      </div>

      {row?.phase === "queued" ? <p className="rounded-[10px] border border-[#c9dcf3] bg-[var(--blue-l)] px-3 py-2 text-[13px] font-semibold text-[var(--blue-ink)]" role="status">Approved. The helper opens the group in its own window, adds the photos and presses Post, at its slow pace. CoBunk records it when it&apos;s up. Follow it in <Link className="underline" href="/settings/helper">Settings › CoBunk helper</Link>.</p> : null}

      {row?.phase === "filling" ? <p className="rounded-[10px] bg-[#f7f9f8] px-3 py-2 text-[13px] font-semibold" role="status">The helper is opening Facebook in its own window and filling it in…</p> : null}
      {row?.phase === "waiting" ? (
        <div className="flex flex-wrap items-center gap-2 rounded-[10px] border border-[#c9dcf3] bg-[var(--blue-l)] p-2.5" role="status">
          <span className="min-w-0 flex-1 text-[13px] font-semibold text-[var(--blue-ink)]">{row.note ?? "Filled in."} Read it in the helper&apos;s window and press {where === "group" ? "Post" : "Publish"} yourself. CoBunk records it when it goes up.</span>
          <button className="btn sm" onClick={() => { const id = onRecord(row.job!, "posted"); setRow(where === "marketplace" ? { phase: "link", publishId: id } : null); onToast("Recorded."); }}>It&apos;s up</button>
        </div>
      ) : null}
      {row?.phase === "ask" ? (
        <div className="flex flex-wrap items-center gap-2 rounded-[10px] border border-[var(--line)] bg-white p-2.5" role="group" aria-label="Did it go up?">
          <span className="min-w-0 flex-1 text-[13px]">{row.note} <b>Did it go up?</b></span>
          <button className="btn sm pri" onClick={() => { const id = onRecord(row.job!, "posted"); setRow(where === "marketplace" ? { phase: "link", publishId: id } : null); onToast("Recorded."); }}>Yes, record it</button>
          {where === "group" ? <button className="btn sm" onClick={() => { onRecord(row.job!, "pending"); setRow(null); onToast("Recorded as waiting for an admin."); }}>Waiting for an admin</button> : null}
          <button className="btn sm ghost" onClick={() => setRow(null)}>No</button>
        </div>
      ) : null}
      {row?.phase === "link" ? (
        <form className="flex flex-wrap items-center gap-2 rounded-[10px] border border-[var(--line)] bg-white p-2.5" onSubmit={(e) => { e.preventDefault(); const u = listingUrl(link); if (!u) return; act((s) => updatePublish(s, row.publishId!, { url: u })); setRow(null); onToast("Link saved."); }}>
          <label className="min-w-0 flex-1 text-[13px]">Paste the listing&apos;s link, so Renew opens it (optional)
            <input className="input mt-1" value={link} onChange={(e) => setLink(e.target.value)} placeholder="facebook.com/marketplace/item/…" inputMode="url" />
          </label>
          <button className="btn sm pri" type="submit" disabled={!listingUrl(link)}>Save link</button>
          <button className="btn sm ghost" type="button" onClick={() => setRow(null)}>Skip</button>
        </form>
      ) : null}

      {open && !row ? (
        <Composer it={it} where={where} group={group} today={today} block={block} helperReady={helperReady} serverPosts={serverPosts} page={page} by={by} onToast={onToast}
          onDone={onToggle} onFill={(draft, withPhotos) => { onFill(it.key, where as "group" | "marketplace", it.topic, draft, group, withPhotos); onToggle(); }} />
      ) : null}
    </li>
  );
}

// ---------- writing one post ----------

function Composer({ it, where, group, today, block, helperReady, serverPosts = false, page, by, onToast, onDone, onFill, topicOverride }: {
  it?: TodayItem; where: FbWhere; group?: FbGroup; today: string; block: { reason: string } | null; helperReady: boolean; serverPosts?: boolean; page: PageApi; by?: string;
  onToast: (m: string) => void; onDone: () => void; onFill?: (d: Draft, withPhotos: boolean) => void; topicOverride?: Topic;
}) {
  const { state, act, mode } = useStore();
  const topic = topicOverride ?? (it && "topic" in it ? it.topic : topics(state, today)[0]);
  const p = postingOf(state);
  // Each group gets its own wording (the same text in many groups looks like spam to Facebook).
  const start = group ? Math.max(0, p.groups.findIndex((g) => g.id === group.id)) + p.log.filter((l) => l.groupId === group.id).length : p.log.filter((l) => l.where === where).length;
  const [variant, setVariant] = useState(start);
  const first = useMemo(() => writePost(state, topic, where, today, start), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [d, setD] = useState<Draft>(first);
  const [busy, setBusy] = useState<"ai" | "post" | null>(null);
  const photos = photosFor(state, d.houseId ?? topic.houseId, where);
  const photoOk = where !== "group" || !!group?.photos;
  const [withPhotos, setWithPhotos] = useState(photos.length > 0 && photoOk);
  const flags = postFlags(state, d, where, group, topic.kind);
  const soon = topic.kind === "coming_soon";

  const again = async () => {
    const next = variant + 1;
    const base = writePost(state, topic, where, today, next);
    setVariant(next);
    // The coming-soon wording is the book's: only the first line changes, never by the AI.
    if (mode === "local" || topic.kind === "coming_soon") { setD(base); return; }
    setBusy("ai");
    try {
      const ai = await page.aiDraft(postFactsFor(state, { kind: topic.kind, houseId: topic.houseId }, where, today, base.text, group));
      setD(ai ? { ...base, text: ai.text, title: where === "marketplace" ? ai.title || base.title : base.title } : base);
    } catch (e) {
      setD(base);
      onToast((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const postOnPage = async () => {
    setBusy("post");
    try {
      const paths = withPhotos ? photos.slice(0, 4).map((f) => f.path!) : [];
      const r = await page.post(d.text, mode === "local" ? [] : paths);
      act((s, at) => recordPublish(s, { where: "page", kind: topic.kind, houseId: d.houseId ?? topic.houseId, bedIds: d.bedIds, text: d.text, price: d.price, photos: paths.length || undefined, url: r.url, by, simulated: r.simulated ? true : undefined }, at).state);
      onToast(r.simulated ? "Recorded. Sample mode: nothing went to Facebook." : "Posted on your Page.");
      onDone();
    } catch (e) {
      onToast((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex flex-col gap-2.5 rounded-[14px] border border-[var(--line)] bg-[#f7f9f8] p-3.5">
      {where === "marketplace" ? (
        <label className="field">Title<input className="input" value={d.title ?? ""} maxLength={100} onChange={(e) => setD({ ...d, title: e.target.value })} /></label>
      ) : null}
      <label className="field">{where === "marketplace" ? "Description" : "Post"}
        <textarea className="textarea leading-relaxed" style={{ minHeight: 170 }} value={d.text} onChange={(e) => setD({ ...d, text: e.target.value })} />
      </label>
      {group?.rules ? <p className="faint text-[12.5px]"><b>{group.name}&apos;s rules:</b> {group.rules}</p> : null}

      {flags.length ? (
        <ul className="flex flex-col gap-1 rounded-[10px] border border-[#f3c9c4] bg-[#fdf1ef] p-2.5 text-[13px]" aria-label="Fix before posting">
          {flags.map((f) => <li key={f.text}><b className="text-[#9b2c1f]">“{f.text}”</b>: {f.why} {f.fix}</li>)}
        </ul>
      ) : <p className="text-[12.5px] font-semibold text-[var(--acc-ink)]">Passes the fair housing wording check.</p>}

      <div className="flex flex-wrap items-center gap-3 text-[13px]">
        {soon && where === "marketplace" ? (
          <span className="faint">Add the photos on Facebook. The book: one bedroom, the living room, the kitchen and a bathroom, from your own home or a Zillow home you contacted. Nothing of the outside, nothing that shows whose home it is.</span>
        ) : photos.length ? (
          <label className="flex items-center gap-1.5 font-semibold">
            <input type="checkbox" checked={withPhotos && photoOk} disabled={!photoOk} onChange={(e) => setWithPhotos(e.target.checked)} />
            {photoOk ? `Add ${Math.min(photos.length, where === "marketplace" ? 6 : 4)} listing photos` : "This group doesn't allow photos"}
          </label>
        ) : <span className="faint">No listing photos for this house yet. <Link className="underline" href="/launch/listing">Add them in Photos &amp; listing</Link>.</span>}
        <span className="faint ml-auto">{d.text.length} characters</span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button className="btn sm" disabled={!!busy} onClick={again}>{busy === "ai" ? "Writing…" : soon ? "Another first line" : mode === "local" ? "Write it another way" : "Have the AI write it again"}</button>
        <span className="ml-auto flex flex-wrap items-center gap-2">
          {block && where !== "page" ? <span className="faint text-[12.5px]">{block.reason}</span> : null}
          {where === "page" ? (
            <button className="btn pri" disabled={!!busy || flags.length > 0 || !page.status?.connected} onClick={postOnPage}>{busy === "post" ? "Posting…" : "Post on your Page"}</button>
          ) : (
            <button className="btn pri" disabled={!!busy || flags.length > 0 || !!block} onClick={() => onFill?.(d, withPhotos && photoOk)}>
              {where === "group" && serverPosts ? "Approve and post" : helperReady ? "Fill in on Facebook" : where === "group" ? "Copy & open the group" : "Copy & open Marketplace"}
            </button>
          )}
        </span>
      </div>
      {where === "group" && serverPosts ? <p className="faint text-[12px]">The helper posts this for you: it opens the group in its own window, adds the photos and the words, and presses Post. It waits 5 to 10 minutes between actions.</p>
        : where !== "page" ? <p className="faint text-[12px]">{helperReady ? `The helper fills it in in its own window. You press ${where === "group" ? "Post" : "Publish"} on Facebook.` : `CoBunk copies it and opens ${where === "group" ? "the group" : "Marketplace's rental form"}. You paste it and press ${where === "group" ? "Post" : "Publish"}.`}</p> : null}
    </div>
  );
}

/** A Page post about anything open, when today's list doesn't have one. */
function WriteAny({ today, page, onToast, by }: { today: string; page: PageApi; onToast: (m: string) => void; by?: string }) {
  const { state } = useStore();
  const all = topics(state, today);
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState(0);
  if (!page.status?.connected || !all.length) return null;
  const t = all[Math.min(pick, all.length - 1)];
  return (
    <div className="mt-2 border-t border-[#eef2f0] pt-3">
      {!open ? <button className="btn sm ghost" onClick={() => setOpen(true)}>Write another Page post…</button> : (
        <div className="flex flex-col gap-2">
          <label className="field">About
            <select className="input" value={pick} onChange={(e) => setPick(Number(e.target.value))}>
              {all.map((x, i) => <option key={`${x.kind}:${x.houseId ?? ""}`} value={i}>{KIND_LABEL[x.kind as FbPostKind]}: {x.label}</option>)}
            </select>
          </label>
          <Composer key={`${t.kind}:${t.houseId ?? ""}`} where="page" today={today} block={null} helperReady={false} page={page} by={by} onToast={onToast} onDone={() => setOpen(false)} topicOverride={t} />
        </div>
      )}
    </div>
  );
}

// ---------- the pace ----------

const CAP_LABEL: Record<keyof FbCaps, [string, string]> = {
  groupsPerDay: ["Group posts a day", ""],
  listingsPerDay: ["New listings a day", ""],
  gapMinutes: ["Minutes between fills", "min"],
  renewDays: ["Renew listings every", "days"],
  pageEveryDays: ["Page post every", "days"],
};

function Pace({ caps }: { caps: FbCaps }) {
  const { state, act } = useStore();
  return (
    <section className="card flex flex-col gap-2" aria-labelledby="fb-pace">
      <h3 id="fb-pace">Pace</h3>
      <p className="muted text-[13px]">Slow and steady keeps the account safe. Nothing is filled in during your quiet hours ({state.settings.quietFrom} to {state.settings.quietTo}), and any Facebook warning stops everything until you press Resume.</p>
      {(Object.keys(CAP_LABEL) as (keyof FbCaps)[]).map((k) => (
        <label key={k} className="flex items-center gap-2 border-b border-[#f0f2f1] py-1.5 text-[13.5px] font-semibold last:border-0">
          <span className="flex-1">{CAP_LABEL[k][0]}</span>
          <input className="input !w-[76px] text-center" type="number" min={CAP_LIMITS[k][0]} max={CAP_LIMITS[k][1]} value={caps[k]}
            onChange={(e) => { const n = Number(e.target.value); if (Number.isFinite(n) && n > 0) act((s) => setCaps(s, { [k]: n })); }} />
          <span className="faint w-9 text-[12px]">{CAP_LABEL[k][1]}</span>
        </label>
      ))}
    </section>
  );
}

// ---------- what went up ----------

function Record({ today }: { today: string }) {
  const { state, act } = useStore();
  const p = postingOf(state);
  const [all, setAll] = useState(false);
  const list = all ? p.log : p.log.slice(0, 8);
  if (!p.log.length) return null;
  const whereOf = (l: (typeof p.log)[number]) => (l.where === "group" ? p.groups.find((g) => g.id === l.groupId)?.name ?? "A group" : WHERE_LABEL[l.where]);
  return (
    <section className="card flex flex-col gap-2" aria-labelledby="fb-record">
      <h3 id="fb-record">What went up</h3>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-[13px]">
          <thead className="text-[11.5px] uppercase tracking-wider text-[#8a979a]">
            <tr><th className="py-1.5 pr-3">Where</th><th className="pr-3">What</th><th className="pr-3">Posted</th><th className="pr-3">Status</th><th className="pr-3">Link</th><th /></tr>
          </thead>
          <tbody>
            {list.map((l) => (
              <tr key={l.id} className="border-t border-[#eef2f0] align-top">
                <td className="py-2 pr-3 font-semibold">{whereOf(l)}</td>
                <td className="max-w-[340px] pr-3"><div className="line-clamp-2" title={l.text}>{l.title ? <b>{l.title}. </b> : null}{l.text.split("\n")[0]}</div>{l.simulated ? <span className="faint text-[11.5px]">Sample: not on Facebook</span> : null}</td>
                <td className="whitespace-nowrap pr-3">{fmtDate(dayString(new Date(l.postedAt)))} {timeOf(l.postedAt)}{l.renewedAt ? <div className="faint text-[11.5px]">renewed {fmtDate(dayString(new Date(l.renewedAt)))}</div> : null}</td>
                <td className="pr-3"><span className={`chip ${l.status === "posted" ? "g" : l.status === "pending" ? "y" : ""}`}>{l.status === "posted" ? (l.where === "marketplace" ? "Live" : "Posted") : l.status === "pending" ? "Waiting for admin" : l.status === "filled" ? "Rented" : "Taken down"}</span></td>
                <td className="pr-3">{l.url ? <a className="underline" href={l.url} target="_blank" rel="noopener noreferrer">Open</a> : <span className="faint">None</span>}</td>
                <td className="whitespace-nowrap text-right">
                  {l.status === "pending" ? <button className="btn sm ghost" onClick={() => act((s) => updatePublish(s, l.id, { status: "posted" }))}>Approved</button> : null}
                  {l.status === "posted" || l.status === "pending" ? <button className="btn sm ghost" onClick={() => act((s, at) => updatePublish(s, l.id, { status: "removed", endedAt: at }))}>Taken down</button> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {p.log.length > 8 ? <button className="btn sm ghost self-start" onClick={() => setAll((v) => !v)}>{all ? "Show fewer" : `Show all ${p.log.length}`}</button> : null}
      <p className="faint text-[12px]">Today is {fmtDate(today)}. A group&apos;s next post counts from its last one here.</p>
    </section>
  );
}

function HelperHelp({ ready }: { ready: boolean }) {
  return (
    <details id="fb-helper" className="card text-[13.5px]" open={!ready ? undefined : false}>
      <summary className="cursor-pointer font-bold">{ready ? "The CoBunk helper is installed" : "Add the CoBunk helper to Chrome"}</summary>
      <div className="muted mt-2 flex flex-col gap-2">
        <p>Facebook doesn&apos;t let any app post in groups or list on Marketplace. The CoBunk helper is a small Chrome extension that does it in a Chrome window of its own.</p>
        <p><b>Groups, with a paired computer:</b> when you press Approve and post, the helper posts it for you. It opens the group, adds the photos and the words, and presses Post. It goes slowly (5 to 10 minutes between actions, at most 6 an hour, nothing at night), and any Facebook warning stops it on every computer until an owner resumes it. Pair a computer in <Link className="underline" href="/settings/helper">Settings › CoBunk helper</Link>.</p>
        <p><b>Marketplace, and groups without a paired computer:</b> the helper fills it in and you press Publish or Post yourself.</p>
        <p>It never reads your messages and never sees your Facebook password. Without the helper, every row still works: CoBunk copies the post and opens the right page, and you paste it.</p>
        <ol className="list-decimal pl-5">
          <li><a className="underline" href="/downloads/cobunk-helper.zip" download>Download the CoBunk helper</a> and unzip it.</li>
          <li>Open <b>chrome://extensions</b>, turn on <b>Developer mode</b>, press <b>Load unpacked</b> and pick the <b>cobunk-helper</b> folder. Using an older helper? Remove it first.</li>
          <li>Reload this page. The top of the page says <b>Helper ready</b>, or shows the helper&apos;s dot once a computer is paired.</li>
        </ol>
      </div>
    </details>
  );
}
