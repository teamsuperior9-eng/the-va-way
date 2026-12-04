"use client";

/* eslint-disable @next/next/no-html-link-for-pages -- "Back to CoBunk" loads a fresh page on purpose, so the member app and team app never share a store. */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useMember } from "@/lib/member";
import { memberRent } from "@/lib/portal";
import { firstName } from "@/lib/member-home";
import { Logo } from "./Icon";
import { MIcon, type MIconName } from "./member/kit";
import { ArtDefs } from "./member/art";

type Tab = { href: string; label: string; icon: MIconName; badge?: "rent" | "messages" | "sign" };

/** The bottom menu on phones. */
const TABS: Tab[] = [
  { href: "/my", label: "Home", icon: "home" },
  { href: "/my/rent", label: "Rent", icon: "wallet", badge: "rent" },
  { href: "/my/repairs", label: "Repairs", icon: "wrench" },
  { href: "/my/messages", label: "Messages", icon: "chat", badge: "messages" },
  { href: "/my/house", label: "House", icon: "house" },
];

/** The side menu on bigger screens: the same, plus documents and moving. */
const SIDE: Tab[] = [
  ...TABS,
  { href: "/my/documents", label: "Documents", icon: "file", badge: "sign" },
  { href: "/my/moving", label: "Moving in & out", icon: "key" },
];

const isOn = (href: string, path: string) => (href === "/my" ? path === "/my" : path.startsWith(href));

// ---------- new messages since you last looked ----------

const SEEN = "cobunk:member-seen";
const SEEN_EVENT = "cobunk:member-seen";

/** The Messages screen calls this when it shows the conversation. */
export function markMessagesSeen(personId: string, at: string) {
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
  const { portal, messages } = useMember();
  const [seen, setSeen] = useState<string | null>(null);
  useEffect(() => {
    const read = () => {
      try {
        setSeen((JSON.parse(localStorage.getItem(SEEN) ?? "{}") as Record<string, string>)[portal.personId] ?? "");
      } catch {
        setSeen("");
      }
    };
    read();
    window.addEventListener(SEEN_EVENT, read);
    return () => window.removeEventListener(SEEN_EVENT, read);
  }, [portal.personId]);
  if (seen === null) return 0;
  return messages.filter((m) => m.dir === "out" && m.at > seen).length;
}

/** The member app's frame: who you are at the top, the menu at the bottom (or the side), and the drawings' shared colours. */
export function MemberShell({ children }: { children: React.ReactNode }) {
  const m = useMember();
  const path = usePathname();
  const unread = useUnread();
  const rent = memberRent(m.portal, m.today);
  const owes = !!rent && m.portal.account?.payer !== "agency" && rent.owedTotal > 0;
  const badge = (b?: Tab["badge"]) => (b === "messages" ? unread : b === "rent" ? (owes ? 1 : 0) : b === "sign" ? m.portal.toSign?.length ?? 0 : 0);
  const first = firstName(m.portal.name);
  const initials = m.portal.name.replace(/^(Ms\.|Mrs\.|Mr\.|Dr\.)\s*/, "").split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  const tabIndex = Math.max(0, TABS.findIndex((t) => isOn(t.href, path)));
  const onTab = TABS.some((t) => isOn(t.href, path));

  return (
    <div className="mp">
      <ArtDefs />
      {m.sample ? (
        <div className="bg-[var(--ink)] px-4 py-2 text-[12.5px] text-[#cfe3df]" style={{ paddingTop: "max(env(safe-area-inset-top), 8px)" }}>
          <div className="mx-auto flex max-w-[1080px] flex-wrap items-center gap-x-3 gap-y-1">
            <span><b className="text-[var(--gold)]">{m.mode === "preview" ? "Preview" : "Sample"}</b> · the member app as</span>
            <label className="min-w-[150px] flex-1">
              <span className="sr-only">Member</span>
              <select className="w-full max-w-[240px] rounded-[8px] border border-white/20 bg-transparent px-2 py-1 text-white" value={m.portal.personId} onChange={(e) => m.sample!.pick(e.target.value)}>
                {m.sample.people.map((p) => <option key={p.id} value={p.id} className="text-black">{p.name}</option>)}
              </select>
            </label>
            <a href="/today" className="font-bold text-white underline">Back to CoBunk</a>
          </div>
        </div>
      ) : null}

      <div className="lg:flex">
        {/* Side menu: tablets and computers */}
        <aside className="sticky top-0 hidden h-screen w-[264px] flex-none flex-col border-r border-[var(--line)] bg-white/75 backdrop-blur-xl lg:flex">
          <div className="flex items-center gap-3 px-5 pb-4 pt-6">
            <Logo size={32} />
            <div className="min-w-0">
              <div className="mp-title truncate text-[17px]">{m.portal.orgName}</div>
              <div className="text-[12px] font-semibold text-[var(--faint)]">Member app</div>
            </div>
          </div>
          <div className="mx-4 mb-4 flex items-center gap-3 rounded-[18px] border border-[var(--line)] bg-[#f6faf8] p-3">
            <span className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-[var(--ink)] text-[13px] font-extrabold text-[var(--gold)]">{initials}</span>
            <span className="min-w-0">
              <b className="block truncate text-[14px]">{m.portal.name}</b>
              <span className="block truncate text-[12px] text-[var(--muted)]">{m.portal.house ? `${m.portal.house.address}${m.portal.house.bed ? ` · ${m.portal.house.bed}` : ""}` : "No house yet"}</span>
            </span>
          </div>
          <nav aria-label="Member app" className="mp-side flex flex-1 flex-col gap-1 overflow-y-auto px-3">
            {SIDE.map((t) => {
              const n = badge(t.badge);
              return (
                <Link key={t.href} href={t.href} aria-current={isOn(t.href, path) ? "page" : undefined}>
                  <MIcon name={t.icon} size={18} />
                  <span className="flex-1">{t.label}</span>
                  {n ? <span className="mp-num rounded-full bg-[var(--red)] px-1.5 text-[11px] font-extrabold text-white">{t.badge === "rent" ? "!" : n}</span> : null}
                </Link>
              );
            })}
          </nav>
          <div className="flex flex-col gap-2 border-t border-[var(--line)] p-4">
            <a className="mp-tap flex items-center gap-3 rounded-[14px] bg-[var(--red-l)] px-3 py-2.5 text-[13.5px] font-bold no-underline" style={{ color: "#9b1c1c" }} href="tel:911"><MIcon name="phone" size={16} /> Emergency? Call 911</a>
            <Account />
          </div>
        </aside>

        <div className="min-w-0 flex-1">
          {/* Phone header */}
          <header className="sticky top-0 z-20 border-b border-[var(--line)]/70 bg-[rgba(244,246,243,0.86)] backdrop-blur-xl lg:hidden" style={m.sample ? undefined : { paddingTop: "env(safe-area-inset-top)" }}>
            <div className="mx-auto flex max-w-[560px] items-center gap-3 px-4 py-2.5">
              <Logo size={28} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[11px] font-bold uppercase tracking-[.08em] text-[var(--faint)]">{m.portal.orgName}</div>
                <div className="mp-title truncate text-[17px]">{first}&apos;s home</div>
              </div>
              <Link href="/my/house" aria-label="Your house" className="mp-tap flex h-9 w-9 items-center justify-center rounded-full bg-[var(--ink)] text-[12px] font-extrabold no-underline" style={{ color: "var(--gold)" }}>{initials}</Link>
            </div>
          </header>

          <main className="mx-auto flex max-w-[560px] flex-col gap-5 px-4 pb-[120px] pt-4 lg:max-w-[1080px] lg:px-8 lg:pb-12 lg:pt-8">
            <div key={path} className="mp-page flex flex-col gap-5">{children}</div>
            {m.account ? (
              <footer className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 pt-2 text-[12.5px] text-[var(--muted)] lg:hidden">
                <Account inline />
              </footer>
            ) : null}
          </main>
        </div>
      </div>

      {/* Bottom menu: phones and the store app */}
      <div className="mp-nav lg:hidden">
        <nav aria-label="Member app" style={{ gridTemplateColumns: `repeat(${TABS.length}, 1fr)` }}>
          {onTab ? <span className="mp-nav-pill" style={{ width: `calc((100% - 12px) / ${TABS.length})`, transform: `translateX(${tabIndex * 100}%)` }} aria-hidden="true" /> : null}
          {TABS.map((t) => {
            const n = badge(t.badge);
            const on = isOn(t.href, path);
            return (
              <Link key={t.href} href={t.href} aria-current={on ? "page" : undefined} aria-label={n ? `${t.label}, ${t.badge === "rent" ? "rent due" : `${n} new`}` : undefined} className="mp-tap">
                <span className="relative">
                  <MIcon name={t.icon} size={21} stroke={on ? 2.4 : 2} />
                  {n ? <span className="mp-badge mp-pop">{t.badge === "rent" ? "!" : n > 9 ? "9+" : n}</span> : null}
                </span>
                {t.label}
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}

/** Signed in as, switching homes, and signing out. Nothing in sample mode. */
function Account({ inline }: { inline?: boolean }) {
  const m = useMember();
  if (!m.account) return null;
  const a = m.account;
  return (
    <div className={inline ? "contents" : "flex flex-col gap-1.5 text-[12.5px] text-[var(--muted)]"}>
      <span className="truncate">{a.email}</span>
      {a.homes.length > 1 ? (
        <label>
          <span className="sr-only">House</span>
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

/** Who to call in an emergency. */
export function Emergency() {
  return (
    <section className="mp-card pad mp-rise flex flex-col gap-3 border-l-4 !border-l-[var(--red)]" aria-label="In an emergency">
      <div className="flex items-center gap-3">
        <span className="mp-ico r h-10 w-10"><MIcon name="shield" size={19} /></span>
        <div>
          <h3 className="text-[15.5px]">In an emergency</h3>
          <p className="text-[12.5px] text-[var(--muted)]">Anyone in danger? Call first, then tell your house manager.</p>
        </div>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <a className="btn danger mp-tap justify-start" href="tel:911"><MIcon name="phone" size={17} /> Call 911</a>
        <a className="btn mp-tap justify-start !whitespace-normal !py-2 text-left" href="tel:988"><MIcon name="phone" size={17} /> Veterans Crisis Line: dial 988, then press 1</a>
      </div>
    </section>
  );
}
