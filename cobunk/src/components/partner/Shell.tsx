"use client";

/* eslint-disable @next/next/no-html-link-for-pages -- "Back to CoBunk" loads a fresh page on purpose, so the portal and the team app never share a store. */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { usePartner } from "@/lib/partner-app";
import { Logo } from "@/components/Icon";
import { MIcon, type MIconName } from "@/components/member/kit";
import { ArtDefs } from "@/components/member/art";
import { Sheet, initials } from "./kit";

type Badge = "messages" | "sign" | "pay" | "notices";
type Tab = { href: string; label: string; icon: MIconName; badge?: Badge; big?: boolean };

/** The bottom menu on phones, Refer in the middle. */
const TABS: Tab[] = [
  { href: "/partner", label: "Home", icon: "home" },
  { href: "/partner/clients", label: "Clients", icon: "user" },
  { href: "/partner/refer", label: "Refer", icon: "plus", big: true },
  { href: "/partner/beds", label: "Open beds", icon: "house" },
  { href: "/partner/messages", label: "Messages", icon: "chat", badge: "messages" },
];

/** The side menu on bigger screens, and the "More" sheet on phones. */
const MORE: Tab[] = [
  { href: "/partner/pay", label: "Payments", icon: "card", badge: "pay" },
  { href: "/partner/documents", label: "Documents", icon: "file", badge: "sign" },
  { href: "/partner/notices", label: "Notices", icon: "calendar", badge: "notices" },
];

const isOn = (href: string, path: string) => (href === "/partner" ? path === "/partner" : path.startsWith(href));

// ---------- new messages since you last looked ----------

const SEEN = "cobunk:partner-seen";
const SEEN_EVENT = "cobunk:partner-seen";

/** The Messages screen calls this when it shows the conversation. */
export function markPartnerSeen(personId: string, at: string) {
  try {
    const all = JSON.parse(localStorage.getItem(SEEN) ?? "{}") as Record<string, string>;
    if ((all[personId] ?? "") >= at) return;
    all[personId] = at;
    localStorage.setItem(SEEN, JSON.stringify(all));
    window.dispatchEvent(new Event(SEEN_EVENT));
  } catch {
    // Private browsing: no badge, nothing lost.
  }
}

function useUnread() {
  const { page, messages } = usePartner();
  const [seen, setSeen] = useState<string | null>(null);
  useEffect(() => {
    const read = () => {
      try {
        setSeen((JSON.parse(localStorage.getItem(SEEN) ?? "{}") as Record<string, string>)[page.personId] ?? "");
      } catch {
        setSeen("");
      }
    };
    read();
    window.addEventListener(SEEN_EVENT, read);
    return () => window.removeEventListener(SEEN_EVENT, read);
  }, [page.personId]);
  if (seen === null) return 0;
  return messages.filter((m) => m.dir === "out" && m.at > seen).length;
}

export function useBadges() {
  const p = usePartner();
  const unread = useUnread();
  const pay = p.clients.reduce((n, c) => n + c.pay.filter((x) => !x.paidAt).length, 0);
  return (b?: Badge) => (b === "messages" ? unread : b === "sign" ? p.page.toSign?.length ?? 0 : b === "pay" ? pay : b === "notices" ? p.page.notices?.length ?? 0 : 0);
}

/** The partner portal's frame: who you are at the top, the menu at the bottom (or the side). */
export function PartnerShell({ children }: { children: React.ReactNode }) {
  const p = usePartner();
  const path = usePathname();
  const badge = useBadges();
  const [more, setMore] = useState(false);
  const tabIndex = TABS.findIndex((t) => isOn(t.href, path));
  const moreCount = MORE.reduce((n, t) => n + badge(t.badge), 0);
  const who = `${p.page.name}${p.page.company ? ` · ${p.page.company}` : ""}`;

  return (
    <div className="mp">
      <ArtDefs />
      {p.picker ? (
        <div className="bg-[var(--ink)] px-4 py-2 text-[12.5px] text-[#cfe3df]" style={{ paddingTop: "max(env(safe-area-inset-top), 8px)" }}>
          <div className="mx-auto flex max-w-[1080px] flex-wrap items-center gap-x-3 gap-y-1">
            <span><b className="text-[var(--gold)]">{p.mode === "sample" ? "Sample" : "Preview"}</b> · the partner portal as</span>
            <label className="min-w-[150px] flex-1">
              <span className="sr-only">Caseworker</span>
              <select className="w-full max-w-[260px] rounded-[8px] border border-white/20 bg-transparent px-2 py-1 text-white" value={p.page.personId} onChange={(e) => p.picker!.pick(e.target.value)}>
                {p.picker.people.map((x) => <option key={x.id} value={x.id} className="text-black">{x.name}{x.company ? ` · ${x.company}` : ""}</option>)}
              </select>
            </label>
            <a href="/partners/portal" className="font-bold text-white underline">Back to CoBunk</a>
          </div>
        </div>
      ) : null}

      <div className="lg:flex">
        {/* Side menu: tablets and computers */}
        <aside className="sticky top-0 hidden h-screen w-[264px] flex-none flex-col border-r border-[var(--line)] bg-white/75 backdrop-blur-xl lg:flex">
          <div className="flex items-center gap-3 px-5 pb-4 pt-6">
            <Logo size={32} />
            <div className="min-w-0">
              <div className="mp-title truncate text-[17px]">{p.page.orgName}</div>
              <div className="text-[12px] font-semibold text-[var(--faint)]">Partner portal</div>
            </div>
          </div>
          <div className="mx-4 mb-4 flex items-center gap-3 rounded-[18px] border border-[var(--line)] bg-[#f6faf8] p-3">
            <span className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-[var(--ink)] text-[13px] font-extrabold text-[var(--gold)]">{initials(p.page.name)}</span>
            <span className="min-w-0">
              <b className="block truncate text-[14px]">{p.page.name}</b>
              <span className="block truncate text-[12px] text-[var(--muted)]">{p.page.company ?? "Caseworker"}</span>
            </span>
          </div>
          <nav aria-label="Partner portal" className="mp-side flex flex-1 flex-col gap-1 overflow-y-auto px-3">
            {[...TABS, ...MORE].map((t) => {
              const n = badge(t.badge);
              return (
                <Link key={t.href} href={t.href} aria-current={isOn(t.href, path) ? "page" : undefined}>
                  <MIcon name={t.icon} size={18} />
                  <span className="flex-1">{t.big ? "Refer a client" : t.label}</span>
                  {n ? <span className="mp-num rounded-full bg-[var(--red)] px-1.5 text-[11px] font-extrabold text-white">{n}</span> : null}
                </Link>
              );
            })}
          </nav>
          <div className="flex flex-col gap-2 border-t border-[var(--line)] p-4">
            <Reach />
            <Account />
          </div>
        </aside>

        <div className="min-w-0 flex-1">
          {/* Phone header */}
          <header className="sticky top-0 z-20 border-b border-[var(--line)]/70 bg-[rgba(244,246,243,0.86)] backdrop-blur-xl lg:hidden" style={p.picker ? undefined : { paddingTop: "env(safe-area-inset-top)" }}>
            <div className="mx-auto flex max-w-[560px] items-center gap-3 px-4 py-2.5">
              <Logo size={28} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[11px] font-bold uppercase tracking-[.08em] text-[var(--faint)]">{p.page.orgName} · Partner portal</div>
                <div className="mp-title truncate text-[17px]">{who}</div>
              </div>
              <button type="button" onClick={() => setMore(true)} aria-label={moreCount ? `More: payments, documents, notices, ${moreCount} waiting` : "More: payments, documents, notices and your account"}
                className="mp-tap relative flex h-9 w-9 items-center justify-center rounded-full bg-[var(--ink)] text-[12px] font-extrabold" style={{ color: "var(--gold)" }}>
                {initials(p.page.name)}
                {moreCount ? <span className="mp-badge mp-pop">{moreCount > 9 ? "9+" : moreCount}</span> : null}
              </button>
            </div>
          </header>

          <main className="mx-auto flex max-w-[560px] flex-col gap-5 px-4 pb-[120px] pt-4 lg:max-w-[1080px] lg:px-8 lg:pb-12 lg:pt-8">
            <div key={path} className="mp-page flex flex-col gap-5">{children}</div>
          </main>
        </div>
      </div>

      {/* Bottom menu: phones */}
      <div className="mp-nav lg:hidden">
        <nav aria-label="Partner portal" style={{ gridTemplateColumns: `repeat(${TABS.length}, 1fr)` }}>
          {tabIndex >= 0 && !TABS[tabIndex].big ? <span className="mp-nav-pill" style={{ width: `calc((100% - 12px) / ${TABS.length})`, transform: `translateX(${tabIndex * 100}%)` }} aria-hidden="true" /> : null}
          {TABS.map((t) => {
            const n = badge(t.badge);
            const on = isOn(t.href, path);
            return (
              <Link key={t.href} href={t.href} aria-current={on ? "page" : undefined} aria-label={t.big ? "Refer a client" : n ? `${t.label}, ${n} new` : undefined} className="mp-tap">
                {t.big ? (
                  <span className="pp-refer"><MIcon name="plus" size={24} stroke={2.8} /></span>
                ) : (
                  <span className="relative">
                    <MIcon name={t.icon} size={21} stroke={on ? 2.4 : 2} />
                    {n ? <span className="mp-badge mp-pop">{n > 9 ? "9+" : n}</span> : null}
                  </span>
                )}
                {t.label}
              </Link>
            );
          })}
        </nav>
      </div>

      <Sheet open={more} onClose={() => setMore(false)} title="More">
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-3 gap-2">
            {MORE.map((t) => {
              const n = badge(t.badge);
              return (
                <Link key={t.href} href={t.href} onClick={() => setMore(false)} className="mp-card mp-tap relative flex flex-col items-center gap-2 px-2 py-4 text-center text-[13px] font-bold no-underline">
                  <span className="mp-ico g h-11 w-11"><MIcon name={t.icon} size={20} /></span>
                  {t.label}
                  {n ? <span className="absolute right-2 top-2 rounded-full bg-[var(--red)] px-1.5 text-[11px] font-extrabold text-white">{n}</span> : null}
                </Link>
              );
            })}
          </div>
          <div className="mp-card pad flex items-center gap-3">
            <span className="flex h-11 w-11 flex-none items-center justify-center rounded-full bg-[var(--ink)] text-[14px] font-extrabold text-[var(--gold)]">{initials(p.page.name)}</span>
            <div className="min-w-0">
              <b className="block truncate">{p.page.name}</b>
              <span className="block truncate text-[12.5px] text-[var(--muted)]">{p.page.company ?? "Caseworker"} · referring to {p.page.orgName}</span>
            </div>
          </div>
          <Reach />
          <Account />
        </div>
      </Sheet>
    </div>
  );
}

/** How to reach the housing team, from their company profile. */
function Reach() {
  const { page } = usePartner();
  if (!page.team?.phone && !page.team?.email) return null;
  return (
    <div className="flex flex-col gap-1.5">
      {page.team.phone ? <a className="mp-tap flex items-center gap-3 rounded-[14px] bg-[var(--mint)] px-3 py-2.5 text-[13.5px] font-bold no-underline" style={{ color: "var(--acc-ink)" }} href={`tel:${page.team.phone.replace(/[^\d+]/g, "")}`}><MIcon name="phone" size={16} /> Call {page.orgName}</a> : null}
      {page.team.email ? <a className="mp-tap flex items-center gap-3 rounded-[14px] bg-[#eef2f0] px-3 py-2.5 text-[13.5px] font-bold no-underline" style={{ color: "#3e4f54" }} href={`mailto:${page.team.email}`}><MIcon name="send" size={16} /> Email the team</a> : null}
    </div>
  );
}

/** Signed in as, switching companies, and signing out. Nothing in sample mode. */
function Account() {
  const p = usePartner();
  if (!p.account) return null;
  const a = p.account;
  return (
    <div className="flex flex-col gap-1.5 text-[12.5px] text-[var(--muted)]">
      <span className="truncate">{a.email}</span>
      {a.homes.length > 1 ? (
        <label>
          <span className="sr-only">Housing partner</span>
          <select className="input py-1 text-[12.5px]" value={a.orgId} onChange={(e) => a.switchHome(e.target.value)}>
            {a.homes.map((h) => <option key={h.orgId} value={h.orgId}>{h.orgName}</option>)}
          </select>
        </label>
      ) : null}
      <span className="flex gap-3">
        {a.onTeam ? <a href="/today" className="underline">Open CoBunk</a> : null}
        <button className="underline" onClick={() => a.signOut()}>Sign out</button>
      </span>
    </div>
  );
}
