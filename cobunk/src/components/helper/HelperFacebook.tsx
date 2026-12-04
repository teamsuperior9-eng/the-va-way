"use client";

// Post on Facebook › The helper's Facebook work, for a company with a paired computer (Settings ›
// CoBunk helper). Everything here goes to the helper as a job, done at its slow pace:
//   From Facebook     posts sent with "Share to groups": pick the groups, approve, and the helper posts them
//   Find groups       search Facebook, or read the groups you're in; add what fits
//   Your groups       check a group, ask to join (answering its questions), cancel, leave, the weekly thread
//   Comments          what people said under your posts; write a reply and approve it
//   Notifications     what Facebook told the account
// Posts, thread comments, answers and replies are pressed by the helper once someone here approves them.

import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { dayString } from "@/lib/ops";
import { addGroup, postFlags, postingOf, writePost, type FbGroup } from "@/lib/fb-posting";
import { groupLink, type HelperJobDoc, type JobKind } from "@/lib/helper-core";
import { latest, useHelperOffice, waiting, type ShareDoc } from "@/lib/helper-office";
import { Dot } from "./HelperSettings";

type Office = ReturnType<typeof useHelperOffice>;
type Found = { url: string; name: string; privacy?: string | null; memberCount?: number | null; postsPerDay?: number | null };
type Comment = { id: string | null; author: string; text: string; reply?: boolean };

const members = (n?: number | null) => (n ? `${n >= 1000 ? `${Math.round(n / 100) / 10}K` : n} members` : "");

export function HelperFacebook({ onToast }: { onToast: (m: string) => void }) {
  const h = useHelperOffice();
  if (!h.cloud) return null;
  if (!h.paired) {
    return (
      <section className="card flex flex-wrap items-center gap-3 text-[13.5px]" aria-label="CoBunk helper">
        <Dot {...h.dot} />
        <span className="min-w-0 flex-1">Pair a computer, and the helper posts what you approve here by itself, checks and joins groups, and reads the comments on your posts.</span>
        <Link className="btn sm" href="/settings/helper">Set up the helper</Link>
      </section>
    );
  }
  return <Work h={h} onToast={onToast} />;
}

function Work({ h, onToast }: { h: Office; onToast: (m: string) => void }) {
  const { state, act } = useStore();
  const groups = postingOf(state).groups;
  const [busy, setBusy] = useState<string | null>(null);
  const team = h.role === "owner" || h.role === "va" || h.role === "manager";

  const go = async (key: string, kind: JobKind, payload: Record<string, unknown>, ok: string, more: { shareId?: string; runNow?: boolean } = {}) => {
    setBusy(key);
    try {
      await h.queue(kind, payload, more);
      onToast(ok);
      return true;
    } catch (e) {
      onToast((e as Error).message);
      return false;
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="card flex flex-col gap-4" aria-labelledby="hp-fb">
      <div className="flex flex-wrap items-center gap-3">
        <h3 id="hp-fb" className="mr-auto">The helper&apos;s Facebook work</h3>
        <Link href="/settings/helper"><Dot {...h.dot} /></Link>
      </div>
      <p className="muted text-[13px]">Each of these goes to the helper on your paired computer, which does it in its own window, slowly. What you approve here, the helper posts: it presses Post, Comment, Reply or Submit on Facebook for you.</p>
      {!team ? <p className="faint text-[12.5px]">Your role can see this work. An owner, VA or house manager can ask for it and approve it.</p> : null}

      {h.shares.length ? <Shares shares={h.shares} groups={groups} busy={busy} team={team} go={go} h={h} /> : null}
      <FindGroups h={h} busy={busy} team={team} go={go} onAdd={(f) => { act((s, now) => addGroup(s, { name: f.name, url: f.url }, now).state); onToast(`${f.name} added to your groups.`); }} known={(url) => groups.some((g) => groupLink(g.url) === url)} />
      {groups.length ? <GroupWork h={h} groups={groups} busy={busy} team={team} go={go} /> : null}
      <Comments h={h} busy={busy} team={team} go={go} />
      <Notifications h={h} busy={busy} team={team} onToast={onToast} />
    </section>
  );
}

type Go = (key: string, kind: JobKind, payload: Record<string, unknown>, ok: string, more?: { shareId?: string; runNow?: boolean }) => Promise<boolean>;

function Shares({ shares, groups, busy, team, go, h }: { shares: ShareDoc[]; groups: FbGroup[]; busy: string | null; team: boolean; go: Go; h: Office }) {
  const { state } = useStore();
  const [text, setText] = useState<Record<string, string>>({});
  const [pick, setPick] = useState<Record<string, string[]>>({});
  const on = groups.filter((g) => g.on);
  return (
    <div className="flex flex-col gap-2">
      <h4 className="text-[14px] font-bold">From Facebook: share to groups</h4>
      <div className="hp-list">
        {shares.map((sh) => {
          const t = text[sh.id] ?? sh.text;
          const chosen = pick[sh.id] ?? [];
          const flags = postFlags(state, { text: t }, "group");
          return (
            <div key={sh.id} className="hp-item">
              <p className="faint text-[12px]">Sent from {sh.from}{sh.author ? `, a post by ${sh.author}` : ""}{sh.postUrl ? <> · <a className="underline" href={sh.postUrl} target="_blank" rel="noopener noreferrer">the post</a></> : null}</p>
              <textarea className="textarea" style={{ minHeight: 90 }} value={t} maxLength={2000} onChange={(e) => setText((x) => ({ ...x, [sh.id]: e.target.value }))} aria-label="Post" />
              {flags.length ? <p className="text-[12.5px] text-[#9b2c1f]">{flags.map((f) => `“${f.text}”: ${f.why}`).join(" ")}</p> : null}
              {on.length ? (
                <div className="hp-groups" role="group" aria-label="Groups to post in">
                  {on.map((g) => (
                    <label key={g.id} className="flex items-center gap-1.5 font-semibold">
                      <input type="checkbox" checked={chosen.includes(g.id)} onChange={(e) => setPick((x) => ({ ...x, [sh.id]: e.target.checked ? [...chosen, g.id] : chosen.filter((id) => id !== g.id) }))} />{g.name}
                    </label>
                  ))}
                </div>
              ) : <p className="faint text-[12.5px]">Add groups below first.</p>}
              <div className="flex flex-wrap gap-2">
                <button className="btn sm pri" disabled={!team || !chosen.length || !t.trim() || flags.length > 0 || busy === sh.id} onClick={async () => {
                  for (const id of chosen) {
                    const g = groups.find((x) => x.id === id)!;
                    if (!(await go(sh.id, "post", { url: g.url, groupId: g.id, text: t }, `Approved. The helper posts it in ${chosen.length} ${chosen.length === 1 ? "group" : "groups"}.`, { shareId: sh.id }))) break;
                  }
                }}>Approve and post{chosen.length ? ` in ${chosen.length}` : ""}</button>
                <button className="btn sm ghost" disabled={!team} onClick={() => h.office("dismissShare", { shareId: sh.id }).catch(() => undefined)}>Not this one</button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function FindGroups({ h, busy, team, go, onAdd, known }: { h: Office; busy: string | null; team: boolean; go: Go; onAdd: (f: Found) => void; known: (url: string) => boolean }) {
  const { state } = useStore();
  const [q, setQ] = useState(`${state.org.city || ""} rooms for rent`.trim());
  const search = latest(h.jobs, "search");
  const mine = latest(h.jobs, "import");
  const found = ((search?.result?.results as Found[] | undefined) ?? []).filter((f) => groupLink(f.url));
  const joined = ((mine?.result?.groups as Found[] | undefined) ?? []).filter((f) => groupLink(f.url));
  const pendingSearch = waiting(h.jobs, "search");
  const pendingImport = waiting(h.jobs, "import");
  const row = (f: Found, i: number) => {
    const url = groupLink(f.url)!;
    const have = known(url);
    const joinWaiting = waiting(h.jobs, "join", (j) => j.payload.url === url);
    return (
      <li key={`${url}${i}`} className="flex flex-wrap items-center gap-2 py-1.5 text-[13px]">
        <a className="min-w-0 flex-1 font-semibold underline-offset-2 hover:underline" href={url} target="_blank" rel="noopener noreferrer">{f.name}</a>
        <span className="faint">{[f.privacy, members(f.memberCount), f.postsPerDay ? `${f.postsPerDay} posts a day` : ""].filter(Boolean).join(" · ")}</span>
        {have ? <span className="chip g">In your groups</span> : <button className="btn sm" onClick={() => onAdd({ ...f, url })}>Add</button>}
        {joinWaiting ? <span className="chip b">Asking to join</span> : <button className="btn sm ghost" disabled={!team || busy === `join-${url}`} onClick={() => go(`join-${url}`, "join", { url }, `The helper asks to join ${f.name}.`)}>Ask to join</button>}
      </li>
    );
  };
  return (
    <div className="flex flex-col gap-2 border-t border-[#eef2f0] pt-3">
      <h4 className="text-[14px] font-bold">Find groups</h4>
      <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (q.trim()) void go("search", "search", { query: q.trim() }, "The helper searches Facebook for groups at its next turn."); }}>
        <input className="input min-w-[220px] flex-1" value={q} maxLength={100} onChange={(e) => setQ(e.target.value)} aria-label="Search Facebook groups for" />
        <button className="btn sm" type="submit" disabled={!team || !q.trim() || busy === "search" || !!pendingSearch}>{pendingSearch ? "Searching…" : "Search"}</button>
        <button className="btn sm ghost" type="button" disabled={!team || busy === "import" || !!pendingImport} onClick={() => go("import", "import", {}, "The helper reads the groups you're in.", { runNow: true })}>{pendingImport ? "Reading…" : "Read the groups I'm in"}</button>
      </form>
      {found.length ? <><p className="faint text-[12px]">Results for “{String(search?.payload.query ?? "")}”:</p><ul className="flex flex-col divide-y divide-[#eef2f0]">{found.slice(0, 15).map(row)}</ul></> : search ? <p className="faint text-[12.5px]">No groups found for “{String(search.payload.query ?? "")}”.</p> : null}
      {joined.length ? <><p className="faint text-[12px]">Groups you&apos;re in:</p><ul className="flex flex-col divide-y divide-[#eef2f0]">{joined.slice(0, 40).map(row)}</ul></> : null}
    </div>
  );
}

function GroupWork({ h, groups, busy, team, go }: { h: Office; groups: FbGroup[]; busy: string | null; team: boolean; go: Go }) {
  const { state } = useStore();
  const [thread, setThread] = useState<string | null>(null);
  const [threadText, setThreadText] = useState("");
  const [answers, setAnswers] = useState<Record<string, string[]>>({});
  const today = dayString(new Date());
  const jobFor = (kind: JobKind, g: FbGroup) => (j: HelperJobDoc) => j.payload.groupId === g.id || j.payload.url === groupLink(g.url);
  return (
    <div className="flex flex-col gap-2 border-t border-[#eef2f0] pt-3">
      <h4 className="text-[14px] font-bold">Your groups</h4>
      <ul className="flex flex-col divide-y divide-[#eef2f0]">
        {groups.map((g) => {
          const url = groupLink(g.url);
          if (!url) return null;
          const checked = latest(h.jobs, "check", jobFor("check", g));
          const joinDone = latest(h.jobs, "join", jobFor("join", g));
          const questions = joinDone?.outcome === "needs_answers" ? ((joinDone.result?.questions as string[] | undefined) ?? []) : [];
          const asked = (k: JobKind) => !!waiting(h.jobs, k, jobFor(k, g));
          const r = checked?.result ?? {};
          const membership = String(r.membership ?? "");
          const a = answers[g.id] ?? questions.map(() => "");
          return (
            <li key={g.id} className="flex flex-col gap-1.5 py-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <b className="min-w-0 flex-1 text-[13.5px]">{g.name}</b>
                <button className="btn sm ghost" disabled={!team || asked("check") || busy === `check-${g.id}`} onClick={() => go(`check-${g.id}`, "check", { url, groupId: g.id }, `The helper checks ${g.name}.`)}>{asked("check") ? "Checking…" : "Check"}</button>
                {membership === "member" ? null : <button className="btn sm ghost" disabled={!team || asked("join") || busy === `join-${g.id}`} onClick={() => go(`join-${g.id}`, "join", { url, groupId: g.id }, `The helper asks to join ${g.name}.`)}>{asked("join") ? "Asking…" : "Ask to join"}</button>}
                {membership === "requested" ? <button className="btn sm ghost" disabled={!team || asked("cancel")} onClick={() => go(`cancel-${g.id}`, "cancel", { url, groupId: g.id }, "The helper cancels the request.")}>Cancel request</button> : null}
                <button className="btn sm ghost" disabled={!team} onClick={() => { setThread(thread === g.id ? null : g.id); setThreadText(writePost(state, { kind: "rooms_open" }, "group", today, 1).text); }}>Weekly thread</button>
                <button className="btn sm ghost" disabled={!team || asked("leave")} onClick={() => { if (window.confirm(`Have the helper leave ${g.name}? CoBunk stops posting there.`)) void go(`leave-${g.id}`, "leave", { url, groupId: g.id }, `The helper leaves ${g.name}.`); }}>Leave</button>
              </div>
              {checked ? (
                <p className="faint text-[12px]">
                  Checked: {[r.privacy, members(r.memberCount as number | null), membership === "member" ? "you're a member" : membership === "requested" ? "request waiting" : membership === "not_member" ? "not a member yet" : "", r.postsToday ? `${r.postsToday} posts in the last hours` : ""].filter(Boolean).join(" · ")}
                  {r.rulesText && !g.rules ? " · its rules are saved on the group" : ""}
                </p>
              ) : null}
              {joinDone && joinDone.outcome !== "needs_answers" ? <p className="faint text-[12px]">Join: {joinDone.detail}</p> : null}
              {questions.length ? (
                <div className="hp-item">
                  <p className="text-[13px] font-semibold">{g.name} asks these before it lets you in. Answer them, and the helper sends the answers.</p>
                  {questions.map((q, i) => (
                    <label key={i} className="field text-[13px]">{q}
                      <textarea className="textarea" style={{ minHeight: 50 }} maxLength={500} value={a[i] ?? ""} onChange={(e) => setAnswers((x) => ({ ...x, [g.id]: a.map((v, j) => (j === i ? e.target.value : v)) }))} />
                    </label>
                  ))}
                  <button className="btn sm pri self-start" disabled={!team || !a.some((x) => x.trim()) || asked("answers")} onClick={() => go(`ans-${g.id}`, "answers", { url, groupId: g.id, answers: a }, "Approved. The helper sends the answers.")}>{asked("answers") ? "Sending…" : "Approve and send the answers"}</button>
                </div>
              ) : null}
              {thread === g.id ? (
                <div className="hp-item">
                  <p className="text-[12.5px]">Many groups keep one weekly post where members comment their rooms. The helper finds this week&apos;s and comments on it. If there&apos;s one there from you already, it leaves it.</p>
                  <textarea className="textarea" style={{ minHeight: 110 }} maxLength={1000} value={threadText} onChange={(e) => setThreadText(e.target.value)} aria-label="Comment" />
                  <button className="btn sm pri self-start" disabled={!team || !threadText.trim() || postFlags(state, { text: threadText }, "group", g).length > 0 || asked("thread")} onClick={async () => { if (await go(`thread-${g.id}`, "thread", { url, groupId: g.id, text: threadText }, "Approved. The helper comments on this week's thread.")) setThread(null); }}>Approve and comment</button>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Comments({ h, busy, team, go }: { h: Office; busy: string | null; team: boolean; go: Go }) {
  const [open, setOpen] = useState<string | null>(null);
  const [text, setText] = useState("");
  // The newest read of each post's comments.
  const reads = new Map<string, HelperJobDoc>();
  for (const j of h.jobs) if (j.kind === "watch" && j.status === "done" && !reads.has(String(j.payload.postUrl))) reads.set(String(j.payload.postUrl), j);
  const posts = [...reads.values()].filter((j) => ((j.result?.comments as Comment[] | undefined) ?? []).length);
  const replied = (postUrl: string, c: Comment) => h.jobs.some((j) => j.kind === "reply" && j.payload.postUrl === postUrl && (j.payload.commentId === c.id || j.payload.commentAuthor === c.author) && j.status !== "failed" && j.status !== "canceled");
  if (!posts.length) return null;
  return (
    <div className="flex flex-col gap-2 border-t border-[#eef2f0] pt-3">
      <h4 className="text-[14px] font-bold">Comments on your posts</h4>
      {posts.map((j) => {
        const postUrl = String(j.payload.postUrl);
        const comments = ((j.result?.comments as Comment[] | undefined) ?? []).filter((c) => !c.reply);
        return (
          <div key={j.id} className="hp-item">
            <a className="text-[12.5px] underline" href={postUrl} target="_blank" rel="noopener noreferrer">Your post</a>
            <ul className="flex flex-col gap-1.5">
              {comments.slice(0, 15).map((c, i) => {
                const key = `${postUrl}#${c.id ?? i}`;
                return (
                  <li key={key} className="flex flex-col gap-1 text-[13px]">
                    <div className="flex flex-wrap items-start gap-2">
                      <span className="min-w-0 flex-1"><b>{c.author}</b> {c.text}</span>
                      {replied(postUrl, c) ? <span className="chip g">Reply approved</span> : <button className="btn sm ghost" disabled={!team} onClick={() => { setOpen(open === key ? null : key); setText(`Thanks, ${c.author.split(" ")[0]}! I'll send you a message with the details.`); }}>Reply</button>}
                    </div>
                    {open === key ? (
                      <div className="flex flex-col gap-1.5">
                        <textarea className="textarea" style={{ minHeight: 60 }} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} aria-label={`Reply to ${c.author}`} />
                        <button className="btn sm pri self-start" disabled={!text.trim() || busy === key} onClick={async () => { if (await go(key, "reply", { postUrl, commentId: c.id ?? undefined, commentAuthor: c.author, commentText: c.text, text }, `Approved. The helper replies to ${c.author}.`)) setOpen(null); }}>Approve and reply</button>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

function Notifications({ h, busy, team, onToast }: { h: Office; busy: string | null; team: boolean; onToast: (m: string) => void }) {
  const read = latest(h.jobs, "notifs");
  const items = ((read?.result?.items as { href: string; text: string; unread?: boolean }[] | undefined) ?? []);
  const sorted = [...items.filter((x) => x.unread), ...items.filter((x) => !x.unread)].slice(0, 12);
  return (
    <div className="flex flex-col gap-2 border-t border-[#eef2f0] pt-3">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="mr-auto text-[14px] font-bold">Notifications</h4>
        <button className="btn sm ghost" disabled={!team || busy === "notifs" || !!waiting(h.jobs, "notifs")} onClick={() => h.office("runNow", { kind: "notifs" }).then(() => onToast("The helper reads them at its next check-in.")).catch((e: Error) => onToast(e.message))}>Read them now</button>
      </div>
      {sorted.length ? (
        <ul className="flex flex-col gap-1 text-[13px]">
          {sorted.map((n) => <li key={n.href}>{n.unread ? <span className="chip b mr-1.5">New</span> : null}<a className="underline-offset-2 hover:underline" href={n.href} target="_blank" rel="noopener noreferrer">{n.text}</a></li>)}
        </ul>
      ) : <p className="faint text-[12.5px]">{read ? "Nothing new." : "The helper reads them every 3 hours."}</p>}
      {read?.doneAt ? <p className="faint text-[12px]">Read {new Date(read.doneAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}.</p> : null}
    </div>
  );
}
