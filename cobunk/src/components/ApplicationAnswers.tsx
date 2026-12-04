"use client";

// On a placement's Application step: the Member Application as they filled it in through the
// link, every answer in the application's own order. Before it's in, the link to send them (or
// their caseworker), from the message library.

import { useState } from "react";
import { useStore } from "@/lib/store";
import { answerRows, isSigned } from "@/lib/member-application";
import { usePublicApplication } from "@/lib/application-store";
import { useAccount } from "@/lib/cloud/auth";
import { SendTemplate } from "@/components/SendTemplate";
import { useToast } from "@/components/ui";
import type { Placement } from "@/lib/types";
import { APP_WORDS } from "../../functions/src/member-application";

export function ApplicationAnswers({ p }: { p: Placement }) {
  const { state } = useStore();
  const acc = useAccount();
  const toast = useToast();
  const [link] = usePublicApplication(acc?.orgId ?? state.org.id);
  const [sending, setSending] = useState<string | null>(null);
  const person = state.people.find((x) => x.id === p.personId);
  const cw = state.people.find((x) => x.id === p.caseworkerId);
  const a = p.application;

  if (!a) {
    if (!person) return null;
    const off = link !== undefined && !link?.enabled;
    const choices = [
      ...(person.email ? [{ key: "member-application", label: "Email the link", to: person }] : []),
      ...(person.phone && person.textOk ? [{ key: "member-application-text", label: "Text the link", to: person }] : []),
      ...(cw?.email ? [{ key: "member-application-caseworker", label: `Email it to ${cw.name}`, to: cw }] : []),
    ];
    const pick = choices.find((c) => c.key === sending);
    return (
      <div className="flex flex-col gap-2 rounded-[12px] bg-[var(--bg-soft,#f6f4ee)] p-3">
        <b className="text-[14px]">{APP_WORDS.title}</b>
        <p className="text-[13px]">{off ? "Turn the application link on from the waitlist, then send it. Their answers land here." : "Send them the link. They, or their caseworker, fill it in on a phone, and every answer lands here."}</p>
        {!off && choices.length ? (
          <div className="flex flex-wrap gap-2">
            {choices.map((c) => <button key={c.key} className={`btn sm ${sending === c.key ? "pri" : ""}`} onClick={() => setSending((v) => (v === c.key ? null : c.key))}>{c.label}</button>)}
          </div>
        ) : null}
        {!off && !choices.length ? <p className="faint text-[12.5px]">Add an email, or a phone number they agreed to texts on, to send the link.</p> : null}
        {pick ? (
          <SendTemplate key={pick.key} person={pick.to} template={pick.key} houseId={p.houseId} placementId={p.id}
            onDone={(m) => { setSending(null); toast.show(m); }} onCancel={() => setSending(null)} />
        ) : null}
      </div>
    );
  }

  const rows = answerRows(a);
  const sections = [...new Set(rows.map((r) => r.section))];
  return (
    <details className="rounded-[12px] border border-[var(--line)] p-3" open>
      <summary className="cursor-pointer text-[14px] font-bold">
        {APP_WORDS.title} · {new Date(a.at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
        {a.caseworker ? ` · filled in by ${a.caseworker.name}${a.caseworker.organization ? ` (${a.caseworker.organization})` : ""}` : ""}
        {isSigned(a) ? "" : " · not signed yet"}
      </summary>
      {a.propertyName || a.propertyAddress ? (
        <p className="mt-2 text-[13px]"><b>{APP_WORDS.propertyName}</b> {a.propertyName} · <b>{APP_WORDS.propertyAddress}</b> {a.propertyAddress}</p>
      ) : null}
      {sections.map((sec) => (
        <div key={sec} className="mt-3">
          <h4 className="text-[13px] font-extrabold uppercase tracking-wide text-[var(--ink-soft,#55625a)]">{sec}</h4>
          <dl className="mt-1 grid gap-x-4 gap-y-1 text-[13.5px] md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            {rows.filter((r) => r.section === sec).map((r) => (
              <div key={r.key} className="contents">
                <dt className="muted">{r.label}</dt>
                <dd className="whitespace-pre-wrap font-semibold">{r.value || "—"}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </details>
  );
}
