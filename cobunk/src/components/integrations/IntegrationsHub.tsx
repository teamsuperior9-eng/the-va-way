"use client";

// Settings → Integrations: one board for every connection, laid out like Cycle Leads' Integrations
// Hub in CoBunk's own look. A status strip up top, a diagnostic console that asks each service
// where it stands, a workspace that opens in place for the connections you set up here (email,
// texts and calls, Stripe, the website form), and a card per connection, grouped by what it's for.
//
// A connection only says Active once the saved status says so; the diagnostics ask the service
// itself where one can be asked (Resend, Stripe). Nothing here texts, emails or charges anyone.

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useStore } from "@/lib/store";
import { useAccount } from "@/lib/cloud/auth";
import { useResend } from "@/lib/resend-store";
import { useTwilio } from "@/lib/contact";
import { useStripeAccount } from "@/lib/stripe";
import { loadPublicForm } from "@/lib/web-form-store";
import { checklist, setupRecords, setupStage } from "../../../functions/src/mail-model";
import { TEXT_DAY_LIMIT, prettyPhone } from "../../../functions/src/sms";
import { AI_DAY_LIMIT } from "../../../functions/src/ai";
import { LOOKUP_DAY_LIMIT } from "../../../functions/src/contact-lookup-model";
import { ResendSettings } from "@/components/ResendSettings";
import { TwilioConnect } from "@/components/contact/TwilioConnect";
import { StripeConnect } from "@/components/StripeConnect";
import { WebFormSettings } from "@/components/WebFormSettings";
import { FbPageConnect } from "@/components/fb/FbPageConnect";
import { useFbPage } from "@/lib/fb-page";
import { postingOf } from "@/lib/fb-posting";
import { useContactLookup } from "@/lib/contact-lookup";
import { LOOKUP_LOGO, LookupConnect } from "@/components/integrations/LookupConnect";

type Workspace = "email" | "twilio" | "stripe" | "webform" | "facebook" | "lookup";
type Tone = "on" | "check" | "warn" | "off" | "soon" | "built";
type Group = "talk" | "leads" | "partners" | "money" | "calendar";

type Conn = {
  key: string;
  name: string;
  short: string;
  tag: string;
  group: Group;
  tone: Tone;
  label: string;
  does: string;
  facts: [string, string][];
  logo: { text: string; bg: string; fg: string };
  workspace?: Workspace;
  href?: string;
  cta?: string;
};

const GROUPS: { key: Group; title: string }[] = [
  { key: "talk", title: "Email, texts, payments and AI" },
  { key: "leads", title: "Lead sources" },
  { key: "partners", title: "Who to talk to at partners" },
  { key: "money", title: "Money and records" },
  { key: "calendar", title: "Calendar" },
];

const WORKSPACE_TITLE: Record<Workspace, string> = {
  email: "Email (Resend and your domain)",
  twilio: "Texts and calls (Twilio)",
  stripe: "Rent online (Stripe)",
  webform: "Website contact form",
  facebook: "your Facebook Page",
  lookup: "contact lookup (Hunter, Apollo, Clay)",
};

const BADGE: Record<Tone, string> = {
  on: "border-[#bfe6d4] bg-[var(--mint)] text-[var(--acc-ink)]",
  check: "border-[#dfe5e2] bg-[#f3f6f4] text-[#5d6d71]",
  warn: "border-[#f1dc8c] bg-[var(--gold-l)] text-[var(--gold-ink)]",
  off: "border-[#dfe5e2] bg-[#f3f6f4] text-[#5d6d71]",
  soon: "border-[#dfe5e2] bg-white text-[#8a979a]",
  built: "border-[#c9dcf3] bg-[var(--blue-l)] text-[var(--blue-ink)]",
};
const DOT: Record<Tone, string> = {
  on: "bg-[var(--acc)] animate-pulse",
  check: "bg-[#9aa7aa] animate-pulse",
  warn: "bg-[#e0a800]",
  off: "bg-[#b8c2c4]",
  soon: "bg-[#d5dcdd]",
  built: "bg-[#3b7dd8]",
};

type Result = { key: string; name: string; service: string; ms: number; ok: boolean; text: string };
type LogLine = { id: string; at: string; service: string; ok: boolean; text: string };

const clock = (d = new Date()) => d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit" });

function Badge({ tone, label }: { tone: Tone; label: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-black uppercase tracking-wider ${BADGE[tone]}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${DOT[tone]}`} />
      {label}
    </span>
  );
}

function Logo({ logo, big }: { logo: Conn["logo"]; big?: boolean }) {
  return (
    <span className={`flex flex-none items-center justify-center rounded-[14px] border border-[var(--line)] font-black shadow-sm ${big ? "h-12 w-12 text-[15px]" : "h-9 w-9 text-[12px]"}`} style={{ background: logo.bg, color: logo.fg }} aria-hidden>
      {logo.text}
    </span>
  );
}

function Icon({ d, className = "" }: { d: string; className?: string }) {
  return <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden><path d={d} /></svg>;
}
const REFRESH = "M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5";
const PULSE = "M3 12h4l3-8 4 16 3-8h4";
const PUZZLE = "M10 4a2 2 0 1 1 4 0v2h4v4h-2a2 2 0 1 0 0 4h2v4h-4v-2a2 2 0 1 0-4 0v2H6v-4h2a2 2 0 1 0 0-4H6V6h4z";

export function IntegrationsHub() {
  const { state, mode } = useStore();
  const acc = useAccount();
  const orgId = acc?.orgId ?? state.org.id;
  const local = mode === "local";
  const resend = useResend();
  const twilio = useTwilio();
  const stripe = useStripeAccount();
  const fbPage = useFbPage();
  const lookup = useContactLookup();
  const [form, setForm] = useState<{ enabled: boolean } | null | undefined>(undefined);
  const [open, setOpen] = useState<Workspace | null>(null);
  const [consoleOpen, setConsoleOpen] = useState(false);
  const [running, setRunning] = useState(false);
  const [results, setResults] = useState<Result[]>([]);
  const [log, setLog] = useState<LogLine[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const top = useRef<HTMLDivElement>(null);

  const addLog = useCallback((service: string, ok: boolean, text: string) => {
    setLog((l) => [{ id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, at: clock(), service, ok, text }, ...l].slice(0, 60));
  }, []);

  const loadForm = useCallback(() => loadPublicForm(orgId).then((f) => { setForm(f ? { enabled: f.enabled } : null); return f; }), [orgId]);
  useEffect(() => {
    let live = true;
    loadPublicForm(orgId).then((f) => { if (live) setForm(f ? { enabled: f.enabled } : null); }, () => { if (live) setForm(null); });
    return () => { live = false; };
  }, [orgId]);

  // Back from somewhere: ?section=email opens that workspace; Stripe's own ?stripe=… opens Stripe's.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const section = q.get("section") as Workspace | null;
    const pick: Workspace | null = q.get("stripe") ? "stripe" : q.get("facebook") ? "facebook" : section && section in WORKSPACE_TITLE ? section : null;
    if (!pick) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOpen(pick);
    if (q.get("stripe")) setNotice(q.get("stripe") === "done" ? "Back from Stripe. Its status is below." : "That Stripe link ran out. Press Finish in Stripe to pick up where you left off.");
  }, []);

  const steps = useMemo(() => checklist(resend.status ?? null, resend.boxes), [resend.status, resend.boxes]);
  const stepsDone = steps.filter((s) => s.done).length;
  const receiving = steps.find((s) => s.id === "receiving")?.done ?? false;
  const sending = steps.find((s) => s.id === "sending")?.done ?? false;
  const sender = resend.boxes.find((b) => b.kind === "identity" && b.isDefault) ?? resend.boxes.find((b) => b.kind === "identity");
  const route = resend.boxes.find((b) => b.kind === "receiving");
  const finderOn = state.settings.finder.filter((f) => f.on).length;
  const fbGroups = postingOf(state).groups.filter((g) => g.on).length;

  const conns: Conn[] = useMemo(() => {
    const st = resend.status;
    const email: Pick<Conn, "tone" | "label"> = st === undefined ? { tone: "check", label: "Checking" }
      : !st?.connected ? { tone: "off", label: "Not set up" }
      : sending ? { tone: "on", label: "Active" }
      : { tone: "warn", label: "Action req." };
    const tw = twilio.status;
    const text: Pick<Conn, "tone" | "label"> = tw === undefined ? { tone: "check", label: "Checking" } : tw?.connected ? { tone: "on", label: tw.test ? "Test mode" : "Active" } : { tone: "off", label: "Not set up" };
    const a = stripe.account;
    const pay: Pick<Conn, "tone" | "label"> = a === undefined ? { tone: "check", label: "Checking" } : !a ? { tone: "off", label: "Not set up" } : !a.ready ? { tone: "warn", label: "Incomplete" } : { tone: "on", label: a.test ? "Test mode" : "Active" };
    const web: Pick<Conn, "tone" | "label"> = form === undefined ? { tone: "check", label: "Checking" } : form?.enabled ? { tone: "on", label: "Active" } : form ? { tone: "warn", label: "Off" } : { tone: "off", label: "Not set up" };
    // The one-step setup's domain when there is one; otherwise the first verified domain.
    const domain = (st?.setup && st.domains.find((d) => d.name === st.setup!.domain)) ?? st?.domains.find((d) => d.status === "verified") ?? st?.domains[0];
    const stage = setupStage(st);
    const left = st ? setupRecords(st).filter((r) => r.status !== "verified").length : 0;
    const setupFact = st?.setup ? (stage === "ready" ? "Ready" : `${left} DNS record${left === 1 ? "" : "s"} to add`) : st?.connected ? "Choose your domain" : `${stepsDone} of ${steps.length} steps`;
    return [
      {
        key: "email", name: "Email", short: "Email", tag: "Resend", group: "talk", ...(st?.setup && stage !== "ready" ? { tone: "warn" as const, label: "Action req." } : email), workspace: "email",
        does: "Send and receive from your own domain: inbox replies, compose, invites and reminders. Zillow alerts that reach your receiving address become leads.",
        facts: [["Domain", domain ? `${domain.name} · ${domain.status === "verified" ? "verified" : domain.status.replace(/_/g, " ")}` : "Not added"], ["Sends as", sender?.address ?? "Not set"], ["Setup", setupFact]],
        logo: { text: "Re", bg: "#ffffff", fg: "#111" },
      },
      {
        key: "twilio", name: "Texts and calls", short: "Twilio", tag: "Twilio", group: "talk", ...text, workspace: "twilio",
        does: "Text and call from your company's own number. A person texts house owners, one at a time; automations text applicants and members who agreed to texts. 8 AM to 9 PM their time. STOP is always honored.",
        facts: [["Number", tw?.phone ? prettyPhone(tw.phone) : "Not picked"], ["Account", tw?.accountEnd ? `…${tw.accountEnd}` : tw?.connected ? (tw.test ? "Test mode" : "Connected") : "Not connected"], ["Texts today", `${twilio.counts.texts ?? 0} of ${TEXT_DAY_LIMIT}`]],
        logo: { text: "Tw", bg: "#f22f46", fg: "#fff" },
      },
      {
        key: "stripe", name: "Rent online", short: "Stripe", tag: "Stripe", group: "talk", ...pay, workspace: "stripe",
        does: "Members pay rent by card or bank, straight into your company's own Stripe account. CoBunk never holds the money and takes no fee.",
        facts: [["Account", a ? (a.test ? "Test mode" : a.accountId.replace(/^(acct_.{4}).*$/, "$1…")) : "Not connected"], ["Payments", a?.chargesEnabled ? "On" : "Off"], ["Payouts", a?.payoutsEnabled ? "To your bank" : "Off"]],
        logo: { text: "S", bg: "#635bff", fg: "#fff" },
      },
      {
        key: "ai", name: "AI writing", short: "AI", tag: "Gemini", group: "talk", tone: "built", label: "Built in",
        does: "Drafts texts, emails, call scripts and follow-ups, and tidies call notes. It only writes: a person reads every draft and presses Send.",
        facts: [["Runs on", "CoBunk's Google Cloud"], ["Drafts a day", `Up to ${AI_DAY_LIMIT}`], ["Fair housing check", "On every draft"]],
        logo: { text: "AI", bg: "#e9f0ff", fg: "#3557c8" }, href: "/leads", cta: "Draft in Leads",
      },
      {
        key: "finder", name: "Facebook finder", short: "Facebook", tag: "Browser extension", group: "leads", tone: finderOn ? "on" : "off", label: finderOn ? "Active" : "No searches",
        does: "Searches Marketplace rentals and local groups in its own window, a few times an hour. It drafts; you send every message and press every Join yourself.",
        facts: [["Searches on", `${finderOn} of ${state.settings.finder.length}`], ["Messages", "You send each one"], ["Groups", "You press Join"]],
        logo: { text: "f", bg: "#1877f2", fg: "#fff" }, href: "/leads/search", cta: "Set up searches",
      },
      {
        key: "facebook", name: "Facebook Page", short: "FB Page", tag: "Meta", group: "leads", workspace: "facebook",
        ...(fbPage.status === undefined ? { tone: "check" as const, label: "Checking" } : fbPage.status.connected ? { tone: "on" as const, label: fbPage.status.test ? "Sample Page" : "Active" } : fbPage.status.choose?.length ? { tone: "warn" as const, label: "Pick a Page" } : { tone: "off" as const, label: "Not set up" }),
        does: "Post open rooms, a new house or your waitlist on your company's business Page. CoBunk writes it from your real rooms and checks the wording; it posts only when someone presses Post.",
        facts: [["Page", fbPage.status?.pageName ?? "Not connected"], ["Posts", "When you press Post"], ["Wording check", "Fair housing, every post"]],
        logo: { text: "f", bg: "#1877f2", fg: "#fff" },
      },
      {
        key: "fbpost", name: "Facebook groups & Marketplace", short: "FB groups", tag: "Browser extension", group: "leads", tone: fbGroups ? "on" : "off", label: fbGroups ? "Active" : "No groups",
        does: "The CoBunk helper opens each group or Marketplace's rental form in its own window and fills in the post. You read it and press Post or Publish. Slow pace, daily caps, quiet hours, and it stops on any Facebook warning.",
        facts: [["Groups", `${fbGroups} on the list`], ["Posts", "You press Post"], ["Listings", "You press Publish"]],
        logo: { text: "f", bg: "#0b4fa8", fg: "#fff" }, href: "/members/listings", cta: "Post on Facebook",
      },
      {
        key: "zillow", name: "Zillow by email", short: "Zillow", tag: "Email alerts", group: "leads", tone: receiving ? "on" : st?.connected ? "warn" : "off", label: receiving ? "Active" : st?.connected ? "Needs receiving" : "Needs email",
        does: "Save a Zillow rental search with email alerts sent to your receiving address. Each new listing in an alert lands in Leads, ready to look at.",
        facts: [["Send alerts to", route?.address ?? "Turn on receiving first"], ["Lands in", "Leads"], ["Sends anything", "No"]],
        logo: { text: "Z", bg: "#006aff", fg: "#fff" }, workspace: "email",
      },
      {
        key: "webform", name: "Website form", short: "Web form", tag: "Your website", group: "leads", ...web, workspace: "webform",
        does: "A contact form for your own website. Each message comes in as an inquiry for the team to answer, with spam turned away.",
        facts: [["Form", form?.enabled ? "Taking messages" : form ? "Saved, turned off" : "Not set up"], ["Lands in", "Inbox and Leads"], ["Spam check", "On"]],
        logo: { text: "</>", bg: "#14252e", fg: "#ffd45e" },
      },
      {
        key: "paste", name: "Craigslist, HotPads and more", short: "Paste link", tag: "Paste a link", group: "leads", tone: "built", label: "Built in",
        does: "Paste a listing from Craigslist, HotPads, Zillow or anywhere else. CoBunk reads it and adds the house as a lead.",
        facts: [["Sites", "Any listing page"], ["Lands in", "Leads"]],
        logo: { text: "+", bg: "#fff0a6", fg: "#6c4a00" }, href: "/leads/find", cta: "Add a listing",
      },
      {
        key: "padsplit", name: "PadSplit", short: "PadSplit", tag: "CSV import", group: "money", tone: "built", label: "Built in",
        does: "Bring in PadSplit payouts and rooms from the CSV PadSplit gives you. There's no live link to PadSplit.",
        facts: [["How", "Upload a CSV"], ["Lands in", "Money"]],
        logo: { text: "PS", bg: "#ff5a5f", fg: "#fff" }, href: "/money/import", cta: "Import a CSV",
      },
      ...(["hunter", "apollo", "clay"] as const).map((p): Conn => {
        const c = lookup.status?.[p];
        const name = p === "hunter" ? "Hunter" : p === "apollo" ? "Apollo" : "Clay";
        return {
          key: p, name, short: name, tag: p === "clay" ? "Clay table" : "Your API key", group: "partners", workspace: "lookup",
          ...(lookup.status === undefined ? { tone: "check" as const, label: "Checking" } : c?.connected ? { tone: "on" as const, label: c.test ? "Test mode" : "Active" } : { tone: "off" as const, label: "Not set up" }),
          does: p === "hunter" ? "The people at a partner's website, with their work emails. From Find partners, one press at a time, on your Hunter credits."
            : p === "apollo" ? "Who works at a partner, by job title, then the email of the ones you pick. On your Apollo credits."
            : "Send a partner to your Clay table as a row, and let Clay's enrichment find the people.",
          facts: [[p === "clay" ? "Table" : "Key", c?.connected ? c.keyEnd ?? "Connected" : "Not connected"], ["Runs from", "Find partners"], ["Lookups today", `${lookup.usedToday} of ${LOOKUP_DAY_LIMIT}`]],
          logo: LOOKUP_LOGO[p],
        };
      }),
      { key: "quickbooks", name: "QuickBooks", short: "QuickBooks", tag: "Accounting", group: "money", tone: "soon", label: "Coming soon", does: "Send rent, bills and profit by house to your books.", facts: [], logo: { text: "qb", bg: "#2ca01c", fg: "#fff" } },
      { key: "background", name: "Background checks", short: "Screening", tag: "Applicants", group: "money", tone: "soon", label: "Coming soon", does: "The applicant's consent and the report, kept on the placement. Every applicant is screened the same way.", facts: [], logo: { text: "✓", bg: "#eef2f0", fg: "#14252e" } },
      { key: "lob", name: "Lob", short: "Lob", tag: "Mail", group: "money", tone: "soon", label: "Coming soon", does: "Postcards and letters to house owners.", facts: [], logo: { text: "L", bg: "#0b2229", fg: "#fff" } },
      { key: "gcal", name: "Google Calendar", short: "Calendar", tag: "Two-way sync", group: "calendar", tone: "soon", label: "Coming soon", does: "Tours, move-ins and inspections on your Google Calendar, both ways.", facts: [], logo: { text: "31", bg: "#fff", fg: "#1a73e8" } },
    ];
  }, [resend.status, twilio.status, twilio.counts.texts, stripe.account, form, sending, receiving, sender, route, steps, stepsDone, finderOn, state.settings.finder.length, fbPage.status, fbGroups, lookup.status, lookup.usedToday]);

  const openWorkspace = (w: Workspace) => {
    setOpen((cur) => (cur === w ? null : w));
    requestAnimationFrame(() => top.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  const runDiagnostics = async () => {
    setRunning(true);
    setResults([]);
    setConsoleOpen(true);
    addLog("Diagnostics", true, "Checking every connection…");
    const timed = async (key: string, name: string, service: string, fn: () => Promise<{ ok: boolean; text: string }>) => {
      const t0 = performance.now();
      let r: { ok: boolean; text: string };
      try { r = await fn(); } catch (e) { r = { ok: false, text: (e as Error).message || "That didn't work." }; }
      const res: Result = { key, name, service, ms: Math.round(performance.now() - t0), ...r };
      setResults((l) => [...l, res]);
      addLog(service, res.ok, `${name}: ${res.text}`);
      return res;
    };
    const all = await Promise.all([
      timed("email", "Email", "Resend", async () => {
        if (!resend.status?.connected) return { ok: false, text: "Not set up yet." };
        if (!local) await resend.setup({ action: "refresh" });
        return sending ? { ok: true, text: local ? "Sample connection, sending on." : "Resend answered. Sending is on." } : { ok: false, text: "Resend answered, but no verified domain can send yet." };
      }),
      timed("twilio", "Texts and calls", "Twilio", async () => {
        const s = twilio.status;
        if (!s?.connected) return { ok: false, text: "Not set up yet." };
        return { ok: true, text: `Saved connection${s.phone ? ` on ${prettyPhone(s.phone)}` : ""}. Twilio checks the keys again on every text.` };
      }),
      timed("stripe", "Rent online", "Stripe", async () => {
        if (!stripe.account) return { ok: false, text: "Not set up yet." };
        if (!local) await stripe.refresh();
        return stripe.account.ready ? { ok: true, text: stripe.account.test ? "Test mode: payments are recorded, no money moves." : "Stripe answered. Payments are on." } : { ok: false, text: "Stripe needs more details." };
      }),
      timed("webform", "Website form", "CoBunk", async () => {
        const f = await loadForm();
        return f?.enabled ? { ok: true, text: "The form is taking messages." } : { ok: false, text: f ? "Saved, but turned off." : "Not set up yet." };
      }),
    ]);
    const good = all.filter((r) => r.ok).length;
    addLog("Diagnostics", good === all.length, `Done: ${good} of ${all.length} connections working.`);
    setRunning(false);
  };

  const strip = conns.filter((c) => c.tone !== "soon").concat(conns.filter((c) => c.tone === "soon").slice(0, 1));

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
        <div>
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-[var(--mint)] text-[var(--acc-ink)]"><Icon d={PUZZLE} className="h-[22px] w-[22px]" /></span>
            <h1 className="text-[30px] font-black tracking-tight">Integrations Hub</h1>
          </div>
          <p className="muted mt-1.5 max-w-[70ch] text-[14px]">Email, texts and calls, rent online and every place your leads come from, on one board. Each connects to your company&apos;s own account.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn sm" onClick={() => setConsoleOpen((v) => !v)}><Icon d={PULSE} className="text-[var(--acc)]" />{consoleOpen ? "Hide diagnostic console" : "Show diagnostic console"}</button>
          <button className="btn sm pri" disabled={running} onClick={runDiagnostics}><Icon d={REFRESH} className={running ? "animate-spin" : ""} />{running ? "Testing…" : "Diagnostics test"}</button>
        </div>
      </div>

      {/* Live connection status */}
      <section className="rounded-[28px] border border-[var(--line)] bg-white p-5 shadow-[0_14px_40px_-24px_rgba(20,37,46,0.35)]">
        <h2 className="mb-4 flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.16em] text-[#8a979a]">
          <span className="h-2 w-2 animate-pulse rounded-full bg-[var(--acc)]" />Live connection status
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {strip.map((c) => {
            const body = (
              <>
                <span className="mb-2 whitespace-nowrap rounded-full border border-[var(--line)] bg-white px-2.5 py-0.5 text-center text-[10px] font-black uppercase tracking-wider text-[var(--ink)]">{c.short}</span>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-[#5d6d71]"><span className={`h-2 w-2 rounded-full ${DOT[c.tone]}`} />{c.label}</span>
              </>
            );
            const cls = "flex flex-col items-center justify-center rounded-[16px] border border-[var(--line)] bg-[#f7f9f8] p-3.5 text-center";
            if (c.tone === "soon") return <div key={c.key} className={cls}>{body}</div>;
            return (
              <button key={c.key} type="button" title={`Set up ${c.name}`} className={`${cls} cursor-pointer transition hover:-translate-y-0.5 hover:border-[#bfcfca] hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--acc)]`}
                onClick={() => (c.workspace ? openWorkspace(c.workspace) : document.getElementById(`card-${c.key}`)?.scrollIntoView({ behavior: "smooth", block: "center" }))}>
                {body}
              </button>
            );
          })}
        </div>
      </section>

      {/* Diagnostic console */}
      {consoleOpen ? (
        <section className="grid gap-5 rounded-[28px] border border-[var(--line)] bg-white p-5 shadow-[0_14px_40px_-24px_rgba(20,37,46,0.35)] lg:grid-cols-12">
          <div className="flex flex-col gap-3 lg:col-span-7">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[15px] font-black">Diagnostics results</h3>
              <button className="btn sm" disabled={running} onClick={runDiagnostics}><Icon d={REFRESH} className={running ? "animate-spin" : ""} />Retest connections</button>
            </div>
            {results.length === 0 ? <p className="muted text-[13.5px]">{running ? "Checking…" : "Press Diagnostics test to ask each service where it stands."}</p> : (
              <ul className="flex flex-col gap-2">
                {results.map((r) => (
                  <li key={r.key} className="flex flex-wrap items-center gap-3 rounded-[16px] border border-[var(--line)] bg-[#f7f9f8] px-3.5 py-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="text-[13.5px] font-bold">{r.name} <span className="muted font-semibold">· {r.service}</span></div>
                      <div className="muted text-[12.5px]">{r.text}</div>
                    </div>
                    <span className="faint text-[12px] font-semibold tabular-nums">{r.ms} ms</span>
                    <span className={`chip ${r.ok ? "g" : "y"} !text-[10px] !font-black uppercase tracking-wider`}>{r.ok ? "Connected" : "Needs you"}</span>
                    {r.ok ? null : conns.find((c) => c.key === r.key)?.workspace ? <button className="btn sm" onClick={() => openWorkspace(conns.find((c) => c.key === r.key)!.workspace!)}>Set up</button> : null}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="flex flex-col gap-3 lg:col-span-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[15px] font-black">Live event feed</h3>
              {log.length ? <button className="btn sm ghost" onClick={() => setLog([])}>Clear</button> : null}
            </div>
            <div className="max-h-[300px] min-h-[140px] overflow-y-auto rounded-[16px] bg-[var(--night,#0b2229)] p-3 font-mono text-[11.5px] leading-relaxed text-[#cfe3de]" role="log" aria-live="polite">
              {log.length === 0 ? <span className="text-[#7f9c97]">Nothing yet. Events from this page show here while it&apos;s open.</span> : log.map((l) => (
                <div key={l.id}><span className="text-[#7f9c97]">{l.at}</span> <span className={l.ok ? "text-[#5fe0ad]" : "text-[#ffd45e]"}>[{l.service}]</span> {l.text}</div>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {/* Workspace, opened in place */}
      <div ref={top} className="scroll-mt-4" />
      {open ? (
        <section className="relative rounded-[32px] border-2 border-[#bfe6d4] bg-white p-5 shadow-[0_24px_60px_-30px_rgba(11,122,85,0.45)] md:p-7">
          <button className="btn sm absolute right-5 top-5 !h-10 !w-10 !rounded-full !p-0" aria-label="Close the workspace" onClick={() => setOpen(null)}>✕</button>
          <div className="mb-5 border-b border-[var(--line)] pb-4 pr-14">
            <span className="rounded-full border border-[#bfe6d4] bg-[var(--mint)] px-3 py-1 text-[10px] font-black uppercase tracking-[0.22em] text-[var(--acc-ink)]">Setup workspace</span>
            <h2 className="mt-3 text-[24px] font-black tracking-tight">Setting up {WORKSPACE_TITLE[open]}</h2>
            <p className="muted mt-1 text-[13px]">Changes here are saved to your company&apos;s live connection.</p>
            {notice && open === "stripe" ? <p role="status" className="mt-3 rounded-[12px] border border-[#c9dcf3] bg-[var(--blue-l)] px-3 py-2 text-[13px] font-semibold text-[var(--blue-ink)]">{notice}</p> : null}
          </div>
          {open === "email" ? <ResendSettings /> : open === "twilio" ? <TwilioConnect /> : open === "stripe" ? <StripeConnect /> : open === "facebook" ? <FbPageConnect /> : open === "lookup" ? <LookupConnect /> : <WebFormSettings />}
        </section>
      ) : null}

      {/* Cards by group */}
      {GROUPS.map((g) => {
        const list = conns.filter((c) => c.group === g.key);
        if (!list.length) return null;
        return (
          <section key={g.key} className="flex flex-col gap-4">
            <h2 className="border-b border-[var(--line)] pb-2 text-[12px] font-black uppercase tracking-[0.14em] text-[#5d6d71]">{g.title}</h2>
            <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
              {list.map((c) => <Card key={c.key} c={c} open={open} onOpen={openWorkspace} />)}
            </div>
          </section>
        );
      })}
      <p className="faint text-[12.5px]">Texts to house owners are always sent by a person, one at a time. CoBunk never sends cold texts.</p>
    </div>
  );
}

function Card({ c, open, onOpen }: { c: Conn; open: Workspace | null; onOpen: (w: Workspace) => void }) {
  const mine = !!c.workspace && open === c.workspace;
  let action: ReactNode = null;
  if (c.tone === "soon") action = <button className="btn w-full justify-center" disabled>Coming soon</button>;
  else if (c.workspace) action = <button className={`btn w-full justify-center ${mine ? "" : "pri"}`} onClick={() => onOpen(c.workspace!)}>{mine ? "Close setup" : c.tone === "on" ? `Manage ${c.short}` : `Set up ${c.short}`} ›</button>;
  else if (c.href) action = <Link className="btn pri w-full justify-center" href={c.href}>{c.cta ?? "Open"} ›</Link>;
  return (
    <article id={`card-${c.key}`} className={`flex scroll-mt-24 flex-col justify-between rounded-[28px] border bg-white p-5 shadow-[0_10px_30px_-22px_rgba(20,37,46,0.4)] transition hover:border-[#c6d3cf] ${mine ? "border-[#9fd9bf]" : "border-[var(--line)]"} ${c.tone === "soon" ? "opacity-80" : ""}`}>
      <div>
        <div className="mb-4 flex items-center justify-between gap-2">
          <Logo logo={c.logo} big />
          <Badge tone={c.tone} label={c.label} />
        </div>
        <div className="mb-1 flex flex-wrap items-center gap-2">
          <h3 className="text-[16px] font-bold">{c.name}</h3>
          <span className="rounded-full border border-[#bfe6d4] bg-[var(--mint)] px-2 py-0.5 text-[10px] font-bold text-[var(--acc-ink)]">{c.tag}</span>
        </div>
        <p className="muted mb-4 mt-1.5 text-[12.5px] leading-relaxed">{c.does}</p>
        {c.facts.length ? (
          <dl className="mb-4 flex flex-col gap-2 rounded-[16px] border border-[#edf1ef] bg-[#f7f9f8] p-3.5">
            {c.facts.map(([k, v], i) => (
              <div key={k} className={`flex items-center justify-between gap-3 text-[11.5px] ${i ? "border-t border-[#edf1ef] pt-2" : ""}`}>
                <dt className="muted font-medium">{k}</dt>
                <dd className="max-w-[160px] truncate text-right font-bold" title={v}>{v}</dd>
              </div>
            ))}
          </dl>
        ) : null}
      </div>
      <div className="mt-1 flex flex-col gap-2">{action}</div>
    </article>
  );
}
