"use client";

// Documents › Send for signing: choose who signs as each role, then make one private link each.

import { useState } from "react";
import { useStore } from "@/lib/store";
import { useAccount } from "@/lib/cloud/auth";
import { dayString, uid } from "@/lib/ops";
import { addDoc } from "@/lib/ops-run";
import { fileUrl, saveFile } from "@/lib/files";
import { ROLE_COLOR, ROLE_LABEL, type DocSource, type SignerRole } from "@/lib/esign-types";
import { docSettings, planSend, prefill, recipientProblem, rolesOf, sendBody, sendPages, signedText, type Recipient } from "@/lib/esign";
import { fingerprint, newToken, signingLink, signingMessage } from "@/lib/signing";
import { saveSignRequest } from "@/lib/signing-store";
import { sha256Bytes, signingPdfPath } from "@/lib/esign-pdf";
import { logDocEvent, recordSend } from "@/lib/ops-docs";
import type { AppState, Doc, Person } from "@/lib/types";
import { EmailDraft } from "@/components/Email";
import { Modal } from "./Modal";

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

export function SendDialog({ source, onClose }: { source: DocSource; onClose: (msg?: string) => void }) {
  const { state, act, mode } = useStore();
  const me = useAccount()?.me;
  const roles = rolesOf(source);
  const cfg = docSettings(state);
  const [recips, setRecips] = useState<Record<string, Recipient>>(() => Object.fromEntries(roles.map((r) => {
    if (r === "company") return [r, { role: r, name: me?.name || state.org.ownerName, email: me?.email || undefined }];
    if (r === "witness") return [r, { role: r, name: "" }];
    return [r, { role: r, name: "" }];
  })));
  const [houseId, setHouseId] = useState<string | null>(null);
  const [days, setDays] = useState(cfg.expireDays);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<Doc | null>(null);

  const list = roles.map((r) => recips[r]);
  const main = list.find((x) => x.personId);
  const hid = houseId ?? houseOf(state, main?.personId);
  const problem = recipientProblem(roles, list);
  const set = (r: SignerRole, p: Partial<Recipient>) => setRecips((x) => ({ ...x, [r]: { ...x[r], ...p } }));

  const send = async () => {
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      const now = new Date().toISOString();
      const today = dayString(new Date(now));
      const ctx = { recipients: list, houseId: hid || undefined };
      const fields = prefill(state, source.fields, ctx, today);
      const body = sendBody(state, source, ctx, today);
      let pdfPath: string | undefined;
      if (source.pdf) {
        const blob = await (await fetch(await fileUrl(mode, source.pdf.path))).blob();
        if ((await sha256Bytes(await blob.arrayBuffer())) !== source.pdf.sha) throw new Error("The saved PDF has changed since it was uploaded. Upload it again.");
        pdfPath = signingPdfPath(state.org.id, newToken());
        await saveFile(mode, pdfPath, new Blob([blob], { type: "application/pdf" }));
      }
      const hash = await fingerprint(signedText(body, fields, sendPages(source, body)));
      const plan = planSend(state, {
        docId: uid("doc"), source, ctx, tokens: roles.map(() => newToken()), hash, fields,
        settings: { ...cfg, expireDays: Math.max(0, Math.min(365, Math.round(days))) }, pdfPath,
      }, now);
      for (const r of plan.requests) await saveSignRequest(r);
      act((s) => recordSend(s, plan));
      setSent(plan.doc);
    } catch (e) {
      const code = (e as { code?: string })?.code;
      setError(code === "permission-denied" || code === "storage/unauthorized" ? "That wasn't saved. Your plan may not allow changes right now: see Settings › Billing." : (e as Error)?.message || "That didn't save. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const paper = () => {
    act((s, now) => addDoc(s, { template: source.template ?? "custom", title: source.title, personId: main?.personId, houseId: hid || undefined, status: "sent", sentOn: dayString(new Date()) }, now).state);
    onClose(`${source.title} marked as sent on paper. Mark it signed when it comes back.`);
  };

  if (sent) return <Links doc={sent} onClose={() => onClose(`${sent.title} sent for signing.`)} />;

  return (
    <Modal
      title={`Send “${source.title}”`}
      onClose={() => onClose()}
      footer={<>
        <button className="btn ghost" onClick={paper} disabled={!main}>Record as sent on paper</button>
        <button className="btn" onClick={() => onClose()}>Cancel</button>
        <button className="btn pri" disabled={busy || !!problem} onClick={send}>{busy ? "Making the links…" : roles.length > 1 ? `Make ${roles.length} signing links` : "Make the signing link"}</button>
      </>}
    >
      <p className="muted text-[13.5px]">{roles.length > 1 ? (source.inOrder ? "Each person gets their own private link and signs in this order. Nobody can sign before the person ahead of them." : "Each person gets their own private link and can sign in any order.") : "They get a private link and sign with no account needed."}</p>
      <ol className="flex flex-col gap-3">
        {roles.map((r, i) => {
          const x = recips[r];
          const options = peopleFor(state, r);
          return (
            <li key={r} className="flex flex-col gap-2 rounded-[14px] border border-[var(--line)] p-3">
              <span className="flex items-center gap-2 text-[13px] font-bold"><span className="h-3 w-3 rounded-full" style={{ background: ROLE_COLOR[r] }} />{source.inOrder && roles.length > 1 ? `${i + 1}. ` : ""}{ROLE_LABEL[r]}</span>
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
      {error ? <p role="alert" className="text-[13.5px] font-semibold text-[#b42318]">{error}</p> : null}
    </Modal>
  );
}

/** The links just made (or still open), with a message to send each signer. */
export function Links({ doc, onClose }: { doc: Doc; onClose: () => void }) {
  const { state, act } = useStore();
  const [emailing, setEmailing] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const live = state.docs.find((d) => d.id === doc.id) ?? doc;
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
