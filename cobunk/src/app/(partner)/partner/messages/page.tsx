"use client";

import { useEffect, useRef, useState } from "react";
import { usePartner } from "@/lib/partner-app";
import { PARTNER_MESSAGE_MAX, shortDay } from "@/lib/partner-clients";
import { EmptyState, MIcon, PageHeader } from "@/components/member/kit";
import { markPartnerSeen } from "@/components/partner/Shell";

const QUICK = ["Is a bed open for my client?", "Can we set up a tour?", "My client's documents are ready", "Please call me"];

export default function MessagesPage() {
  const p = usePartner();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const last = p.messages.at(-1)?.at ?? "";
  const personId = p.page.personId;

  useEffect(() => {
    if (last) markPartnerSeen(personId, last);
    end.current?.scrollIntoView({ block: "end" });
  }, [last, personId]);

  const send = async (body: string) => {
    const t = body.trim();
    if (!t || busy) return;
    setBusy(true);
    setError(null);
    try {
      await p.sendMessage(t);
      setText("");
    } catch (e) {
      setError((e as Error).message || "That wasn't sent. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader title="Messages" subtitle={`With the team at ${p.page.orgName}`} />
      {p.messages.length ? (
        <div className="flex flex-col gap-1.5 pb-44 lg:pb-40" aria-live="polite">
          {p.messages.map((m, i) => {
            const day = m.at.slice(0, 10);
            const showDay = i === 0 || p.messages[i - 1].at.slice(0, 10) !== day;
            const me = m.dir === "in";
            return (
              <div key={m.id} className="flex flex-col">
                {showDay ? <div className="my-2 self-center rounded-full bg-white px-3 py-1 text-[11.5px] font-bold text-[var(--faint)] shadow-sm">{day === p.today ? "Today" : shortDay(day)}</div> : null}
                <div className={`mp-pop flex flex-col ${me ? "items-end" : "items-start"}`} style={{ ["--i" as string]: Math.min(i, 8) }}>
                  <div className={`mp-bubble ${me ? "me" : "them"}`}>
                    {m.subject ? <b className="block">{m.subject}</b> : null}
                    {m.body}
                  </div>
                  <span className="mt-0.5 px-1 text-[10.5px] text-[var(--faint)]">
                    {me ? "You" : p.page.orgName} · {new Date(m.at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}{!me && m.channel !== "app" ? ` · by ${m.channel}` : ""}
                  </span>
                </div>
              </div>
            );
          })}
          <div ref={end} style={{ scrollMarginBottom: 210 }} />
        </div>
      ) : (
        <div className="pb-44">
          <EmptyState icon="chat" title="Say hello to the team" text="Ask about a bed, set up a tour, or tell them your client's documents are ready. Your messages go to their Message center." />
        </div>
      )}

      <div className="fixed inset-x-0 bottom-[calc(max(env(safe-area-inset-bottom),10px)+74px)] z-20 px-3 lg:bottom-6 lg:left-[264px]">
        <div className="mx-auto flex max-w-[560px] flex-col gap-2 lg:max-w-[760px]">
          <div className="mp-scroll flex gap-1.5 overflow-x-auto">
            {QUICK.map((q) => <button key={q} type="button" disabled={busy} onClick={() => send(q)} className="mp-tap flex-none rounded-full border border-[var(--line)] bg-white/95 px-3 py-1.5 text-[12.5px] font-bold shadow-sm backdrop-blur">{q}</button>)}
          </div>
          {error ? <p role="alert" className="rounded-[12px] bg-white px-3 py-1.5 text-[13px] font-semibold text-[#b42318] shadow-sm">{error}</p> : null}
          <form className="flex items-end gap-2 rounded-[22px] border border-white/70 bg-white/90 p-1.5 shadow-[0_10px_30px_rgba(20,37,46,.16)] backdrop-blur-xl" onSubmit={(e) => { e.preventDefault(); send(text); }}>
            <label className="min-w-0 flex-1">
              <span className="sr-only">Message</span>
              <textarea rows={1} value={text} maxLength={PARTNER_MESSAGE_MAX} onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(text); } }}
                placeholder="Message the team" className="max-h-28 min-h-10 w-full resize-none bg-transparent px-2 py-2 text-[15px] outline-none" />
            </label>
            <button type="submit" disabled={!text.trim() || busy} aria-label="Send" className="mp-tap flex h-10 w-10 flex-none items-center justify-center rounded-full bg-[var(--acc)] text-white disabled:opacity-40">
              <MIcon name="send" size={18} />
            </button>
          </form>
          <p className="px-1 text-center text-[11px] text-[var(--faint)]">Please don&apos;t include diagnoses or medical details.</p>
        </div>
      </div>
    </>
  );
}
