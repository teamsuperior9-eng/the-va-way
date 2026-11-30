"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LIVE_STAGE, MODULES, NAV, locate, moduleHref, type ModuleKey } from "@/lib/arch";
import { useStore } from "@/lib/store";
import { dayString } from "@/lib/ops";
import { lateRows } from "@/lib/money";
import { safetyDue, unreadCount } from "@/lib/run-data";
import { dueSends } from "@/lib/grow";
import { Icon, Logo } from "./Icon";
import { AccountBox } from "./AccountBox";
import { AlertBell } from "./AlertBell";
import { applySidebarCollapsed, isTypingTarget, readSidebarCollapsed, saveSidebarCollapsed } from "@/lib/sidebar-pref";

const NAV_ID = "main-nav";

const PORTALS = [
  { href: "/my", label: "Member app", icon: "house", tip: "See the member app the way a member does" },
  { href: "/partner", label: "Partner portal", icon: "partners", tip: "See the caseworker portal the way a caseworker does" },
] as const;

export function Sidebar({ open, onNavigate }: { open: boolean; onNavigate: () => void }) {
  const pathname = usePathname();
  const { state } = useStore();
  const here = locate(pathname).module.key;
  const today = dayString(new Date());

  // Desktop only: fold the sidebar to an icon rail. globals.css draws it from data-sidebar on <html>
  // (set before paint by the root layout); this state keeps the button's label and the item names in step.
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    // The saved choice only exists in this browser, so it's read after hydration.
    const saved = readSidebarCollapsed();
    applySidebarCollapsed(saved);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCollapsed(saved);
  }, []);
  const toggle = useCallback(() => {
    const next = document.documentElement.getAttribute("data-sidebar") !== "collapsed";
    saveSidebarCollapsed(next);
    setCollapsed(next);
  }, []);

  // "[" folds and unfolds it, unless the key is going into something being typed in.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "[" || e.ctrlKey || e.metaKey || e.altKey || e.isComposing || e.defaultPrevented) return;
      if (isTypingTarget(e.target) || !window.matchMedia("(min-width: 961px)").matches) return;
      e.preventDefault();
      toggle();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle]);

  const badge: Partial<Record<ModuleKey, number>> = {
    home: state.tasks.filter((t) => !t.done && t.due && t.due <= today).length,
    leads: state.leads.filter((l) => l.status === "new" || l.status === "call_back" || l.status === "interested").length,
    deal: state.deals.filter((d) => d.status === "active").length,
    rooms: state.houses.filter((h) => h.status === "open" || h.status === "full").flatMap((h) => h.rooms.flatMap((r) => r.beds)).filter((b) => b.status === "open" && !b.matchedId).length,
    placement: state.placements.filter((p) => p.status === "active").length,
    inbox: unreadCount(state),
    money: new Set(lateRows(state, today).map((r) => r.account?.id)).size,
    upkeep: state.repairs.filter((r) => r.status === "new").length + safetyDue(state, today).length,
    documents: state.docs.filter((d) => d.status === "sent" || d.status === "opened").length,
    campaigns: dueSends(state, today).length,
  };

  return (
    <nav id={NAV_ID} className={`side ${open ? "show" : ""}`} aria-label="Main">
      <div className="side-head mb-2 flex items-center gap-2">
        <Link href="/today" className="side-brand flex min-w-0 flex-1 items-center gap-3 px-2 py-1 no-underline" onClick={onNavigate} title={collapsed ? `CoBunk · ${state.org.name}` : undefined}>
          <Logo onDark />
          <span className="side-brand-text min-w-0">
            <span className="h block text-[18px] text-white">CoBunk</span>
            <span className="block truncate text-[12px] font-semibold text-[#8fb3b0]">{state.org.name}</span>
          </span>
        </Link>
        <AlertBell onNavigate={onNavigate} />
        <button
          type="button"
          className="side-toggle"
          onClick={toggle}
          aria-expanded={!collapsed}
          aria-controls={NAV_ID}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={collapsed ? "Expand sidebar  [" : "Collapse sidebar  ["}
        >
          <Icon name="fold" size={18} />
        </button>
      </div>

      {NAV.map((g, gi) => (
        <div key={gi} className={g.label ? "" : gi > 0 ? "mt-3 border-t border-white/10 pt-3" : ""}>
          {g.label ? <div className="grp">{g.label}</div> : null}
          {g.keys.map((k) => {
            const m = MODULES[k];
            const soon = m.buildStage > LIVE_STAGE;
            const n = badge[k];
            const tip = n ? `${m.label} (${n})` : soon ? `${m.label} (Stage ${m.buildStage})` : m.label;
            return (
              <Link
                key={k}
                href={moduleHref(k)}
                onClick={onNavigate}
                className={`item ${here === k ? "on" : ""} ${soon ? "soon" : ""}`}
                aria-current={here === k ? "page" : undefined}
                aria-label={collapsed ? tip : undefined}
                title={collapsed ? tip : undefined}
              >
                <Icon name={k} />
                <span className="lbl">{m.label}</span>
                {n ? <span className="badge">{n}</span> : soon ? <span className="later">Stage {m.buildStage}</span> : null}
              </Link>
            );
          })}
        </div>
      ))}

      {/* The two portals, as the team sees them (preview). A full page load, so they never share the team app's store. */}
      <div className="mt-3 border-t border-white/10 pt-3">
        <div className="grp">Portals</div>
        {PORTALS.map((p) => (
          <a key={p.href} href={p.href} className="item" aria-label={collapsed ? p.label : undefined} title={collapsed ? p.label : p.tip}>
            <Icon name={p.icon} />
            <span className="lbl">{p.label}</span>
          </a>
        ))}
      </div>

      <AccountBox onNavigate={onNavigate} onExpand={toggle} />
    </nav>
  );
}
