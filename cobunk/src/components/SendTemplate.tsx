"use client";

// One template from the message library, filled in for one person, read and sent by hand. Before
// it goes, it shows what automations already did or will do with the same message for them
// (templateConflicts), and after, drafts and automatic copies of it for them are skipped
// (afterHandSend), so nobody gets it twice.

import { useState } from "react";
import { useStore } from "@/lib/store";
import { useMail } from "@/lib/mail";
import { useOutreach } from "@/lib/contact";
import { useAccount } from "@/lib/cloud/auth";
import { markThreadRead } from "@/lib/ops-run";
import { sampleText } from "@/lib/ops-contact";
import { afterHandSend, blocksSend, fillTemplate, missingIn, templateConflicts, type Channel2 } from "@/lib/message-center";
import { snippetFor } from "@/lib/template-library";
import { TextField } from "@/components/ui";
import type { Person } from "@/lib/types";

export function SendTemplate({ person, template, houseId, placementId, words, onDone, onCancel }: {
  person: Person;
  template: string;
  houseId?: string;
  placementId?: string;
  /** Fills in what only the screen knows (a notice's dates), before the record's merge fields. */
  words?: (x: { subject: string; body: string }) => { subject: string; body: string };
  onDone: (message: string) => void;
  onCancel?: () => void;
}) {
  const { state, act, mode } = useStore();
  const mail = useMail();
  const api = useOutreach();
  const acc = useAccount();
  const by = acc?.me?.name || "Your team";
  const x = snippetFor(state, template);
  const channel: Channel2 = x?.channel === "text" ? "text" : "email";
  const [now] = useState(() => new Date().toISOString());
  const [draft, setDraft] = useState(() => {
    const f = fillTemplate(state, person, template, now);
    const start = { subject: f.subject ?? "", body: f.body };
    return words ? words(start) : start;
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!x) return null;

  const conflicts = templateConflicts(state, person.id, template, channel, now);
  const blocked = blocksSend(conflicts);
  const missing = missingIn(`${channel === "email" ? draft.subject : ""}\n${draft.body}`);
  const to = channel === "email" ? person.email : person.phone;
  const cantText = channel === "text" && !person.textOk;

  const send = async () => {
    setBusy(true);
    setError("");
    try {
      if (channel === "email") await mail.email(person, draft.subject, draft.body, { ...(houseId ? { houseId } : {}), ...(placementId ? { placementId } : {}), template });
      else if (mode === "local") act((s, n) => sampleText(s, { personId: person.id, houseId, body: draft.body, template }, n));
      else await api.sendText({ personId: person.id, body: draft.body, template });
      act((s, n) => markThreadRead(afterHandSend(s, person.id, template, channel, by, n), person.id));
      onDone(`${mode === "local" ? "Shown as sent" : "Sending"} to ${person.name}.${mode === "local" ? ` Sample mode doesn't really send ${channel === "email" ? "email" : "texts"}.` : ""}`);
    } catch (e) {
      setError((e as Error).message || "That didn't send. Try again in a minute.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-2 rounded-[12px] border border-[var(--line)] p-3">
      <div className="flex flex-wrap items-center gap-2">
        <b className="mr-auto text-[14px]">{x.title}</b>
        <span className="chip">{channel === "email" ? "Email" : "Text"} to {person.name}</span>
      </div>
      {!to ? <p className="text-[13px] font-semibold text-[#b42318]">{person.name} has no {channel === "email" ? "email address" : "phone number"} saved.</p> : null}
      {cantText ? <p className="text-[13px] font-semibold text-[#b42318]">{person.name} hasn&apos;t agreed to texts.</p> : null}
      {conflicts.length ? (
        <ul className="flex flex-col gap-1 rounded-[10px] bg-[#fff7e6] px-3 py-2 text-[13px]">
          {conflicts.map((c, i) => <li key={i}>{c.text}</li>)}
        </ul>
      ) : null}
      {channel === "email" ? <TextField label="Subject" value={draft.subject} onChange={(v) => setDraft((d) => ({ ...d, subject: v }))} /> : null}
      <label className="field">Message
        <textarea className="textarea" rows={channel === "email" ? 12 : 4} value={draft.body} onChange={(e) => setDraft((d) => ({ ...d, body: e.target.value }))} />
      </label>
      {missing.length ? <p className="text-[13px] text-[#8a5a00]">Fill in {missing.join(", ")} before you send it.</p> : null}
      {error ? <p role="alert" className="text-[13px] font-semibold text-[#b42318]">{error}</p> : null}
      <div className="flex flex-wrap gap-2">
        <button className="btn pri sm" disabled={busy || blocked || !to || cantText || missing.length > 0 || !draft.body.trim()} onClick={send}>{busy ? "Sending…" : "Send"}</button>
        {onCancel ? <button className="btn sm ghost" onClick={onCancel}>Cancel</button> : null}
      </div>
    </div>
  );
}
