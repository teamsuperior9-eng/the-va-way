"use client";

// Documents: the company's documents to send (with fields placed on their pages), what's waiting
// on a signature, what's completed with its audit trail, the files kept with each house, and how
// signing links behave (Settings).

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { dayString } from "@/lib/ops";
import { updateSettings } from "@/lib/ops-fill";
import { addFile, remindDoc, removeFile, setDocStatus } from "@/lib/ops-run";
import { DOC_STATUS, DOC_TEMPLATES, docSignMessage } from "@/lib/run-data";
import type { AppState, Doc, FileAccess, Person } from "@/lib/types";
import { needsCountersign, signatureProblem, signingLink, signingMessage } from "@/lib/signing";
import { countersignRequest, withdrawSignRequest } from "@/lib/signing-store";
import { ACCESS, ACCEPT_FILES, canOpen } from "@/lib/attach";
import { useAccount } from "@/lib/cloud/auth";
import { ROLE_COLOR, ROLE_LABEL, SHELF_LABEL, SHELVES, shelfOf, type DocSettings, type DocSource } from "@/lib/esign-types";
import { STAGE_LABEL, docSettings, readiness, reminderDue, rolesOf, stageOf, waitingOn, type Stage } from "@/lib/esign";
import { markReviewed, remindEsign, removeDoc, removeSource, saveDocSettings, sourceFromDoc, voidDoc } from "@/lib/ops-docs";
import { AttachedFiles, useUpload } from "@/components/Files";
import { EmailDraft } from "@/components/Email";
import { HouseLink, PersonLink, ROLE_LABEL as PERSON_ROLE, TextField, fmtDate, useToast } from "@/components/ui";
import { Confirm, Modal } from "@/components/documents/Modal";
import { CreateDocument } from "@/components/documents/CreateDocument";
import { BulkImport } from "@/components/documents/BulkImport";
import { checkAd } from "@/lib/listing";
import { templateOrder, wordingToCheck } from "@/lib/esign-import";
import { SendDialog, Links } from "@/components/documents/SendDialog";
import { DocViewer, useSignedPdfs } from "@/components/documents/DocViewer";
import { SAMPLE_SOURCE_IDS } from "@/lib/seed-docs";
import { LibraryShelves, PacketPicker } from "@/components/documents/Library";
import { BUILT_INS } from "@/lib/esign-library";
import { builtInOf, builtInRows, hiddenBuiltIns, hideBuiltIn, isBuiltInRow, restoreBuiltIns, standsFor } from "@/lib/library";
import { formOrigin } from "@/lib/web-form-store";
import { applyLink } from "@/lib/member-application";
import { MiniTrack } from "@/components/documents/DocStatus";
import { PacketArt, PaperArt, PhoneArt, SealArt } from "@/components/documents/DocArt";
import { docTrack, waitingWords } from "@/lib/doc-flow";

type Tab = "sources" | "waiting" | "completed" | "files" | "settings";

const origin = () => (typeof window === "undefined" ? "" : window.location.origin);
const today = () => dayString(new Date());

/** A document is completed once everyone has signed (and the team, where both sides sign). */
const isDone = (d: Doc, on: string) => stageOf(d, on) === "completed" && !needsCountersign(d);

export default function DocumentsPage() {
  const { state } = useStore();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("sources");
  const [creating, setCreating] = useState<null | "pick" | "import">(null);
  const [bulk, setBulk] = useState(false);
  const signed = useSignedPdfs();
  const on = today();
  const waiting = state.docs.filter((d) => !isDone(d, on)).length;
  const done = state.docs.length - waiting;
  const tabs: { key: Tab; label: string; n?: number }[] = [
    { key: "sources", label: "Library", n: state.docSources.length + builtInCount(state) },
    { key: "waiting", label: "Waiting to sign", n: waiting },
    { key: "completed", label: "Completed", n: done },
    { key: "files", label: "Files", n: state.files.length },
    { key: "settings", label: "Settings" },
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-2">
        <p className="muted mr-auto text-[14px]">Agreements, leases and forms: pick one from the library, send a private link to each signer, and keep the signed copy with its audit trail.</p>
        <button className="btn sm" onClick={() => setBulk(true)}>Import many</button>
        <button className="btn sm" onClick={() => setCreating("import")}>New template</button>
        <button className="btn sm pri" onClick={() => setCreating("pick")}>Create new document</button>
      </div>
      <nav className="flex flex-wrap gap-1 border-b border-[var(--line)]" role="tablist" aria-label="Documents">
        {tabs.map((t) => (
          <button key={t.key} role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}
            className={`-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-[14px] font-semibold ${tab === t.key ? "border-[var(--acc)] text-[var(--ink)]" : "border-transparent text-[var(--muted)] hover:text-[var(--ink)]"}`}>
            {t.label}{t.n !== undefined ? <span className={`rounded-full px-1.5 text-[12px] ${tab === t.key ? "bg-[var(--acc)] text-white" : "bg-[#eef2f0]"}`}>{t.n}</span> : null}
          </button>
        ))}
      </nav>
      {tab === "sources" ? <SourcesTab onCreate={() => setCreating("pick")} onDone={toast.show} /> : null}
      {tab === "waiting" ? <SentTab done={false} signed={signed} onDone={toast.show} /> : null}
      {tab === "completed" ? <SentTab done signed={signed} onDone={toast.show} /> : null}
      {tab === "files" ? <FilesTab onDone={toast.show} /> : null}
      {tab === "settings" ? <SettingsTab onDone={toast.show} /> : null}
      {creating ? <CreateDocument start={creating} onClose={() => setCreating(null)} onBulk={() => { setCreating(null); setBulk(true); }} /> : null}
      {bulk ? <BulkImport onClose={(m) => { setBulk(false); if (m) { toast.show(m); setTab("sources"); } }} /> : null}
      {toast.node}
    </div>
  );
}

function Tiles<K extends string>({ items, value, onPick }: { items: { key: K; label: string; n: number; tone?: string }[]; value: K; onPick: (k: K) => void }) {
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {items.map((t) => (
        <button key={t.key} aria-pressed={value === t.key} onClick={() => onPick(t.key)}
          className={`card flat flex flex-col items-start gap-0.5 text-left transition ${value === t.key ? "!border-[var(--acc)] ring-1 ring-[var(--acc)]" : "hover:!border-[#cbd6d2]"}`}>
          <span className={`text-[24px] font-bold leading-none ${t.tone === "y" && t.n ? "text-[var(--gold-ink)]" : t.tone === "r" && t.n ? "text-[#b42318]" : ""}`}>{t.n}</span>
          <span className="muted text-[13px]">{t.label}</span>
        </button>
      ))}
    </div>
  );
}

function Search({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return <input className="input md:!w-[280px]" type="search" placeholder={label} aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} />;
}

// ---------- Documents (sources) ----------

type SourceFilter = "all" | "ready" | "work" | "mine";

/** How many of CoBunk's documents show in the library besides the company's saved ones. */
const builtInCount = (s: AppState) => BUILT_INS.filter((t) => !hiddenBuiltIns(s).includes(t.key) && !s.docSources.some((x) => standsFor(x, t))).length;
/** A library document that's still only a PDF: it needs its fields placed before it can be sent. */
const unplaced = (x: DocSource) => !x.pdf && !!builtInOf(x)?.pdfOnly;

/** Deletes a document. One that came with CoBunk stays deleted: it doesn't come back from the library. */
function deleteFromLibrary(s: AppState, x: DocSource): AppState {
  const t = builtInOf(x) ?? BUILT_INS.find((b) => standsFor(x, b));
  const kept = isBuiltInRow(x) ? s : removeSource(s, x.id);
  return t && !kept.docSources.some((y) => standsFor(y, t)) ? hideBuiltIn(kept, t.key) : kept;
}

function SourcesTab({ onCreate, onDone }: { onCreate: () => void; onDone: (m: string) => void }) {
  const { state, act, mode } = useStore();
  const [filter, setFilter] = useState<SourceFilter>("all");
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [sending, setSending] = useState<DocSource[] | null>(null);
  const [picking, setPicking] = useState(false);
  const [deleting, setDeleting] = useState<DocSource | null>(null);
  const ready = (x: DocSource) => readiness(x).length === 0;
  const library = useMemo(() => builtInRows(state, applyLink(state, formOrigin()), new Date().toISOString()), [state]);
  const all = [...[...state.docSources].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), ...library];
  const signs = (x: DocSource) => rolesOf(x).length > 0;
  const check = (x: DocSource) => (x.imported ? wordingToCheck(x, checkAd) : 0);
  const hidden = hiddenBuiltIns(state).length;
  const tiles = [
    { key: "all" as const, label: "All documents", n: all.length },
    { key: "ready" as const, label: "Ready to send", n: all.filter((x) => signs(x) && ready(x) && !unplaced(x)).length },
    { key: "work" as const, label: "Needs work", n: all.filter((x) => signs(x) && (!ready(x) || unplaced(x))).length, tone: "y" },
    { key: "mine" as const, label: "Uploaded", n: all.filter((x) => x.imported).length },
  ];
  const needle = q.trim().toLowerCase();
  const rows = all.filter((x) => (filter === "all" || (filter === "ready" ? signs(x) && ready(x) && !unplaced(x) : filter === "work" ? signs(x) && (!ready(x) || unplaced(x)) : x.imported))
    && (!cat || shelfOf(x.category, rolesOf(x)) === cat) && (!needle || x.title.toLowerCase().includes(needle)));
  if (filter === "mine") rows.sort(templateOrder);
  const sentFrom = (id: string) => state.docs.filter((d) => d.esign?.sourceId === id).length;

  return (
    <>
      <LibraryFlow />
      <Tiles items={tiles} value={filter} onPick={setFilter} />
      <div className="flex flex-wrap items-center gap-2">
        <Search value={q} onChange={setQ} label="Search the library" />
        <select className="input !w-auto" aria-label="For" value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">Everyone</option>
          {SHELVES.map((k) => <option key={k} value={k}>{SHELF_LABEL[k]}</option>)}
        </select>
        <button className="btn sm ml-auto" onClick={() => setPicking(true)}><PacketArt size={20} /> Send a packet</button>
      </div>
      <section className="card flex flex-col gap-4" aria-label="Library">
        <LibraryShelves rows={rows} act={{
          onSend: (x) => setSending([x]),
          onDelete: setDeleting,
          onReviewed: (x) => { act((s, now) => markReviewed(s, x.id, now)); onDone(`“${x.title}” marked reviewed.`); },
          onDone,
          flags: check,
          sample: (x) => mode === "local" && SAMPLE_SOURCE_IDS.includes(x.id),
          sentFrom,
        }} />
        <div className="flex flex-wrap items-center gap-2">
          <p className="faint mr-auto text-[12.5px]">Changing a document doesn&apos;t change what people already signed: each one sent keeps its own copy, version and fingerprint.</p>
          {hidden ? <button className="btn sm ghost" onClick={() => { act((s) => restoreBuiltIns(s)); onDone(hidden === 1 ? "The deleted document is back." : `${hidden} deleted documents are back.`); }}>Bring back {hidden} deleted {hidden === 1 ? "document" : "documents"}</button> : null}
          <button className="btn sm ghost" onClick={onCreate}>New document</button>
        </div>
      </section>
      {picking ? <PacketPicker rows={all} onClose={() => setPicking(false)} onPick={(xs) => { setPicking(false); setSending(xs); }} /> : null}
      {sending ? <SendDialog sources={sending} onClose={(m) => { setSending(null); if (m) onDone(m); }} /> : null}
      {deleting ? (
        <Confirm title={`Delete “${deleting.title}”?`} yes="Delete" danger onNo={() => setDeleting(null)} onYes={() => { const x = deleting; act((s) => deleteFromLibrary(s, x)); setDeleting(null); onDone("Document deleted."); }}>
          It&apos;s removed from Documents. Copies already sent, and anything signed, stay as they are.
        </Confirm>
      ) : null}
    </>
  );
}

/** The picture across the top of the library: pick → it fills itself → they sign on their phone → everyone gets the signed copy. */
function LibraryFlow() {
  return (
    <ol className="dc-libflow" aria-label="How documents work">
      <li><PaperArt size={30} /><span><b>Pick one</b>Yours, or one of CoBunk&apos;s</span></li>
      <li aria-hidden="true" className="dc-arr" />
      <li><span className="dc-chipart">{"{first_name}"}</span><span><b>It fills itself</b>From the person, house and company</span></li>
      <li aria-hidden="true" className="dc-arr" />
      <li><PhoneArt size={22} /><span><b>They sign on their phone</b>One field at a time</span></li>
      <li aria-hidden="true" className="dc-arr" />
      <li><SealArt size={30} /><span><b>Everyone gets a copy</b>The signed PDF, with its fingerprint</span></li>
    </ol>
  );
}

// ---------- Waiting to sign / Completed ----------

type SentFilter = "all" | "you" | "due" | "trouble" | "month" | "pdf" | "paper";

function SentTab({ done, signed, onDone }: { done: boolean; signed: ReturnType<typeof useSignedPdfs>; onDone: (m: string) => void }) {
  const { state } = useStore();
  const on = today();
  const cfg = docSettings(state);
  const [filter, setFilter] = useState<SentFilter>("all");
  const [q, setQ] = useState("");
  const [stage, setStage] = useState<Stage | "">("");
  const [viewing, setViewing] = useState<Doc | null>(null);
  const list = state.docs.filter((d) => isDone(d, on) === done).sort((a, b) => (b.signedOn ?? b.sentOn ?? "").localeCompare(a.signedOn ?? a.sentOn ?? ""));
  const yours = (d: Doc) => needsCountersign(d) || waitingOn(d).some((x) => x.role === "company");
  const trouble = (d: Doc) => ["declined", "expired", "voided"].includes(stageOf(d, on));
  const tiles: { key: SentFilter; label: string; n: number; tone?: string }[] = done ? [
    { key: "all", label: "Completed", n: list.length },
    { key: "month", label: "Signed this month", n: list.filter((d) => (d.signedOn ?? "").slice(0, 7) === on.slice(0, 7)).length },
    { key: "pdf", label: "Signed PDFs", n: list.filter((d) => d.esign?.signedFile).length },
    { key: "paper", label: "Signed on paper", n: list.filter((d) => !d.token && !d.esign).length },
  ] : [
    { key: "all", label: "Waiting to sign", n: list.filter((d) => !trouble(d)).length },
    { key: "you", label: "Needs your signature", n: list.filter(yours).length, tone: "y" },
    { key: "due", label: "Reminder due", n: list.filter((d) => reminderDue(d, cfg, on)).length, tone: "y" },
    { key: "trouble", label: "Declined, expired or voided", n: list.filter(trouble).length, tone: "r" },
  ];
  const pass = (d: Doc) => {
    switch (filter) {
      case "all": return done || !trouble(d);
      case "you": return yours(d);
      case "due": return reminderDue(d, cfg, on);
      case "trouble": return trouble(d);
      case "month": return (d.signedOn ?? "").slice(0, 7) === on.slice(0, 7);
      case "pdf": return !!d.esign?.signedFile;
      case "paper": return !d.token && !d.esign;
    }
  };
  const needle = q.trim().toLowerCase();
  const names = (d: Doc) => [state.people.find((p) => p.id === d.personId)?.name ?? "", ...(d.esign?.signers.map((x) => x.name) ?? [])].join(" ").toLowerCase();
  const rows = list.filter((d) => pass(d) && (!stage || stageOf(d, on) === stage) && (!needle || d.title.toLowerCase().includes(needle) || names(d).includes(needle)));
  const stages = [...new Set(list.map((d) => stageOf(d, on)))];

  return (
    <>
      <Tiles items={tiles} value={filter} onPick={setFilter} />
      <section className="card flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="mr-auto">{done ? "Completed" : "Waiting to sign"}</h3>
          <Search value={q} onChange={setQ} label="Search by document or name" />
          {stages.length > 1 ? (
            <select className="input !w-auto" aria-label="Status" value={stage} onChange={(e) => setStage(e.target.value as Stage | "")}>
              <option value="">Any status</option>
              {stages.map((s) => <option key={s} value={s}>{STAGE_LABEL[s].text}</option>)}
            </select>
          ) : null}
        </div>
        <div className="overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>Document</th><th>Signers</th><th>For</th><th>{done ? "Signed" : "Sent"}</th><th>Status</th><th /></tr></thead>
            <tbody>
              {rows.map((d) => (d.esign ? <EsignRow key={d.id} d={d} cfg={cfg} onView={() => setViewing(d)} onDone={onDone} /> : <DocRow key={d.id} d={d} onView={() => setViewing(d)} onDone={onDone} />))}
              {!rows.length ? <tr><td colSpan={6} className="muted py-6 text-center">{list.length ? "Nothing matches." : done ? "Nothing completed yet. Signed documents land here with their audit trail." : "Nothing waiting. Send a document from the Documents tab."}</td></tr> : null}
            </tbody>
          </table>
        </div>
        <p className="faint text-[12.5px]">Documents sent with signing links update here by themselves as each person opens and signs. For ones sent on paper, mark them yourself.</p>
      </section>
      {viewing ? <DocViewer doc={viewing} onClose={() => setViewing(null)} failed={signed.failed[viewing.id]} onRetry={() => signed.retry(viewing.id)} /> : null}
    </>
  );
}

function ForCell({ d }: { d: Doc }) {
  const { state } = useStore();
  const h = state.houses.find((x) => x.id === d.houseId);
  const placement = state.placements.find((x) => x.id === d.placementId);
  const bed = h?.rooms.flatMap((r) => r.beds).find((b) => b.memberId === d.personId);
  if (h) return <><HouseLink h={h} />{bed ? <span className="muted"> · {bed.label}</span> : null}</>;
  if (placement) return <Link className="underline" href={`/members/${placement.personId}`}>Application</Link>;
  return <>{d.template === "consent" ? <span className="muted">Application</span> : "—"}</>;
}

function EsignRow({ d, cfg, onView, onDone }: { d: Doc; cfg: DocSettings; onView: () => void; onDone: (m: string) => void }) {
  const { act } = useStore();
  const router = useRouter();
  const e = d.esign!;
  const on = today();
  const st = stageOf(d, on);
  const label = STAGE_LABEL[st];
  const live = st === "sent" || st === "opened" || st === "waiting_for_others";
  const due = reminderDue(d, cfg, on);
  const signedN = e.signers.filter((x) => x.status === "signed").length;
  const [links, setLinks] = useState(false);
  const [reminding, setReminding] = useState(false);
  const [confirm, setConfirm] = useState<null | "void" | "delete">(null);
  const next = waitingOn(d);
  const finished = st === "completed";

  const withdraw = async () => {
    for (const sg of e.signers) if (sg.status !== "signed") await withdrawSignRequest(sg.token).catch(() => undefined);
  };
  const copy = () => {
    const sg = next[0] ?? e.signers[0];
    navigator.clipboard?.writeText(signingLink(origin(), sg.token));
    onDone(`${sg.name}'s link copied.`);
  };

  return (
    <tr>
      <td>
        <Link className="text-left font-semibold hover:underline" href={`/documents/${d.id}`}>{d.title}</Link>
        <span className="faint block text-[12px]">{e.packet ? `${e.packet.title} · ${e.packet.n} of ${e.packet.of} · ` : ""}{e.pdf ? "PDF · " : ""}{signedN} of {e.signers.length} signed{e.inOrder && e.signers.length > 1 ? " · in order" : ""}</span>
        <span className="mt-1 flex items-center gap-2"><MiniTrack d={d} /><span className="faint text-[11.5px]">{waitingWords(docTrack(d, on))}</span></span>
      </td>
      <td>
        <ul className="flex flex-col gap-0.5 text-[13px]">
          {e.signers.map((sg) => (
            <li key={sg.id} className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 flex-none rounded-full" style={{ background: ROLE_COLOR[sg.role] }} title={ROLE_LABEL[sg.role]} />
              <span className={sg.status === "signed" ? "" : "muted"}>{sg.name}</span>
              <span className="faint text-[11.5px]">{sg.status === "signed" ? "✓ signed" : sg.status === "declined" ? "declined" : sg.status === "opened" ? "opened" : next.some((x) => x.id === sg.id) ? "up next" : "waiting"}</span>
            </li>
          ))}
        </ul>
      </td>
      <td><ForCell d={d} /></td>
      <td className="muted">{fmtDate(finished ? d.signedOn : d.sentOn) || "—"}{!finished && d.remindedOn ? <span className="faint block text-[12px]">Reminded {fmtDate(d.remindedOn)}{e.reminders ? ` (${e.reminders}×)` : ""}</span> : null}</td>
      <td className="whitespace-nowrap">
        <span className={`chip ${label.tone}`}>{label.text}</span>
        {due ? <span className="chip y ml-1">Reminder due</span> : null}
        {finished && e.pdf && !e.signedFile ? <span className="faint block text-[12px]">Making the signed PDF…</span> : null}
      </td>
      <td>
        <div className="flex flex-wrap justify-end gap-1.5">
          <button className="btn sm" onClick={onView}>View</button>
          {live ? <button className="btn sm" onClick={copy}>Copy link</button> : null}
          {live ? <button className="btn sm" onClick={() => setLinks(true)}>Links</button> : null}
          {live ? <button className={`btn sm ${due ? "pri" : ""}`} onClick={() => setReminding(true)}>Remind</button> : null}
          <button className="btn sm ghost" onClick={() => { let id = ""; act((s, now) => { const r = sourceFromDoc(s, d.id, now); id = r.id; return r.state; }); onDone("Made an editable copy to send again."); if (id) router.push(`/documents/${id}`); }}>Duplicate</button>
          {live ? <button className="btn sm ghost" onClick={() => setConfirm("void")}>Void</button> : null}
          {!finished ? <button className="btn sm ghost" onClick={() => setConfirm("delete")}>Delete</button> : null}
        </div>
        {links ? <Links doc={d} onClose={() => setLinks(false)} /> : null}
        {reminding ? <RemindDialog d={d} onClose={(m) => { setReminding(false); if (m) onDone(m); }} /> : null}
        {confirm === "void" ? (
          <Confirm title={`Void “${d.title}”?`} yes="Void it" danger onNo={() => setConfirm(null)} onYes={async () => { setConfirm(null); await withdraw(); act((s, now) => voidDoc(s, d.id, now)); onDone("Voided. Its signing links no longer work."); }}>
            The links that haven&apos;t been signed stop working. It stays in the list as voided, with its audit trail{signedN ? `, and the ${signedN === 1 ? "signature" : "signatures"} already given stay on record` : ""}.
          </Confirm>
        ) : null}
        {confirm === "delete" ? (
          <Confirm title={`Delete “${d.title}”?`} yes="Delete" danger onNo={() => setConfirm(null)} onYes={async () => { setConfirm(null); await withdraw(); act((s) => removeDoc(s, d.id)); onDone("Deleted. Its signing links no longer work."); }}>
            It&apos;s removed from Documents and the unsigned links stop working. This can&apos;t be undone.
          </Confirm>
        ) : null}
      </td>
    </tr>
  );
}

/** A reminder to whoever hasn't signed yet: by email from here, or copied into a text. */
function RemindDialog({ d, onClose }: { d: Doc; onClose: (m?: string) => void }) {
  const { state, act } = useStore();
  const [emailing, setEmailing] = useState<string | null>(null);
  const people = waitingOn(d);
  const done = (name: string, m: string) => { act((s, now) => remindEsign(s, d.id, now, name)); onClose(m); };
  return (
    <Modal title="Send a reminder" onClose={() => onClose()} footer={<button className="btn" onClick={() => onClose()}>Close</button>}>
      <p className="muted text-[13.5px]">{d.esign?.inOrder ? "They sign in order, so the reminder goes to whoever is up next." : "Remind anyone who hasn't signed."} Reminders count toward the limit in Settings.</p>
      <ul className="flex flex-col gap-3">
        {people.map((sg) => {
          const p = state.people.find((x) => x.id === sg.personId);
          const msg = signingMessage(state, d, sg.name, signingLink(origin(), sg.token), { reminder: true, memberApp: !!p?.roles.includes("member") });
          return (
            <li key={sg.id} className="flex flex-col gap-2 rounded-[14px] border border-[var(--line)] p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="h-3 w-3 rounded-full" style={{ background: ROLE_COLOR[sg.role] }} /><b className="text-[14px]">{sg.name}</b><span className="muted text-[12.5px]">{ROLE_LABEL[sg.role]}</span>
                <span className="ml-auto flex gap-1.5">
                  {p?.email ? <button className="btn sm pri" aria-expanded={emailing === sg.id} onClick={() => setEmailing(emailing === sg.id ? null : sg.id)}>Email it</button> : null}
                  <button className="btn sm" onClick={() => { navigator.clipboard?.writeText(msg); done(sg.name, `Reminder copied for ${sg.name}. Send it yourself.`); }}>Copy reminder</button>
                </span>
              </div>
              {emailing === sg.id && p ? <EmailDraft person={p} subject={`Reminder: please sign the ${d.title.toLowerCase()}`} text={msg} about={{ houseId: d.houseId }} onCancel={() => setEmailing(null)} onSent={(m) => done(sg.name, m)} /> : null}
            </li>
          );
        })}
        {!people.length ? <li className="muted text-[13.5px]">Everyone has signed or declined.</li> : null}
      </ul>
    </Modal>
  );
}

function whoLabel(p?: Person) {
  if (!p) return "";
  const role = p.roles.includes("landlord") || p.roles.includes("owner_lead") ? "landlord" : p.roles[0];
  return role === "landlord" ? "landlord" : role ? PERSON_ROLE[role].toLowerCase() : "";
}

/** Documents sent before fields existed (one signer, typed name), or sent on paper. */
function DocRow({ d, onView, onDone }: { d: Doc; onView: () => void; onDone: (m: string) => void }) {
  const { state, act } = useStore();
  const acc = useAccount();
  const p = state.people.find((x) => x.id === d.personId);
  const h = state.houses.find((x) => x.id === d.houseId);
  const both = DOC_TEMPLATES.find((t) => t.key === d.template)?.signs === "both";
  const counter = needsCountersign(d);
  const st = counter ? { text: "Signed by them · needs yours", tone: "y" } : DOC_STATUS[d.status] ?? STAGE_LABEL[stageOf(d, today())];
  const open = d.status === "sent" || d.status === "opened" || d.status === "draft";
  const [reminding, setReminding] = useState(false);
  const [signing, setSigning] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const link = d.token ? signingLink(origin(), d.token) : "";
  const reminder = d.token
    ? signingMessage(state, d, p?.name, link, { reminder: true, memberApp: p?.roles.includes("member") })
    : `Hi ${p?.name.split(" ")[0] ?? "there"}, just a reminder to sign the ${d.title.toLowerCase()}${h ? ` for ${h.address}` : ""}. Thank you!`;
  return (
    <>
    <tr>
      <td><button className="text-left font-semibold hover:underline" onClick={onView}>{d.title}</button><span className="faint block text-[12px]">{d.token ? "Signing link" : "On paper"}</span></td>
      <td>{p ? <PersonLink p={p} /> : "—"}<span className="muted text-[12.5px]">{p && whoLabel(p) ? ` · ${whoLabel(p)}` : ""}</span></td>
      <td><ForCell d={d} /></td>
      <td className="muted">{fmtDate(d.signedOn ?? d.sentOn) || "—"}{open && d.remindedOn ? <span className="faint block text-[12px]">Reminded {fmtDate(d.remindedOn)}</span> : null}</td>
      <td><span className={`chip ${st.tone}`}>{st.text}</span></td>
      <td>
        <div className="flex flex-wrap justify-end gap-1.5">
          <button className="btn sm" onClick={onView}>View</button>
          {d.token ? <a className="btn sm ghost" href={`/sign/${d.token}?view=team`} target="_blank" rel="noreferrer">Open</a> : null}
          {counter ? <button className="btn sm pri" aria-expanded={signing} onClick={() => setSigning(!signing)}>Countersign</button> : null}
          {open && d.token ? <button className="btn sm" onClick={() => { navigator.clipboard?.writeText(link); onDone(`Link copied. Send it to ${p?.name ?? "them"} yourself.`); }}>Copy link</button> : null}
          {open ? (
            d.status === "draft" ? (
              <button className="btn sm" onClick={() => { navigator.clipboard?.writeText(docSignMessage(state, d.title, p, h)); act((s, now) => setDocStatus(s, d.id, "sent", now)); onDone("Message copied and marked sent. Attach the document and send it yourself."); }}>Copy &amp; mark sent</button>
            ) : p?.email ? (
              <button className="btn sm" aria-expanded={reminding} onClick={() => setReminding(!reminding)}>Remind</button>
            ) : (
              <button className="btn sm" onClick={() => { navigator.clipboard?.writeText(reminder); act((s, now) => remindDoc(s, d.id, now)); onDone(`Reminder copied${p ? ` for ${p.name}` : ""}. Send it yourself.`); }}>Remind</button>
            )
          ) : null}
          {open && !d.token ? (
            <select className="input !min-h-[34px] !w-auto !py-0 text-[13px]" aria-label={`Change status of ${d.title}`} value="" onChange={(e) => { if (e.target.value) act((s, now) => setDocStatus(s, d.id, e.target.value as Doc["status"], now)); }}>
              <option value="">Mark as…</option>
              {d.status === "sent" ? <option value="opened">Opened</option> : null}
              <option value={both ? "signed_both" : "signed"}>{both ? "Signed by both" : "Signed"}</option>
            </select>
          ) : null}
          {open ? <button className="btn sm ghost" onClick={() => setDeleting(true)}>Delete</button> : null}
        </div>
        {deleting ? (
          <Confirm title={`Delete “${d.title}”?`} yes="Delete" danger onNo={() => setDeleting(false)} onYes={async () => { setDeleting(false); if (d.token && !d.signedAt) await withdrawSignRequest(d.token).catch(() => undefined); act((s) => removeDoc(s, d.id)); onDone("Deleted."); }}>
            It&apos;s removed from Documents{d.token ? " and its signing link stops working" : ""}. This can&apos;t be undone.
          </Confirm>
        ) : null}
      </td>
    </tr>
    {reminding && p ? (
      <tr>
        <td colSpan={6}>
          <EmailDraft person={p} subject={`Reminder: please sign the ${d.title.toLowerCase()}`} text={reminder} about={{ houseId: d.houseId, dealId: d.dealId, placementId: d.placementId }}
            onCancel={() => setReminding(false)} onSent={(m) => { act((s, now) => remindDoc(s, d.id, now)); setReminding(false); onDone(m); }} />
        </td>
      </tr>
    ) : null}
    {signing && counter ? (
      <tr>
        <td colSpan={6}>
          <Countersign d={d} defaultName={acc?.me?.name ?? state.org.ownerName} onDone={(m) => { setSigning(false); if (m) onDone(m); }} />
        </td>
      </tr>
    ) : null}
    </>
  );
}

/** The team signs a document both sides sign, after the other side has. */
function Countersign({ d, defaultName, onDone }: { d: Doc; defaultName: string; onDone: (m?: string) => void }) {
  const { state } = useStore();
  const [name, setName] = useState(defaultName);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const problem = signatureProblem(name, agreed);
  return (
    <div className="flex flex-col gap-3 rounded-[14px] bg-[#f6f8f7] p-3">
      <p className="text-[14px]"><b>{d.signedName}</b> signed on {fmtDate(d.signedOn)}. <a className="underline" href={`/sign/${d.token}?view=team`} target="_blank" rel="noreferrer">Read what they signed</a> before you sign for {state.org.name}.</p>
      <label className="flex items-start gap-2 text-[13.5px]">
        <input type="checkbox" className="mt-0.5 h-5 w-5 flex-none accent-[var(--acc)]" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
        <span>I&apos;ve read it and sign it electronically for {state.org.name}. My typed name is my signature.</span>
      </label>
      <div className="flex flex-wrap items-end gap-2">
        <label className="field min-w-[220px] flex-1">Your full name<input className="input font-[cursive] text-[18px]" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} /></label>
        <button className="btn pri" disabled={busy || !!problem} onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            await countersignRequest(d.token!, name);
            onDone(`${d.title} is signed by both sides.`);
          } catch (e) {
            setError((e as { code?: string })?.code === "permission-denied" ? "That wasn't saved. It may already be signed, or the free trial has ended." : "That didn't save. Try again.");
            setBusy(false);
          }
        }}>{busy ? "Signing…" : "Sign"}</button>
        <button className="btn ghost" onClick={() => onDone()}>Cancel</button>
      </div>
      {error ? <p role="alert" className="text-[13px] font-semibold text-[#b42318]">{error}</p> : null}
    </div>
  );
}

// ---------- Files ----------

function FilesTab({ onDone }: { onDone: (m: string) => void }) {
  const { state } = useStore();
  const [adding, setAdding] = useState(false);
  const loose = state.files.filter((f) => !f.houseId && f.path);
  return (
    <>
      <div className="flex"><button className="btn sm pri ml-auto" onClick={() => setAdding(!adding)}>Add a file</button></div>
      {adding ? <FileForm onDone={(m) => { setAdding(false); if (m) onDone(m); }} /> : null}
      <div className="grid gap-5 lg:grid-cols-2">
        <FilesByHouse onAdd={() => setAdding(true)} />
        <div className="flex flex-col gap-5">
          <section className="card flex flex-col gap-2">
            <h3>Templates and other files</h3>
            <p className="muted text-[13px]">PDFs brought in as templates, and files not kept with a house. A template&apos;s PDF goes when you delete the template from Documents.</p>
            <AttachedFiles files={loose} removable={false} empty={<p className="faint text-[13px]">None yet.</p>} />
          </section>
          <SupportServices onDone={onDone} />
        </div>
      </div>
    </>
  );
}

function FilesByHouse({ onAdd }: { onAdd: () => void }) {
  const { state, act } = useStore();
  const [open, setOpen] = useState<string | null>(null);
  const [removing, setRemoving] = useState<{ id: string; name: string } | null>(null);
  const houses = state.houses.filter((h) => h.status !== "lead").map((h) => ({ h, files: state.files.filter((f) => f.houseId === h.id) })).sort((a, b) => b.files.length - a.files.length);
  return (
    <section className="card flex flex-col gap-1">
      <div className="mb-2 flex items-center justify-between"><h3>Files by house</h3><button className="btn sm ghost" onClick={onAdd}>Add a file</button></div>
      {houses.map(({ h, files }) => (
        <div key={h.id} className="border-b border-[#f0f2f1] last:border-0">
          <button className="flex w-full items-center justify-between py-2.5 text-left text-[14px]" onClick={() => setOpen(open === h.id ? null : h.id)} aria-expanded={open === h.id}>
            <b>{h.address}</b><span className="muted">{files.length} {files.length === 1 ? "file" : "files"} {open === h.id ? "▴" : "▾"}</span>
          </button>
          {open === h.id ? (
            <ul className="mb-3 flex flex-col gap-1.5 text-[13.5px]">
              {files.filter((f) => !f.path).map((f) => (
                <li key={f.id} className="flex items-center gap-2">
                  <span className="chip">{f.kind}</span>
                  {f.link ? <a className="underline" href={f.link} target="_blank" rel="noreferrer">{f.name}</a> : <span>{f.name}</span>}
                  <span className="faint ml-auto text-[12px]">{fmtDate(f.addedOn)}</span>
                  {f.kind !== "Signed" ? <button className="btn sm ghost !min-h-[26px] !px-2" aria-label={`Remove ${f.name}`} onClick={() => setRemoving({ id: f.id, name: f.name })}>×</button> : null}
                </li>
              ))}
              {!files.length ? <li className="faint">No files yet.</li> : null}
              {files.some((f) => f.path) ? <li><AttachedFiles files={files.filter((f) => f.path)} /></li> : null}
            </ul>
          ) : null}
        </div>
      ))}
      <p className="faint mt-2 text-[12.5px]">Photos and PDFs you upload are kept with the house. Signed copies stay locked in the list. Photos from repairs, turnovers and listings show here too.</p>
      {removing ? (
        <Confirm title={`Remove “${removing.name}”?`} yes="Remove" danger onNo={() => setRemoving(null)} onYes={() => { act((s) => removeFile(s, removing.id)); setRemoving(null); }}>It&apos;s taken off the list.</Confirm>
      ) : null}
    </section>
  );
}

function FileForm({ onDone }: { onDone: (m?: string) => void }) {
  const { state, act } = useStore();
  const role = useAccount()?.role;
  const upload = useUpload();
  const houses = state.houses.filter((h) => h.status !== "lead");
  const [how, setHow] = useState<"upload" | "link">("upload");
  const [houseId, setHouseId] = useState(houses[0]?.id ?? "");
  const [name, setName] = useState("");
  const [kind, setKind] = useState("Record");
  const [link, setLink] = useState("");
  const [access, setAccess] = useState<FileAccess>("team");
  const [picked, setPicked] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);
  const okLink = !link || /^https:\/\//.test(link);
  const levels = (Object.keys(ACCESS) as FileAccess[]).filter((a) => canOpen(a, role));

  const send = async () => {
    setBusy(true);
    setProblems([]);
    const files = picked.length === 1 && name.trim() ? [new File([picked[0]], name.trim() + (picked[0].name.match(/\.[^.]+$/)?.[0] ?? ""), { type: picked[0].type })] : picked;
    const p = await upload(files, { target: { houseId }, access, kind });
    setBusy(false);
    if (p.length) return setProblems(p);
    onDone(files.length === 1 ? "File uploaded." : `${files.length} files uploaded.`);
  };

  return (
    <section className="card flex flex-col gap-3 border-[var(--acc)]" aria-label="Add a file">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="mr-auto">Add a file</h3>
        <div className="flex gap-1.5" role="group" aria-label="How to add it">
          <button className={`btn sm ${how === "upload" ? "pri" : ""}`} aria-pressed={how === "upload"} onClick={() => setHow("upload")}>Upload</button>
          <button className={`btn sm ${how === "link" ? "pri" : ""}`} aria-pressed={how === "link"} onClick={() => setHow("link")}>Link to it</button>
        </div>
      </div>
      <div className="grid gap-3 md:grid-cols-4">
        <label className="field">House<select className="input" value={houseId} onChange={(e) => setHouseId(e.target.value)}>{houses.map((h) => <option key={h.id} value={h.id}>{h.address}</option>)}</select></label>
        <TextField label="Name" value={name} onChange={setName} placeholder="Water bill, October" required={how === "link"} hint={how === "upload" ? (picked.length > 1 ? "Each file keeps its own name." : "Optional. Uses the file's name.") : undefined} />
        <label className="field">Kind<select className="input" value={kind} onChange={(e) => setKind(e.target.value)}><option>Record</option><option>Photos</option><option>Receipt</option><option>Signed</option></select></label>
        {how === "link" ? (
          <TextField label="Link" value={link} onChange={setLink} placeholder="https://drive.google.com/…" hint={okLink ? "Where the file is saved." : "Use a link that starts with https://"} />
        ) : (
          <label className="field">Who can open it
            <select className="input" value={access} onChange={(e) => setAccess(e.target.value as FileAccess)}>{levels.map((a) => <option key={a} value={a}>{ACCESS[a].label}</option>)}</select>
          </label>
        )}
      </div>
      {how === "upload" ? (
        <label className="field">
          Photos or PDFs
          <input className="input" type="file" multiple accept={ACCEPT_FILES} onChange={(e) => setPicked(Array.from(e.target.files ?? []))} />
          <span className="faint text-[12.5px] font-normal">Up to 15 MB each. Big photos are made smaller so they open fast. {ACCESS[access].who}</span>
        </label>
      ) : null}
      {problems.length ? <p role="alert" className="text-[13px] font-semibold text-[#b42318]">{problems.join(" ")}</p> : null}
      <div className="flex gap-2">
        {how === "upload" ? (
          <button className="btn pri" disabled={!picked.length || !houseId || busy} onClick={send}>{busy ? "Uploading…" : picked.length > 1 ? `Upload ${picked.length} files` : "Upload"}</button>
        ) : (
          <button className="btn pri" disabled={!name.trim() || !houseId || !okLink} onClick={() => { act((s, now) => addFile(s, { houseId, name: name.trim(), kind, link: link.trim() || undefined }, now)); onDone("File added."); }}>Add file</button>
        )}
        <button className="btn ghost" onClick={() => onDone()}>Cancel</button>
      </div>
    </section>
  );
}

function SupportServices({ onDone }: { onDone: (m: string) => void }) {
  const { state, act } = useStore();
  const on = state.settings.supportServices;
  const [asking, setAsking] = useState(false);
  const toggle = () => {
    act((s) => updateSettings(s, (x) => ({ ...x, supportServices: !on })));
    onDone(on ? "Support services turned off." : "Support services turned on. The intake form arrives with cloud accounts, so only chosen staff can open it.");
  };
  return (
    <section className="card flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <h3 className="mr-auto">Support services</h3>
        <span className={`chip ${on ? "y" : ""}`}>{on ? "On" : "Off"}</span>
      </div>
      <p className="text-[14px]">A non-medical assessment (a client intake form) for licensed care or support programs. It lives here, never in applications.</p>
      <p className="muted text-[13.5px]">It asks about health, help with daily living, religion and ethnicity. Housing decisions can&apos;t use those, and giving daily care usually needs a state license. Turn this on only if you run a licensed care or support program. Its files stay apart from room decisions.</p>
      <button className="btn sm self-start" onClick={() => (on ? toggle() : setAsking(true))}>{on ? "Turn off" : "Turn on…"}</button>
      {asking ? (
        <Confirm title="Turn on support services?" yes="Turn on" onNo={() => setAsking(false)} onYes={() => { setAsking(false); toggle(); }}>
          Only do this if you run a licensed care or support program. Answers from this form must never be used to pick who gets a room.
        </Confirm>
      ) : null}
    </section>
  );
}

// ---------- Settings ----------

function SettingsTab({ onDone }: { onDone: (m: string) => void }) {
  const { state, act } = useStore();
  const base = docSettings(state);
  const [d, setD] = useState<DocSettings>(base);
  const set = <K extends keyof DocSettings>(k: K, v: DocSettings[K]) => setD((x) => ({ ...x, [k]: v }));
  const num = (k: "expireDays" | "firstReminderDays" | "reminderEveryDays" | "maxReminders", label: string, max: number, hint: string) => (
    <label className="field">{label}
      <input className="input" type="number" min={0} max={max} value={d[k]} onChange={(e) => set(k, Math.max(0, Math.min(max, Math.round(Number(e.target.value) || 0))))} />
      <span className="faint text-[12.5px] font-normal">{hint}</span>
    </label>
  );
  const changed = JSON.stringify(d) !== JSON.stringify(base);
  const problem = !d.typed && !d.drawn ? "Allow at least one way to sign." : !d.senderName.trim() ? "Add the sender's name." : null;
  return (
    <section className="card flex max-w-[760px] flex-col gap-4">
      <h3>Signing settings</h3>
      <p className="muted text-[13.5px]">These apply to documents you send from now on. Ones already sent keep the settings they went out with.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {num("expireDays", "Links stop working after (days)", 365, d.expireDays ? `About ${Math.round(d.expireDays / 7)} weeks. You can change it each time you send.` : "0: links don't expire.")}
        <TextField label="Sender's name" value={d.senderName} onChange={(v) => set("senderName", v)} hint="Shown to signers as who sent it." />
      </div>
      <fieldset className="grid gap-3 sm:grid-cols-3">
        <legend className="field mb-1.5">Reminders</legend>
        {num("firstReminderDays", "First reminder after (days)", 60, "Shows “Reminder due” on the document.")}
        {num("reminderEveryDays", "Then every (days)", 60, "Until they sign.")}
        {num("maxReminders", "At most", 20, d.maxReminders ? `${d.maxReminders} ${d.maxReminders === 1 ? "reminder" : "reminders"}.` : "0: no reminders.")}
      </fieldset>
      <fieldset className="flex flex-col gap-2 text-[14px]">
        <legend className="field mb-1.5">How people sign</legend>
        <label className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4 accent-[var(--acc)]" checked={d.typed} onChange={(e) => set("typed", e.target.checked)} />Type their name as a signature</label>
        <label className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4 accent-[var(--acc)]" checked={d.drawn} onChange={(e) => set("drawn", e.target.checked)} />Draw a signature with a finger or mouse</label>
        <label className="flex items-start gap-2"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-[var(--acc)]" checked={d.consent} onChange={(e) => set("consent", e.target.checked)} /><span>Ask each signer to agree to sign electronically first<span className="faint block text-[12.5px]">Recommended: e-signature laws expect people to agree to it.</span></span></label>
      </fieldset>
      {problem ? <p role="alert" className="text-[13px] font-semibold text-[#b42318]">{problem}</p> : null}
      <div className="flex gap-2">
        <button className="btn pri" disabled={!changed || !!problem} onClick={() => { act((s) => saveDocSettings(s, d, docSettings(s))); onDone("Signing settings saved."); }}>Save</button>
        {changed ? <button className="btn ghost" onClick={() => setD(base)}>Undo changes</button> : null}
      </div>
    </section>
  );
}
