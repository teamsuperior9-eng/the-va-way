"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { useMember } from "@/lib/member";
import { MESSAGE_MAX } from "@/lib/portal";
import { markMessagesSeen } from "@/components/MemberShell";
import { SpotArt } from "@/components/member/art";
import { MIcon, PageHeader } from "@/components/member/kit";

const QUICK = [
  "Did my rent payment come through?",
  "Something in the house needs fixing.",
  "I'll be a little late with rent this time.",
  "I have a question about the house.",
];

const CHANNEL: Record<string, string> = { text: "Text", email: "Email", app: "Member app" };

const time = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

function dayHeading(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const y = new Date();
  y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === y.toDateString()) return "Yesterday";
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

export default function MemberMessages() {
  const { portal, messages, sendMessage } = useMember();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  // ?say= from another screen ("Message the team" about a move-out, say) starts the message for you.
  useEffect(() => {
    const say = new URLSearchParams(window.location.search).get("say");
    if (say) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setText(say.slice(0, MESSAGE_MAX));
      box.current?.focus();
    }
  }, []);

  const last = messages.at(-1)?.at;
  useEffect(() => {
    if (last) markMessagesSeen(portal.personId, last);
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [last, portal.personId]);

  const send = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true);
    setError(null);
    try {
      await sendMessage(body);
      setText("");
    } catch {
      setError("That didn't send. Check your connection and try again, or call your house manager.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader title="Messages" subtitle={`Your conversation with ${portal.orgName}`} />
      <section className="mp-card mp-rise flex h-[calc(100dvh-300px)] min-h-[440px] flex-col overflow-hidden lg:h-[calc(100dvh-220px)]" aria-label="Conversation">
        <div className="flex flex-none items-center gap-3 border-b border-[var(--line)] px-4 py-3">
          <span className="relative flex h-10 w-10 flex-none items-center justify-center rounded-[14px] bg-[linear-gradient(160deg,#14353b,#1d4a4c)] text-[var(--gold)]">
            <MIcon name="house" size={19} />
            <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-white bg-[#4fd1a1]" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14.5px] font-extrabold">{portal.orgName}</p>
            <p className="truncate text-[12px] text-[var(--muted)]">{portal.manager ? `${portal.manager.name} and the team` : "The team that runs your house"}</p>
          </div>
        </div>

        <div className="mp-scroll flex-1 overflow-y-auto px-3.5 py-4" aria-live="polite">
          {messages.length ? (
            messages.map((m, i) => {
              const me = m.dir === "in";
              const prev = messages[i - 1];
              const newDay = !prev || new Date(prev.at).toDateString() !== new Date(m.at).toDateString();
              const runStart = !prev || newDay || prev.dir !== m.dir;
              return (
                <Fragment key={m.id}>
                  {newDay ? (
                    <div className="flex justify-center py-2">
                      <span className="rounded-full bg-[#eef2f0] px-2.5 py-0.5 text-[11px] font-bold text-[var(--muted)]">{dayHeading(m.at)}</span>
                    </div>
                  ) : null}
                  <div className={`mp-pop flex flex-col ${me ? "items-end" : "items-start"} ${runStart ? "mt-3" : "mt-1"}`} style={{ ["--i" as string]: Math.max(0, i - messages.length + 6) }}>
                    {runStart && !me ? <span className="mb-1 px-1 text-[11px] font-bold text-[var(--muted)]">{portal.orgName}</span> : null}
                    <div className={`mp-bubble ${me ? "me" : "them"}`}>
                      {m.subject && !me ? <b className="mb-0.5 block">{m.subject}</b> : null}
                      {m.body}
                    </div>
                    <span className="mt-0.5 px-1 text-[10.5px] text-[var(--faint)]">{time(m.at)}{!me && CHANNEL[m.channel] ? ` · ${CHANNEL[m.channel]}` : ""}</span>
                  </div>
                </Fragment>
              );
            })
          ) : (
            <div className="flex h-full flex-col items-center justify-center px-6 text-center">
              <SpotArt kind="chat" size={96} />
              <p className="mt-2 text-[16px] font-extrabold">No messages yet</p>
              <p className="mt-1 max-w-[300px] text-[13.5px] text-[var(--muted)]">A question about rent, the house or your room? Send {portal.orgName} a message here. Texts and emails from them show here too.</p>
            </div>
          )}
          <div ref={end} />
        </div>

        <div className="flex-none border-t border-[var(--line)] bg-white">
          <div className="mp-scroll flex gap-1.5 overflow-x-auto px-3 pt-2.5">
            {QUICK.map((q) => (
              <button key={q} type="button" onClick={() => { setText(q); box.current?.focus(); }} className="mp-tap flex-none whitespace-nowrap rounded-full border border-[var(--line)] bg-[#f6faf8] px-3 py-1.5 text-[12px] font-semibold text-[#3e4f54]">
                {q}
              </button>
            ))}
          </div>
          <form onSubmit={send} className="flex items-end gap-2 p-3">
            <label className="min-w-0 flex-1">
              <span className="sr-only">Message</span>
              <textarea
                ref={box} rows={1} value={text} maxLength={MESSAGE_MAX}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }}
                placeholder={`Message ${portal.orgName}…`}
                className="max-h-[120px] min-h-[44px] w-full resize-none rounded-[16px] border border-[#d3dcd8] bg-[#f8faf9] px-4 py-2.5 text-[14.5px] focus:border-[var(--acc)] focus:outline-[3px] focus:outline-[rgba(79,209,161,.45)]"
              />
            </label>
            <button type="submit" disabled={!text.trim() || busy} aria-label="Send message" className="mp-tap flex h-11 w-11 flex-none items-center justify-center rounded-[16px] bg-[linear-gradient(180deg,#13a674,#0b7a55)] text-white shadow-[0_10px_20px_-10px_rgba(11,122,85,.9)] disabled:opacity-40">
              <MIcon name="send" size={18} />
            </button>
          </form>
          {error ? <p role="alert" className="px-4 pb-3 text-[12.5px] font-semibold text-[#b42318]">{error}</p> : null}
        </div>
      </section>
      <p className="text-center text-[12px] text-[var(--faint)]">Something urgent or unsafe? Call your house manager{portal.manager?.phone ? ` at ${portal.manager.phone}` : ""}, or 911 if anyone is in danger.</p>
    </>
  );
}
