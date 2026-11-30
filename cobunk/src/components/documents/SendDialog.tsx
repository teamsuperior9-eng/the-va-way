"use client";

// Documents › Send for signing, one document or several as a packet. The send is a flow:
//   1 Who signs      one person for each role (the same people across a packet)
//   2 Fills itself   the {merge_fields} and prefilled fields, from the person, house and company.
//                    Anything CoBunk can't fill is highlighted, with a box to type it in
//   3 Rules check    the fair housing check; anything it finds stops the send until it's fixed
//   4 Fingerprint    each document's exact text is fingerprinted (SHA-256) and its template version noted
// Then one private link per signer for each document. A packet's signers get one link each that
// takes them through every document in order (doc-flow.ts packetLink).

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { useAccount } from "@/lib/cloud/auth";
import { dayString, uid } from "@/lib/ops";
import { addDoc } from "@/lib/ops-run";
import { fileUrl, saveFile } from "@/lib/files";
import { ROLE_COLOR, ROLE_LABEL, type DocSource, type SignerRole } from "@/lib/esign-types";
import { docSettings, planSend, prefill, recipientProblem, rolesOf, sendBody, sendPages, signedText, withEvent, type Recipient, type SendContext } from "@/lib/esign";
import { fingerprint, newToken, signingLink, signingMessage } from "@/lib/signing";
import { saveSignRequest } from "@/lib/signing-store";
import { sha256Bytes, signingPdfPath } from "@/lib/esign-pdf";
import { logDocEvent, recordSend } from "@/lib/ops-docs";
import { mergePlan, packetDocs, packetInfo, packetLink, packetMessage, packetRoles, packetSigners, sendFlags, templateText, templateVersion, withTypedValues, type MergeItem, type RuleFlag } from "@/lib/doc-flow";
import type { AppState, Doc, Person } from "@/lib/types";
import type { DocEsign, TemplateVersion } from "@/lib/esign-types";
import { EmailDraft } from "@/components/Email";
import { Modal } from "./Modal";
import { PacketArt, PaperArt, PrintArt } from "./DocArt";

const origin = () => (typeof window === "undefined" ? "" : window.location.origin);

function peopleFor(s: AppState, role: SignerRole): Person[] {
  const want = role === "landlord" ? ["landlord", "owner_lead"] : role === "member" ? ["member", "applicant"] : [];
  return s.people.filter((p) => p.roles.some((r) => want.includes(r))).sort((a, b) => Number(b.roles.includes("member")) - Number(a.roles.includes("member")) || a.name.localeCompare(b.name));
}

function houseOf(s: AppState, personId?: string) {
  if (!personId) return "";
  return s.accounts.find((a) => a.personId === personId && !a.endOn)?.houseId
    ?? s.houses.find((h) => h.rooms.some((r) => r.beds.some((b) => b.memberId === personId || b.matchedId === personId)))?.id
    ?? s.houses.find((h) => h.ownerId === personId)?.id
    ?? "";
}

type Step = { n: number; label: string; state: "ok" | "warn" | "block" };

/** The four steps of a send, as a picture across the top. */
function SendFlow({ steps }: { steps: Step[] }) {
  return (
    <ol className="dc-sendflow" aria-label="Before it goes">
      {steps.map((x) => (
        <li key={x.n} className={x.state}><span className="dc-sn">{x.state === "block" ? "!" : x.state === "ok" ? "✓" : x.n}</span><span>{x.label}</span></li>
      ))}
      <li className="go"><span className="dc-sn">➤</span><span>Links go out</span></li>
    </ol>
  );
}

export function SendDialog({ source, sources: many, onClose }: { source?: DocSource; sources?: DocSource[]; onClose: (msg?: string) => void }) {
  const { state, act, mode } = useStore();
  const me = useAccount()?.me;
  const sources = useMemo(() => many ?? (source ? [source] : []), [many, source]);
  const isPacket = sources.length > 1;
  const roles = packetRoles(sources);
  const cfg = docSettings(state);
  const [recips, setRecips] = useState<Record<string, Recipient>>(() => Object.fromEntries(roles.map((r) => (r === "company" ? [r, { role: r, name: me?.name || state.org.ownerName, email: me?.email || undefined }] : [r, { role: r, name: "" }]))));
  const [houseId, setHouseId] = useState<string | null>(null);
  const [days, setDays] = useState(cfg.expireDays);
  const [title, setTitle] = useState(isPacket ? "Move-in packet" : "");
  const [extra, setExtra] = useState<Record<string, string>>({});
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [versions, setVersions] = useState<Record<string, TemplateVersion>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<Doc[] | null>(null);

  const list = roles.map((r) => recips[r]);
  const main = list.find((x) => x.personId);
  const hid = houseId ?? houseOf(state, main?.personId);
  const problem = recipientProblem(roles, list) ?? (isPacket && title.trim().length < 2 ? "Give the packet a name." : null);
  const set = (r: SignerRole, p: Partial<Recipient>) => setRecips((x) => ({ ...x, [r]: { ...x[r], ...p } }));
  const today = dayString(new Date());
  const ctxFor = (src: DocSource): SendContext => ({ recipients: rolesOf(src).map((r) => recips[r]), houseId: hid || undefined });
  const typedFor = (src: DocSource) => Object.fromEntries(Object.entries(typed).filter(([k]) => k.startsWith(`${src.id}:`)).map(([k, v]) => [k.slice(src.id.length + 1), v]));

  // What each document becomes for these signers and this house.
  const prepared = sources.map((src) => {
    const ctx = ctxFor(src);
    const fields = withTypedValues(prefill(state, src.fields, ctx, today), typedFor(src));
    const body = sendBody(state, src, ctx, today, extra);
    return { src, ctx, fields, body, merge: mergePlan(state, src, ctx, today, extra, typedFor(src)), flags: sendFlags(src, body, fields) };
  });
  const missing = prepared.reduce((n, p) => n + p.merge.missing.length, 0);
  const flags: { src: DocSource; f: RuleFlag }[] = prepared.flatMap((p) => p.flags.map((f) => ({ src: p.src, f })));
  const blocked = flags.length > 0;

  // The template version each one goes out as (worked out from its fingerprint).
  const key = sources.map((x) => `${x.id}@${x.updatedAt}`).join(",");
  useEffect(() => {
    let live = true;
    Promise.all(sources.map(async (src) => [src.id, templateVersion(state.docs, src.id, await fingerprint(templateText(src)), src.updatedAt)] as const))
      .then((v) => { if (live) setVersions(Object.fromEntries(v)); })
      .catch(() => {});
    return () => { live = false; };
    // Worked out again when a document changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, state.docs.length]);

  const send = async () => {
    if (problem) return setError(problem);
    if (blocked) return setError("Fix what the rules check found first.");
    setBusy(true);
    setError(null);
    try {
      const now = new Date().toISOString();
      const packetId = isPacket ? uid("pkt") : undefined;
      const docIds = sources.map(() => uid("doc"));
      const planned: ReturnType<typeof planSend>[] = [];
      for (const [i, p] of prepared.entries()) {
        let pdfPath: string | undefined;
        if (p.src.pdf) {
          const blob = await (await fetch(await fileUrl(mode, p.src.pdf.path))).blob();
          if ((await sha256Bytes(await blob.arrayBuffer())) !== p.src.pdf.sha) throw new Error(`The saved PDF of “${p.src.title}” has changed since it was uploaded. Upload it again.`);
          pdfPath = signingPdfPath(state.org.id, newToken());
          await saveFile(mode, pdfPath, new Blob([blob], { type: "application/pdf" }));
        }
        const hash = await fingerprint(signedText(p.body, p.fields, sendPages(p.src, p.body)));
        const version = templateVersion([...state.docs, ...planned.map((x) => x.doc)], p.src.id, await fingerprint(templateText(p.src)), p.src.updatedAt);
        const plan = planSend(state, {
          docId: docIds[i], source: p.src, ctx: p.ctx, tokens: rolesOf(p.src).map(() => newToken()), hash, fields: p.fields,
          settings: { ...cfg, expireDays: Math.max(0, Math.min(365, Math.round(days))) }, pdfPath,
        }, now);
        // A send of the body as filled in here (merge fields the sender typed included).
        let esign: DocEsign = { ...plan.doc.esign!, version };
        if (packetId) esign = withEvent({ ...esign, packet: packetInfo(packetId, title, docIds, i) }, { at: now, what: `In the packet “${title.trim()}”, ${i + 1} of ${sources.length}` });
        planned.push({ ...plan, doc: { ...plan.doc, esign } });
      }
      for (const plan of planned) for (const r of plan.requests) await saveSignRequest(r);
      act((s) => planned.reduceRight((acc, plan) => recordSend(acc, plan), s));
      setSent(planned.map((x) => x.doc));
    } catch (e) {
      const code = (e as { code?: string })?.code;
      setError(code === "permission-denied" ? "That wasn't saved. Your plan may not allow changes right now: see Settings › Billing." : code === "storage/unauthorized" ? "That file wasn't saved: your account can't add files for this company. Ask the owner to check your spot in Settings › Team." : (e as Error)?.message || "That didn't save. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const paper = () => {
    const src = sources[0];
    act((s, now) => addDoc(s, { template: src.template ?? "custom", title: src.title, personId: main?.personId, houseId: hid || undefined, status: "sent", sentOn: dayString(new Date()) }, now).state);
    onClose(`${src.title} marked as sent on paper. Mark it signed when it comes back.`);
  };

  if (sent) {
    if (sent.length > 1) return <PacketLinks packetId={sent[0].esign!.packet!.id} fallback={sent} onClose={() => onClose(`${title.trim()} sent: ${sent.length} documents, one link each.`)} />;
    return <Links doc={sent[0]} onClose={() => onClose(`${sent[0].title} sent for signing.`)} />;
  }

  const steps: Step[] = [
    { n: 1, label: "Who signs", state: recipientProblem(roles, list) ? "warn" : "ok" },
    { n: 2, label: missing ? `Fills itself · ${missing} to check` : "Fills itself", state: missing ? "warn" : "ok" },
    { n: 3, label: blocked ? `Rules check · ${flags.length} to fix` : "Rules check", state: blocked ? "block" : "ok" },
    { n: 4, label: "Fingerprint", state: "ok" },
  ];

  return (
    <Modal
      title={isPacket ? `Send ${sources.length} documents as a packet` : `Send “${sources[0]?.title}”`}
      onClose={() => onClose()}
      wide
      footer={<>
        {!isPacket ? <button className="btn ghost" onClick={paper} disabled={!main}>Record as sent on paper</button> : null}
        <button className="btn" onClick={() => onClose()}>Cancel</button>
        <button className="btn pri" disabled={busy || !!problem || blocked} title={blocked ? "Fix what the rules check found first." : problem ?? undefined} onClick={send}>
          {busy ? "Making the links…" : isPacket ? `Send the packet to ${roles.length} ${roles.length === 1 ? "person" : "people"}` : roles.length > 1 ? `Make ${roles.length} signing links` : "Make the signing link"}
        </button>
      </>}
    >
      <SendFlow steps={steps} />

      {isPacket ? (
        <div className="dc-packet-head">
          <PacketArt size={52} />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <label className="field">Packet name<input className="input" value={title} maxLength={150} onChange={(e) => setTitle(e.target.value)} /></label>
            <ol className="dc-packet-row">{sources.map((x, i) => <li key={x.id}><span><span className="dc-pn">{i + 1}</span><span className="min-w-0 truncate">{x.title}</span></span></li>)}</ol>
            <p className="faint text-[12.5px]">One email and one link each. They sign them in this order, one after the other, on their phone or computer. The packet is signed once every document is.</p>
          </div>
        </div>
      ) : null}

      <section className="flex flex-col gap-2" aria-label="Who signs">
        <h3 className="dc-sec"><span>1</span>Who signs</h3>
        <p className="muted text-[13.5px]">{roles.length > 1 ? (sources.every((x) => x.inOrder) ? "Each person gets their own private link and signs in this order. Nobody can sign before the person ahead of them." : "Each person gets their own private link.") : "They get a private link and sign with no account needed."}</p>
        <ol className="grid gap-3 md:grid-cols-2">
          {roles.map((r, i) => {
            const x = recips[r];
            const options = peopleFor(state, r);
            return (
              <li key={r} className="flex flex-col gap-2 rounded-[14px] border border-[var(--line)] p-3">
                <span className="flex items-center gap-2 text-[13px] font-bold"><span className="h-3 w-3 rounded-full" style={{ background: ROLE_COLOR[r] }} />{roles.length > 1 ? `${i + 1}. ` : ""}{ROLE_LABEL[r]}</span>
                {options.length ? (
                  <label className="field">Who
                    <select className="input" value={x.personId ?? ""} onChange={(e) => { const p = state.people.find((y) => y.id === e.target.value); set(r, p ? { personId: p.id, name: p.name, email: p.email } : { personId: undefined, name: "" }); if (p) setHouseId(null); }}>
                      <option value="">Choose…</option>
                      {options.map((p) => <option key={p.id} value={p.id}>{p.name}{p.email ? ` · ${p.email}` : ""}</option>)}
                    </select>
                  </label>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2">
                    <label className="field">Name<input className="input" value={x.name} onChange={(e) => set(r, { name: e.target.value })} maxLength={100} /></label>
                    <label className="field">Email (optional)<input className="input" type="email" value={x.email ?? ""} onChange={(e) => set(r, { email: e.target.value || undefined })} /></label>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="field">House (fills in the address and room)
            <select className="input" value={hid} onChange={(e) => setHouseId(e.target.value)}>
              <option value="">None</option>
              {state.houses.map((h) => <option key={h.id} value={h.id}>{h.address}</option>)}
            </select>
          </label>
          <label className="field">Links stop working after
            <span className="flex items-center gap-2"><input className="input !w-[90px]" type="number" min={0} max={365} value={days} onChange={(e) => setDays(Number(e.target.value))} /><span className="font-normal">days{days <= 0 ? " (never)" : ""}</span></span>
          </label>
        </div>
      </section>

      <section className="flex flex-col gap-2" aria-label="Fills itself">
        <h3 className="dc-sec"><span>2</span>Fills itself</h3>
        <p className="muted text-[13.5px]">The same <code>{"{field}"}</code> style as your messages, filled from the person, the house and your company. <b className="text-[var(--gold-ink)]">Highlighted</b> ones aren&apos;t in your records: type them here, or leave them as a blank line{prepared.some((p) => p.merge.missing.some((m) => m.signerFills)) ? " (or for the signer to fill in)" : ""}.</p>
        {prepared.map((p) => (
          <div key={p.src.id} className="flex flex-col gap-1.5">
            {isPacket ? <b className="text-[13px]">{p.src.title}</b> : null}
            {p.merge.items.length ? (
              <ul className="dc-merge">
                {p.merge.items.map((m) => <MergeChip key={m.key} m={m} value={m.where === "text" ? extra[m.key] ?? "" : typed[`${p.src.id}:${m.key}`] ?? ""}
                  onChange={(v) => (m.where === "text" ? setExtra((x) => ({ ...x, [m.key]: v })) : setTyped((x) => ({ ...x, [`${p.src.id}:${m.key}`]: v })))} />)}
              </ul>
            ) : <p className="faint text-[12.5px]">Nothing to fill in: it goes as written.</p>}
          </div>
        ))}
      </section>

      <section className="flex flex-col gap-2" aria-label="Rules check">
        <h3 className="dc-sec"><span>3</span>Rules check</h3>
        {blocked ? (
          <div className="dc-rules bad" role="alert">
            <p className="text-[13.5px] font-semibold">It can&apos;t go until {flags.length === 1 ? "this is" : "these are"} fixed. Fair housing rules apply to every document you send.</p>
            <ul className="flex flex-col gap-2">
              {flags.map(({ src, f }, i) => (
                <li key={i} className="text-[13.5px]">
                  <b>“{f.text}”</b>{isPacket ? <span className="faint"> in {src.title}</span> : null}: {f.why} <span className="muted">Fix: {f.fix}</span>
                  {" "}<Link className="font-semibold underline" href={`/documents/${src.id}`} onClick={() => onClose()}>Edit the document</Link>
                </li>
              ))}
            </ul>
          </div>
        ) : <div className="dc-rules ok"><span className="dc-ok" aria-hidden="true">✓</span><p className="text-[13.5px]">Nothing to fix. No fair housing problems in {isPacket ? "these documents" : "the text, the fields or their choices"}.</p></div>}
      </section>

      <section className="flex flex-col gap-2" aria-label="Fingerprint">
        <h3 className="dc-sec"><span>4</span>Fingerprint and version</h3>
        <div className="dc-print">
          <PrintArt />
          <ul className="flex min-w-0 flex-1 flex-col gap-1 text-[13px]">
            {sources.map((x) => {
              const v = versions[x.id];
              const sentBefore = state.docs.some((d) => d.esign?.sourceId === x.id && d.esign.version?.n === v?.n);
              return <li key={x.id} className="flex flex-wrap items-center gap-2"><PaperArt size={16} /><b>{x.title}</b><span className="chip !text-[11.5px]">{v ? `Version ${v.n}` : "…"}</span><span className="faint">{!v ? "" : sentBefore ? "the same as last time" : v.n > 1 ? "changed since the last send" : "its first send"}</span></li>;
            })}
          </ul>
        </div>
        <p className="faint text-[12.5px]">When it goes, the exact text and fields are fingerprinted (SHA-256). Each signer&apos;s page checks it before they sign, and “Verify this copy” on the document checks it again later.</p>
      </section>
      {error ? <p role="alert" className="text-[13.5px] font-semibold text-[#b42318]">{error}</p> : null}
    </Modal>
  );
}

/** One merge field: filled (green, with what it became) or not in the records (highlighted, with a box). */
function MergeChip({ m, value, onChange }: { m: MergeItem; value: string; onChange: (v: string) => void }) {
  const name = m.where === "text" ? `{${m.key}}` : m.label;
  if (m.filled && !value) return <li className="dc-mf ok" title={m.where === "text" ? m.label : undefined}><span className="dc-mk">{name}</span><span className="dc-mv">{m.value}</span></li>;
  return (
    <li className={`dc-mf ${m.filled ? "ok" : "miss"}`}>
      <span className="dc-mk">{name}</span>
      <input className="input dc-mi" aria-label={m.where === "text" ? `${m.label} (${name})` : m.label} value={value} maxLength={300} onChange={(e) => onChange(e.target.value)}
        placeholder={m.where === "text" ? `${m.label}: or leave a blank line` : m.signerFills ? "Or leave it for the signer" : "Not in your records"} />
    </li>
  );
}

/** The links just made (or still open), with a message to send each signer. */
export function Links({ doc, onClose }: { doc: Doc; onClose: () => void }) {
  const { state, act } = useStore();
  const [emailing, setEmailing] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const live = state.docs.find((d) => d.id === doc.id) ?? doc;
  if (live.esign?.packet) return <PacketLinks packetId={live.esign.packet.id} onClose={onClose} />;
  const signers = live.esign?.signers ?? [];
  return (
    <Modal title="Signing links" onClose={onClose} footer={<button className="btn pri" onClick={onClose}>Done</button>}>
      <p className="muted text-[13.5px]">Send each person their own link: by email from here, or copy it into a text. It updates here as they open and sign.{live.esign?.expiresOn ? ` The links work until ${new Date(`${live.esign.expiresOn}T12:00:00`).toLocaleDateString("en-US", { month: "long", day: "numeric" })}.` : ""}</p>
      <ul className="flex flex-col gap-3">
        {signers.map((sg) => {
          const link = signingLink(origin(), sg.token);
          const p = state.people.find((x) => x.id === sg.personId);
          const msg = signingMessage(state, live, sg.name, link, { memberApp: !!p?.roles.includes("member") });
          return (
            <li key={sg.id} className="flex flex-col gap-2 rounded-[14px] border border-[var(--line)] p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="h-3 w-3 rounded-full" style={{ background: ROLE_COLOR[sg.role] }} />
                <b className="text-[14px]">{sg.name}</b><span className="muted text-[12.5px]">{ROLE_LABEL[sg.role]}</span>
                <span className={`chip ml-auto ${sg.status === "signed" ? "g" : sg.status === "declined" ? "r" : sg.status === "opened" ? "y" : ""}`}>{sg.status === "sent" ? "Not opened" : sg.status[0].toUpperCase() + sg.status.slice(1)}</span>
              </div>
              <code className="break-all rounded-[10px] bg-[#f6f8f7] p-2 text-[12.5px]">{link}</code>
              {sg.status !== "signed" && sg.status !== "declined" ? (
                <div className="flex flex-wrap gap-2">
                  {p?.email ? <button className="btn sm pri" aria-expanded={emailing === sg.id} onClick={() => setEmailing(emailing === sg.id ? null : sg.id)}>Email it</button> : null}
                  <button className="btn sm" onClick={() => { navigator.clipboard?.writeText(msg); setCopied(sg.id); }}>{copied === sg.id ? "Copied" : "Copy message & link"}</button>
                  <a className="btn sm ghost" href={link} target="_blank" rel="noreferrer">{sg.role === "company" ? "Sign it now" : "Open"}</a>
                </div>
              ) : null}
              {emailing === sg.id && p ? (
                <EmailDraft person={p} subject={`Please sign: ${live.title}`} text={msg} about={{ houseId: live.houseId }} onCancel={() => setEmailing(null)} onSent={() => { setEmailing(null); act((s, now) => logDocEvent(s, live.id, `Link emailed to ${sg.name}`, now)); }} />
              ) : null}
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}

/** A packet's links: one per signer, taking them through every document in order. */
export function PacketLinks({ packetId, fallback, onClose }: { packetId: string; fallback?: Doc[]; onClose: () => void }) {
  const { state, act } = useStore();
  const [emailing, setEmailing] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const found = packetDocs(state, packetId);
  const docs = found.length ? found : fallback ?? [];
  const title = docs[0]?.esign?.packet?.title ?? "Packet";
  const signers = packetSigners(docs);
  const statusOf = (token: string) => docs.flatMap((d) => d.esign?.signers ?? []).find((x) => x.token === token)?.status;
  return (
    <Modal title={`${title}: signing links`} onClose={onClose} footer={<button className="btn pri" onClick={onClose}>Done</button>}>
      <div className="flex items-center gap-3"><PacketArt size={44} /><p className="muted text-[13.5px]">One link each. It opens the first document, then takes them to the next as each one is signed. It updates here as they go.</p></div>
      <ul className="flex flex-col gap-3">
        {signers.map((sg) => {
          const link = packetLink(origin(), sg.tokens);
          const p = state.people.find((x) => x.id === sg.personId);
          const msg = packetMessage(state, title, sg.titles, sg.name, link);
          const done = sg.tokens.filter((t) => statusOf(t) === "signed").length;
          const finished = done === sg.tokens.length;
          return (
            <li key={sg.key} className="flex flex-col gap-2 rounded-[14px] border border-[var(--line)] p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="h-3 w-3 rounded-full" style={{ background: ROLE_COLOR[sg.role] }} />
                <b className="text-[14px]">{sg.name}</b><span className="muted text-[12.5px]">{ROLE_LABEL[sg.role]}</span>
                <span className="dc-mini ml-auto" aria-label={`${done} of ${sg.tokens.length} signed`}>{sg.tokens.map((t) => <span key={t} className={`dc-md ${statusOf(t) === "signed" ? "done" : statusOf(t) === "declined" ? "stop" : statusOf(t) === "opened" ? "now" : "next"}`} />)}</span>
                <span className="faint text-[12px]">{done} of {sg.tokens.length} signed</span>
              </div>
              <code className="break-all rounded-[10px] bg-[#f6f8f7] p-2 text-[12.5px]">{link}</code>
              {!finished ? (
                <div className="flex flex-wrap gap-2">
                  {p?.email ? <button className="btn sm pri" aria-expanded={emailing === sg.key} onClick={() => setEmailing(emailing === sg.key ? null : sg.key)}>Email it</button> : null}
                  <button className="btn sm" onClick={() => { navigator.clipboard?.writeText(msg); setCopied(sg.key); }}>{copied === sg.key ? "Copied" : "Copy message & link"}</button>
                  <a className="btn sm ghost" href={link} target="_blank" rel="noreferrer">{sg.role === "company" ? "Sign them now" : "Open"}</a>
                </div>
              ) : null}
              {emailing === sg.key && p ? (
                <EmailDraft person={p} subject={`Please sign: ${title}`} text={msg} about={{ houseId: docs[0]?.houseId }} onCancel={() => setEmailing(null)}
                  onSent={() => { setEmailing(null); act((s, now) => docs.reduce((acc, d) => logDocEvent(acc, d.id, `Packet link emailed to ${sg.name}`, now), s)); }} />
              ) : null}
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}
