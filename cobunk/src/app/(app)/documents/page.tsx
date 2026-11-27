"use client";

import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { dayString } from "@/lib/ops";
import { updateSettings } from "@/lib/ops-fill";
import { addDoc, addFile, remindDoc, removeFile, setDocStatus } from "@/lib/ops-run";
import { DOC_STATUS, DOC_TEMPLATES, docSignMessage, type DocTemplate } from "@/lib/run-data";
import type { Doc, FileAccess, Person } from "@/lib/types";
import { ACCESS, ACCEPT_FILES, canOpen } from "@/lib/attach";
import { useAccount } from "@/lib/cloud/auth";
import { AttachedFiles, useUpload } from "@/components/Files";
import { EmailDraft } from "@/components/Email";
import { HouseLink, PersonLink, ROLE_LABEL, TextField, fmtDate, money, useToast } from "@/components/ui";

const TEMPLATE_CHIP: Record<DocTemplate["status"], { text: string; tone: string }> = {
  ready: { text: "Ready", tone: "g" },
  lawyer: { text: "Have a lawyer review", tone: "y" },
  tool: { text: "", tone: "" },
};

function whoLabel(p?: Person) {
  if (!p) return "";
  const role = p.roles.includes("landlord") || p.roles.includes("owner_lead") ? "landlord" : p.roles[0];
  return role === "landlord" ? `${p.name} · landlord` : role ? `${p.name} · ${ROLE_LABEL[role].toLowerCase()}` : p.name;
}

export default function DocumentsPage() {
  const { state } = useStore();
  const toast = useToast();
  const [sending, setSending] = useState<string | null>(null);
  const [addingFile, setAddingFile] = useState(false);
  const order: Record<Doc["status"], number> = { opened: 0, sent: 1, draft: 2, signed: 3, signed_both: 3 };
  const docs = [...state.docs].sort((a, b) => order[a.status] - order[b.status] || (b.sentOn ?? "").localeCompare(a.sentOn ?? ""));
  const waiting = docs.filter((d) => d.status === "sent" || d.status === "opened").length;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-2">
        <p className="muted mr-auto text-[14px]">Agreements, leases and forms: who has signed and who you&apos;re still waiting on.</p>
        <button className="btn sm" onClick={() => setAddingFile(!addingFile)}>Add a file</button>
        <button className="btn sm pri" onClick={() => setSending(sending ? null : "membership")}>Send for signature</button>
      </div>
      {sending ? <SendForm initial={sending} onDone={(m) => { setSending(null); if (m) toast.show(m); }} /> : null}
      {addingFile ? <FileForm onDone={(m) => { setAddingFile(false); if (m) toast.show(m); }} /> : null}

      <section className="card flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline gap-2"><h3 className="mr-auto">Waiting on signatures</h3><span className="muted text-[13px]">{waiting} waiting · use Remind every couple of days</span></div>
        <div className="overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>Document</th><th>Sent to</th><th>For</th><th>Sent</th><th>Status</th><th /></tr></thead>
            <tbody>{docs.map((d) => <DocRow key={d.id} d={d} onDone={toast.show} />)}</tbody>
          </table>
        </div>
        <p className="faint text-[12.5px]">E-signing arrives with cloud accounts. Until then, send the document yourself (email or print), then mark it here when it&apos;s opened and signed.</p>
      </section>

      <Templates onSend={(k) => { setSending(k); window.scrollTo({ top: 0, behavior: "smooth" }); }} />

      <div className="grid gap-5 lg:grid-cols-2">
        <FilesByHouse onAdd={() => setAddingFile(true)} />
        <SupportServices onDone={toast.show} />
      </div>
      {toast.node}
    </div>
  );
}

function DocRow({ d, onDone }: { d: Doc; onDone: (m: string) => void }) {
  const { state, act } = useStore();
  const p = state.people.find((x) => x.id === d.personId);
  const h = state.houses.find((x) => x.id === d.houseId);
  const placement = state.placements.find((x) => x.id === d.placementId);
  const bed = h?.rooms.flatMap((r) => r.beds).find((b) => b.memberId === d.personId);
  const both = DOC_TEMPLATES.find((t) => t.key === d.template)?.signs === "both";
  const st = DOC_STATUS[d.status];
  const open = d.status === "sent" || d.status === "opened" || d.status === "draft";
  const [reminding, setReminding] = useState(false);
  const reminder = `Hi ${p?.name.split(" ")[0] ?? "there"}, just a reminder to sign the ${d.title.toLowerCase()}${h ? ` for ${h.address}` : ""}. Thank you!`;
  return (
    <>
    <tr>
      <td><b className="font-semibold">{d.title}</b></td>
      <td>{p ? <PersonLink p={p} /> : "—"}<span className="muted text-[12.5px]">{p ? ` ${whoLabel(p).replace(p.name, "")}` : ""}</span></td>
      <td>{h ? <><HouseLink h={h} />{bed ? <span className="muted"> · {bed.label}</span> : null}</> : placement ? <Link className="underline" href={`/placements/${placement.id}`}>Application</Link> : d.template === "consent" ? <span className="muted">Application</span> : "—"}</td>
      <td className="muted">{fmtDate(d.sentOn) || "—"}{d.remindedOn ? <span className="faint block text-[12px]">Reminded {fmtDate(d.remindedOn)}</span> : null}</td>
      <td><span className={`chip ${st.tone}`}>{st.text}{(d.status === "signed" || d.status === "signed_both") && d.signedOn ? ` ${fmtDate(d.signedOn)}` : ""}</span></td>
      <td>
        {open ? (
          <div className="flex flex-wrap justify-end gap-1.5">
            {d.status === "draft" ? (
              <button className="btn sm" onClick={() => { navigator.clipboard?.writeText(docSignMessage(state, d.title, p, h)); act((s, now) => setDocStatus(s, d.id, "sent", now)); onDone("Message copied and marked sent. Attach the document and send it yourself."); }}>Copy &amp; mark sent</button>
            ) : (
              p?.email ? (
                <button className="btn sm" aria-expanded={reminding} onClick={() => setReminding(!reminding)}>Remind</button>
              ) : (
                <button className="btn sm" onClick={() => { navigator.clipboard?.writeText(reminder); act((s, now) => remindDoc(s, d.id, now)); onDone(`Reminder copied${p ? ` for ${p.name}` : ""}. Send it yourself.`); }}>Remind</button>
              )
            )}
            <select className="input !min-h-[34px] !w-auto !py-0 text-[13px]" aria-label={`Change status of ${d.title}`} value="" onChange={(e) => { if (e.target.value) act((s, now) => setDocStatus(s, d.id, e.target.value as Doc["status"], now)); }}>
              <option value="">Mark as…</option>
              {d.status === "sent" ? <option value="opened">Opened</option> : null}
              <option value={both ? "signed_both" : "signed"}>{both ? "Signed by both" : "Signed"}</option>
            </select>
          </div>
        ) : (
          null
        )}
      </td>
    </tr>
    {reminding && p ? (
      <tr>
        <td colSpan={6}>
          <EmailDraft
            person={p}
            subject={`Reminder: please sign the ${d.title.toLowerCase()}`}
            text={reminder}
            about={{ houseId: d.houseId, dealId: d.dealId, placementId: d.placementId }}
            onCancel={() => setReminding(false)}
            onSent={(m) => { act((s, now) => remindDoc(s, d.id, now)); setReminding(false); onDone(m); }}
          />
        </td>
      </tr>
    ) : null}
    </>
  );
}

function SendForm({ initial, onDone }: { initial: string; onDone: (m?: string) => void }) {
  const { state, act } = useStore();
  const templates = DOC_TEMPLATES.filter((t) => t.signs !== "none" && t.status !== "tool");
  const [key, setKey] = useState(templates.some((t) => t.key === initial) ? initial : templates[0].key);
  const t = templates.find((x) => x.key === key)!;
  const people = state.people.filter((p) => (t.group === "landlords" ? p.roles.some((r) => r === "landlord" || r === "owner_lead") : p.roles.some((r) => r === "member" || r === "applicant")));
  const [personId, setPersonId] = useState("");
  const pid = people.some((p) => p.id === personId) ? personId : people[0]?.id ?? "";
  const [houseId, setHouseId] = useState("");
  const p = state.people.find((x) => x.id === pid);
  const h = state.houses.find((x) => x.id === houseId);
  const msg = docSignMessage(state, t.title, p, h);
  return (
    <section className="card flex flex-col gap-3 border-[var(--acc)]" aria-label="Send for signature">
      <h3>Send for signature</h3>
      <div className="grid gap-3 md:grid-cols-3">
        <label className="field">Document<select className="input" value={key} onChange={(e) => setKey(e.target.value)}>{templates.map((x) => <option key={x.key} value={x.key}>{x.title}</option>)}</select></label>
        <label className="field">To<select className="input" value={pid} onChange={(e) => setPersonId(e.target.value)}>{people.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
        <label className="field">House<select className="input" value={houseId} onChange={(e) => setHouseId(e.target.value)}><option value="">None</option>{state.houses.map((x) => <option key={x.id} value={x.id}>{x.address}</option>)}</select></label>
      </div>
      <p className="rounded-[14px] bg-[#f6f8f7] p-3 text-[14px]">{msg}</p>
      {t.status === "lawyer" ? <p className="faint text-[12.5px]">Have a lawyer in your state review this template before the first time you use it.</p> : null}
      <div className="flex gap-2">
        <button className="btn pri" disabled={!pid} onClick={() => {
          navigator.clipboard?.writeText(msg);
          act((s, now) => addDoc(s, { template: key, personId: pid, houseId: houseId || undefined, status: "sent", sentOn: dayString(new Date()) }, now).state);
          onDone(`Copied. Attach the ${t.title.toLowerCase()} and send it to ${p?.name} yourself.`);
        }}>Copy message &amp; mark sent</button>
        <button className="btn ghost" onClick={() => onDone()}>Cancel</button>
      </div>
    </section>
  );
}

function Templates({ onSend }: { onSend: (key: string) => void }) {
  const { state } = useStore();
  const m = state.settings.money;
  const groups: { key: DocTemplate["group"]; label: string }[] = [{ key: "members", label: "Members" }, { key: "landlords", label: "Landlords & sellers" }];
  return (
    <section className="card flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline gap-2"><h3 className="mr-auto">Templates</h3><span className="muted text-[13px]">Written with &ldquo;member&rdquo; and &ldquo;membership fee&rdquo;, not tenant and rent.</span></div>
      <div className="grid gap-5 lg:grid-cols-2">
        {groups.map((g) => (
          <div key={g.key} className="flex flex-col">
            <h4 className="faint mb-1 text-[12px] font-bold uppercase tracking-[0.08em]">{g.label}</h4>
            {DOC_TEMPLATES.filter((t) => t.group === g.key).map((t) => {
              const chip = TEMPLATE_CHIP[t.status];
              return (
                <div key={t.key} className="flex flex-wrap items-center gap-2 border-b border-[#f0f2f1] py-2.5 text-[14px] last:border-0">
                  <span className="mr-auto min-w-0 flex-1">
                    <b>{t.title}</b>
                    <span className="muted block text-[12.5px]">{t.what}{t.key === "membership" ? ` Right now: ${money(m.lateFee)} late fee after ${m.graceDays} days, ${money(m.returnedFee)} returned payment.` : ""}</span>
                  </span>
                  {t.href ? <Link className="btn sm" href={t.href}>{t.linkLabel}</Link> : <span className={`chip ${chip.tone}`}>{chip.text}</span>}
                  {t.signs !== "none" && t.status !== "tool" ? <button className="btn sm ghost" onClick={() => onSend(t.key)}>Send</button> : null}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <p className="faint text-[12.5px]">These are starting points, not legal advice. Laws on room rentals, deposits and late fees differ by state and city.</p>
    </section>
  );
}

function FilesByHouse({ onAdd }: { onAdd: () => void }) {
  const { state, act } = useStore();
  const [open, setOpen] = useState<string | null>(null);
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
                  {f.kind !== "Signed" ? <button className="btn sm ghost !min-h-[26px] !px-2" aria-label={`Remove ${f.name}`} onClick={() => { if (confirm(`Remove "${f.name}" from the list?`)) act((s) => removeFile(s, f.id)); }}>×</button> : null}
                </li>
              ))}
              {!files.length ? <li className="faint">No files yet.</li> : null}
              {files.some((f) => f.path) ? <li><AttachedFiles files={files.filter((f) => f.path)} /></li> : null}
            </ul>
          ) : null}
        </div>
      ))}
      <p className="faint mt-2 text-[12.5px]">Photos and PDFs you upload are kept with the house. Signed copies stay locked in the list. Photos from repairs, turnovers and listings show here too.</p>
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
  return (
    <section className="card flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <h3 className="mr-auto">Support services</h3>
        <span className={`chip ${on ? "y" : ""}`}>{on ? "On" : "Off"}</span>
      </div>
      <p className="text-[14px]">A non-medical assessment (a client intake form) for licensed care or support programs. It lives here, never in applications.</p>
      <p className="muted text-[13.5px]">It asks about health, help with daily living, religion and ethnicity. Housing decisions can&apos;t use those, and giving daily care usually needs a state license. Turn this on only if you run a licensed care or support program. Its files stay apart from room decisions.</p>
      <button className="btn sm self-start" onClick={() => {
        if (!on && !confirm("Turn on support services? Only do this if you run a licensed care or support program. Answers from this form must never be used to pick who gets a room.")) return;
        act((s) => updateSettings(s, (x) => ({ ...x, supportServices: !on })));
        onDone(on ? "Support services turned off." : "Support services turned on. The intake form arrives with cloud accounts, so only chosen staff can open it.");
      }}>{on ? "Turn off" : "Turn on…"}</button>
    </section>
  );
}
