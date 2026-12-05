"use client";

// Every email and text template, in one library. Each one has its own switch for automations:
// they send it by themselves, they always leave a draft, or they never send it (your team sends
// it by hand from a conversation). So a template you send by hand never also goes out automatically.
//
// The Launch Pack is a source, not a section: its messages sit with members, people asking about a
// room, caseworkers and partners, owners or listings. A company can edit a built-in, remove it,
// restore it, or write its own template; those changes live in its settings and nowhere else.

import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/lib/store";
import type { TemplateMode } from "@/lib/workflow-types";
import type { Snippet, SnippetGroup } from "@/lib/starter-library";
import { TEMPLATE_MODE_LABEL, automationSettings, templateMode } from "@/lib/workflows";
import { updateAutomationSettings } from "@/lib/ops-automations";
import { templateChoices, templateSends, templateUses } from "@/lib/message-center";
import {
  addTemplate, hiddenTemplates, hideTemplate, isCustomTemplate, isEditedTemplate, resetTemplate, restoreTemplate, saveTemplateEdit,
} from "@/lib/template-library";
import { GROUP_LABEL } from "@/components/automations/content-groups";
import { useToast } from "@/components/ui";

const MODES: TemplateMode[] = ["auto", "draft", "manual"];
const GROUPS = Object.keys(GROUP_LABEL) as SnippetGroup[];
const blank = (): Snippet => ({
  key: `custom-${typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Date.now().toString(36)}`,
  group: "members",
  channel: "email",
  title: "",
  when: "",
  subject: "",
  body: "",
});

export function TemplatesView() {
  const { state, act } = useStore();
  const toast = useToast();
  const [ch, setCh] = useState<"all" | "email" | "text">("all");
  const [q, setQ] = useState("");
  const [g, setG] = useState<Snippet["group"] | "all">("all");
  const [draft, setDraft] = useState<Snippet | null>(null);
  const n = q.trim().toLowerCase();
  const all = templateChoices(state);
  const list = all.filter((x) => (ch === "all" || x.channel === ch) && (g === "all" || x.group === g) && (!n || `${x.title} ${x.when} ${x.body}`.toLowerCase().includes(n)));
  const groups = [...new Set(all.map((x) => x.group))];
  const counts = MODES.map((m) => all.filter((x) => templateMode(state, x.key) === m).length);
  const hidden = hiddenTemplates(state);

  const saveNew = (snippet: Snippet) => {
    act((s) => addTemplate(s, snippet));
    setDraft(null);
    toast.show("Template added. It's ready to use in any conversation.");
  };

  return (
    <div className="flex flex-col gap-4">
      {/* A template's three paths: automations send it, they leave a draft, or only your team sends it. */}
      <section className="tv-flow" aria-label="How a template can go out">
        <div className="tv-src"><span className="tv-doc" aria-hidden><i /><i /><i /></span><b>{all.length} templates</b><span className="faint text-[12px]">Every email and text, CoBunk&apos;s and the Launch Pack&apos;s, in their real groups</span></div>
        <svg className="tv-fork" viewBox="0 0 120 150" preserveAspectRatio="none" aria-hidden>
          <path d="M0 75 C60 75 60 18 120 18" /><path d="M0 75 L120 75" /><path d="M0 75 C60 75 60 132 120 132" />
        </svg>
        <ol className="tv-ends">
          {MODES.map((m, i) => (
            <li key={m} className={`tv-end ${m}`}>
              <span className="tv-n">{counts[i]}</span>
              <span><b>{TEMPLATE_MODE_LABEL[m].label}</b><span className="faint block text-[12px]">{TEMPLATE_MODE_LABEL[m].hint}</span></span>
            </li>
          ))}
        </ol>
      </section>
      <p className="faint max-w-[80ch] text-[12.5px]">However a template is set, an automation never sends one your team sent that person by hand in the last 14 days, and each contact has their own switch in their conversation. Use a template from any conversation: open someone, then Templates.</p>

      <div className="flex flex-wrap items-center gap-2">
        <span className="mc-seg" role="radiogroup" aria-label="Kind">
          {(["all", "email", "text"] as const).map((k) => <button key={k} role="radio" aria-checked={ch === k} className={ch === k ? "on" : ""} onClick={() => setCh(k)}>{k === "all" ? "All" : k === "email" ? "Emails" : "Texts"}</button>)}
        </span>
        <span className="flex flex-wrap gap-1">
          <button className={`mc-chip ${g === "all" ? "on" : ""}`} onClick={() => setG("all")}>Every group</button>
          {groups.map((x) => <button key={x} className={`mc-chip ${g === x ? "on" : ""}`} onClick={() => setG(x)}>{GROUP_LABEL[x]}</button>)}
        </span>
        <input className="input !min-h-[36px] ml-auto !w-[220px]" placeholder="Search templates" aria-label="Search templates" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn pri sm" onClick={() => setDraft(blank())}>+ New template</button>
      </div>

      {draft ? (
        <TemplateEditor
          snippet={draft}
          isNew
          onSave={saveNew}
          onCancel={() => setDraft(null)}
        />
      ) : null}

      <ul className="tv-list">
        {list.map((x) => (
          <TemplateRow key={x.key} x={x} onToast={toast.show} />
        ))}
        {!list.length ? <li className="faint p-6 text-center text-[13px]">No template matches.</li> : null}
      </ul>

      {hidden.length ? (
        <section className="tv-hidden" aria-label="Removed templates">
          <div>
            <h3>Removed from your library</h3>
            <p className="faint text-[12.5px]">Built-in templates you removed. Put one back whenever you want; your edits are still there.</p>
          </div>
          <ul>
            {hidden.map((x) => (
              <li key={x.key}>
                <span className="min-w-0"><b>{x.title}</b><span className="faint">{GROUP_LABEL[x.group]} · {x.when}</span></span>
                <button className="btn sm" onClick={() => { act((s) => restoreTemplate(s, x.key)); toast.show("Template restored."); }}>Restore</button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {toast.node}
    </div>
  );
}

function TemplateRow({ x, onToast }: { x: Snippet; onToast: (m: string) => void }) {
  const { state, act } = useStore();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [now] = useState(() => new Date().toISOString());
  const mode = templateMode(state, x.key);
  const uses = templateUses(state, x.key);
  const sends = templateSends(state, x.key, now);
  const custom = isCustomTemplate(state, x.key);
  const edited = isEditedTemplate(state, x.key);
  const set = (m: TemplateMode) => act((s) => {
    const cur = { ...(automationSettings(s).templates ?? {}) };
    if (m === "auto") delete cur[x.key];
    else cur[x.key] = m;
    return updateAutomationSettings(s, { templates: cur });
  });
  const remove = () => {
    if (custom && !window.confirm(`Delete “${x.title}”? A template you wrote can't be restored.`)) return;
    act((s) => hideTemplate(s, x.key));
    onToast(custom ? "Template deleted." : "Template removed. You can restore it below.");
  };

  if (editing) {
    return (
      <li className={`tv-row ${mode} tv-row-edit`}>
        <TemplateEditor
          snippet={x}
          onSave={(next) => {
            act((s) => saveTemplateEdit(s, x.key, {
              title: next.title,
              when: next.when,
              body: next.body,
              ...(next.channel === "email" ? { subject: next.subject ?? "" } : {}),
            }));
            setEditing(false);
            onToast("Template saved for your company.");
          }}
          onCancel={() => setEditing(false)}
        />
      </li>
    );
  }

  return (
    <li className={`tv-row ${mode}`}>
      <span className={`tv-ch ${x.channel}`} aria-hidden>{x.channel === "text" ? "SMS" : "@"}</span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <button className="text-left font-bold" aria-expanded={open} onClick={() => setOpen(!open)}>{x.title}</button>
          <span className="faint text-[12px]">{GROUP_LABEL[x.group]} · {x.when}</span>
          {custom ? <span className="mc-pill v">Yours</span> : null}
          {edited ? <span className="mc-pill a">Edited</span> : null}
        </div>
        <div className="tv-meta">
          {uses.length ? uses.map((u) => <Link key={u.workflow.id} href="/automations?s=workflows" className={`mc-pill ${u.live ? "g" : ""}`}>{u.workflow.name}{u.live ? "" : " (off)"}</Link>) : <span className="faint">Not in a workflow</span>}
          {sends.auto || sends.byHand ? <span className="faint">Last 30 days: {sends.auto} by itself · {sends.byHand} by hand</span> : null}
        </div>
        {open ? <div className="tv-body">{x.subject ? <b className="mb-1 block">{x.subject}</b> : null}{x.body}</div> : null}
      </div>
      <div className="tv-actions">
        <button className="btn sm" onClick={() => setEditing(true)}>Edit</button>
        {edited ? <button className="btn sm ghost" onClick={() => { act((s) => resetTemplate(s, x.key)); onToast("The original words are back."); }}>Reset</button> : null}
        <button className="btn sm ghost" onClick={remove}>Remove</button>
      </div>
      <div className="tv-seg" role="radiogroup" aria-label={`Automations and ${x.title}`}>
        {MODES.map((m) => <button key={m} role="radio" aria-checked={mode === m} className={mode === m ? `on ${m}` : ""} title={TEMPLATE_MODE_LABEL[m].hint} onClick={() => set(m)}>{TEMPLATE_MODE_LABEL[m].label}</button>)}
      </div>
    </li>
  );
}

/** The editor for one template, or for a new one the company is writing. */
function TemplateEditor({ snippet, isNew, onSave, onCancel }: { snippet: Snippet; isNew?: boolean; onSave: (s: Snippet) => void; onCancel: () => void }) {
  const [title, setTitle] = useState(snippet.title);
  const [when, setWhen] = useState(snippet.when);
  const [group, setGroup] = useState<SnippetGroup>(snippet.group);
  const [channel, setChannel] = useState<"email" | "text">(snippet.channel === "text" ? "text" : "email");
  const [subject, setSubject] = useState(snippet.subject ?? "");
  const [body, setBody] = useState(snippet.body);
  const ready = title.trim() && body.trim();
  return (
    <div className="tv-edit">
      <div className="tv-edit-head">
        <b>{isNew ? "New template" : "Edit template"}</b>
        <span className="faint text-[12px]">{isNew ? "Only your company sees this." : "Your company's copy; the original stays in the library."}</span>
      </div>
      <div className="tv-edit-grid">
        <label className="field">Title<input className="input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={140} /></label>
        <label className="field">When to use it<input className="input" value={when} onChange={(e) => setWhen(e.target.value)} maxLength={200} /></label>
        {isNew ? (
          <>
            <label className="field">Group<select className="select" value={group} onChange={(e) => setGroup(e.target.value as SnippetGroup)}>{GROUPS.map((x) => <option key={x} value={x}>{GROUP_LABEL[x]}</option>)}</select></label>
            <label className="field">Kind<select className="select" value={channel} onChange={(e) => setChannel(e.target.value as "email" | "text")}><option value="email">Email</option><option value="text">Text</option></select></label>
          </>
        ) : (
          <p className="faint self-end text-[12.5px]">{GROUP_LABEL[snippet.group]} · {snippet.channel === "text" ? "Text" : "Email"}</p>
        )}
        {channel === "email" ? <label className="field tv-edit-wide">Subject<input className="input" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={200} /></label> : null}
        <label className="field tv-edit-wide">Message<textarea className="textarea min-h-[170px]" value={body} onChange={(e) => setBody(e.target.value)} maxLength={channel === "text" ? 480 : 5000} /></label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn pri sm" disabled={!ready} onClick={() => onSave({ ...snippet, title: title.trim(), when: when.trim(), group, channel, ...(channel === "email" ? { subject: subject.trim() } : { subject: undefined }), body: body.trim() })}>Save template</button>
        <button className="btn sm ghost" onClick={onCancel}>Cancel</button>
        <span className="faint text-[12px]">{body.length} characters</span>
      </div>
    </div>
  );
}
