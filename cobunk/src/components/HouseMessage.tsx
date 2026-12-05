"use client";

// One message to every member of a house: each member gets their own email or text,
// filled in from their own record, so nobody sees anyone else's address or number.

import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { useMail } from "@/lib/mail";
import { useOutreach, useTwilio } from "@/lib/contact";
import { useAccount } from "@/lib/cloud/auth";
import { markThreadRead } from "@/lib/ops-run";
import { sampleText } from "@/lib/ops-contact";
import { afterHandSend, type Channel2 } from "@/lib/message-center";
import { snippetFor } from "@/lib/template-library";
import { houseMessageFor, houseRecipients, houseTemplates } from "@/lib/house-message";
import { GROUP_LABEL as TPL_GROUP } from "@/components/automations/content-groups";
import { MailNote } from "@/components/Email";
import { TextField } from "@/components/ui";
import type { House } from "@/lib/types";

const first = (name: string) => name.split(" ")[0];

export function HouseMessage({ h, onDone, start }: { h: House; onDone: (m?: string) => void; /** A template to start from (its email version). */ start?: string }) {
  const { state, act, mode: storeMode } = useStore();
  const mail = useMail();
  const api = useOutreach();
  const tw = useTwilio();
  const acc = useAccount();
  const by = acc?.me?.name || "Your team";
  const twilioOn = storeMode === "local" || !!tw.status?.connected;
  const [channel, setChannel] = useState<Channel2>("email");
  const [tpl, setTpl] = useState<string | undefined>(start);
  const [subject, setSubject] = useState(() => (start ? snippetFor(state, start)?.subject ?? "" : ""));
  const [body, setBody] = useState(() => (start ? snippetFor(state, start)?.body ?? "" : ""));
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const nowIso = new Date().toISOString();

  const all = houseRecipients(state, h.id, channel, nowIso, tpl);
  const on = (r: (typeof all)[number]) => !r.why && (picked[r.p.id] ?? !r.already);
  const to = all.filter(on);
  const copies = to.map((r) => ({ p: r.p, ...houseMessageFor(state, r.p, { subject, body }, channel, nowIso) }));
  const missing = [...new Set(copies.flatMap((c) => c.missing))];
  const preview = copies[0];
  const choices = houseTemplates(state, channel);
  const groups = [...new Set<(typeof choices)[number]["group"]>(["members", ...choices.map((x) => x.group)])].filter((g) => choices.some((x) => x.group === g));

  const pick = (key: string) => {
    const x = snippetFor(state, key);
    setTpl(key || undefined);
    setPicked({});
    if (!x) return;
    setBody(x.body);
    if (channel === "email") setSubject(x.subject ?? x.title);
  };
  const switchTo = (c: Channel2) => { setChannel(c); setTpl(undefined); setPicked({}); };

  const send = async () => {
    setBusy(true); setErrors([]);
    const failed: string[] = [];
    const done: Record<string, boolean> = {};
    let sent = 0;
    for (const c of copies) {
      try {
        if (channel === "email") await mail.email(c.p, c.subject ?? "", c.body, { houseId: h.id, ...(tpl ? { template: tpl } : {}) });
        else if (storeMode === "local") act((s, now) => sampleText(s, { personId: c.p.id, houseId: h.id, body: c.body, ...(tpl ? { template: tpl } : {}) }, now));
        else await api.sendText({ personId: c.p.id, body: c.body, ...(tpl ? { template: tpl } : {}) });
        act((s, now) => markThreadRead(afterHandSend(s, c.p.id, tpl, channel, by, now), c.p.id));
        sent += 1;
        done[c.p.id] = false;
      } catch (e) {
        failed.push(`${c.p.name}: ${(e as Error).message}`);
      }
    }
    setBusy(false);
    const what = channel === "email" ? "email" : "text";
    const sample = storeMode === "local" ? ` Sample mode doesn't really send ${what === "email" ? "email" : "texts"}.` : "";
    // Anyone who already got it is unticked, so sending again only retries the ones that failed.
    if (failed.length) { setPicked((cur) => ({ ...cur, ...done })); setErrors(failed); return; }
    onDone(`${storeMode === "local" ? "Shown as sent" : "Sending"} to ${sent} ${sent === 1 ? "member" : "members"} at ${h.address}.${sample}`);
  };

  return (
    <section className="card flex flex-col gap-3 border-[var(--acc)]" aria-label={`Message everyone at ${h.address}`}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="mr-auto">Message everyone at {h.address}</h3>
        <span className="mc-seg" role="radiogroup" aria-label="Send as">
          <button role="radio" aria-checked={channel === "email"} className={channel === "email" ? "on" : ""} onClick={() => switchTo("email")}>Email</button>
          <button role="radio" aria-checked={channel === "text"} className={channel === "text" ? "on" : ""} disabled={!twilioOn} title={twilioOn ? undefined : "Connect a texting number first"} onClick={() => switchTo("text")}>Text</button>
        </span>
      </div>
      <p className="faint text-[12.5px]">Each member gets their own {channel === "email" ? "email" : "text"}, with their own name and details filled in. Nobody sees anyone else&apos;s {channel === "email" ? "address" : "number"}.</p>

      {!all.length ? (
        <p className="faint text-sm">Nobody lives here yet. Members show up once they&apos;re in a bed.</p>
      ) : (
        <>
          <label className="field">Template (optional)
            <select className="select" value={tpl ?? ""} onChange={(e) => pick(e.target.value)}>
              <option value="">Write my own</option>
              {groups.map((g) => (
                <optgroup key={g} label={TPL_GROUP[g]}>
                  {choices.filter((x) => x.group === g).map((x) => <option key={x.key} value={x.key}>{x.title}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
          {channel === "email" ? <TextField label="Subject" value={subject} onChange={setSubject} /> : null}
          <label className="field">Message
            <textarea rows={8} className="input !min-h-[160px] py-2" value={body} onChange={(e) => setBody(e.target.value)} placeholder="Hi {first_name}, …" />
          </label>
          <p className="faint text-[12.5px]">Use {"{first_name}"} and it becomes each member&apos;s own first name. <Link className="underline" href="/inbox/templates">All templates</Link></p>

          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1 text-[13px] font-bold">Who gets it</legend>
            {all.map((r) => (
              <label key={r.p.id} className={`check text-[13.5px] ${r.why ? "opacity-60" : ""}`}>
                <input type="checkbox" disabled={!!r.why} checked={on(r)} onChange={(e) => setPicked({ ...picked, [r.p.id]: e.target.checked })} />
                <span>{r.p.name}<span className="faint block text-[12px]">{r.why ?? r.already ?? (channel === "email" ? r.p.email : r.p.phone)}</span></span>
              </label>
            ))}
          </fieldset>

          {preview && body.trim() ? (
            <div className="rounded-[14px] border border-[var(--line)] bg-white p-3 text-[13.5px]">
              <div className="faint mb-1 text-[12px] font-semibold uppercase tracking-wide">What {first(preview.p.name)} gets</div>
              {preview.subject ? <b className="block">{preview.subject}</b> : null}
              <p className="whitespace-pre-wrap">{preview.body}</p>
            </div>
          ) : null}
          {missing.length ? <p className="text-[12.5px] font-semibold text-[#9a5b00]">Fill in {missing.join(", ")} before you send.</p> : null}
          {channel === "email" ? <MailNote /> : <p className="faint text-[12.5px]">Texts go 8 AM to 9 PM their time, and never to someone who texted STOP.</p>}
          {errors.length ? (
            <div role="alert" className="text-[13px] font-semibold text-[#b42318]">
              <p>These didn&apos;t send. The rest did.</p>
              <ul className="list-disc pl-5">{errors.map((x) => <li key={x}>{x}</li>)}</ul>
            </div>
          ) : null}
        </>
      )}

      <div className="flex flex-wrap gap-2">
        <button className="btn pri" disabled={busy || !to.length || !body.trim() || (channel === "email" && (!subject.trim() || !mail.can("message"))) || missing.length > 0} onClick={send}>
          {busy ? "Sending…" : `Send to ${to.length} ${to.length === 1 ? "member" : "members"}`}
        </button>
        <button className="btn ghost" onClick={() => onDone()}>{errors.length ? "Done" : "Cancel"}</button>
      </div>
    </section>
  );
}
