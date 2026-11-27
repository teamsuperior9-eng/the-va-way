"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LIVE_STAGE, MODULES, NAV, locate, moduleHref, type ModuleKey } from "@/lib/arch";
import { useStore } from "@/lib/store";
import { dayString } from "@/lib/ops";
import { lateRows } from "@/lib/money";
import { safetyDue, unreadCount } from "@/lib/run-data";
import { dueSends } from "@/lib/grow";
import { Icon, Logo } from "./Icon";

export function Sidebar({ open, onNavigate }: { open: boolean; onNavigate: () => void }) {
  const pathname = usePathname();
  const { state } = useStore();
  const here = locate(pathname).module.key;
  const today = dayString(new Date());

  const badge: Partial<Record<ModuleKey, number>> = {
    home: state.tasks.filter((t) => !t.done && t.due && t.due <= today).length,
    leads: state.leads.filter((l) => l.status === "new" || l.status === "call_back" || l.status === "interested").length,
    deal: state.deals.filter((d) => d.status === "active").length,
    launch: state.launches.filter((l) => l.status === "active").length,
    rooms: state.houses.filter((h) => h.status === "open" || h.status === "full").flatMap((h) => h.rooms.flatMap((r) => r.beds)).filter((b) => b.status === "open" && !b.matchedId).length,
    placement: state.placements.filter((p) => p.status === "active").length,
    inbox: unreadCount(state),
    money: new Set(lateRows(state, today).map((r) => r.account?.id)).size,
    upkeep: state.repairs.filter((r) => r.status === "new").length + safetyDue(state, today).length,
    documents: state.docs.filter((d) => d.status === "sent" || d.status === "opened").length,
    campaigns: dueSends(state, today).length,
  };

  return (
    <nav className={`side ${open ? "show" : ""}`} aria-label="Main">
      <Link href="/today" className="mb-2 flex items-center gap-3 px-2 py-1 no-underline" onClick={onNavigate}>
        <Logo />
        <span>
          <span className="h block text-[18px] text-white">CoBunk</span>
          <span className="block text-[12px] font-semibold text-[#8fb3b0]">{state.org.name}</span>
        </span>
      </Link>

      {NAV.map((g, gi) => (
        <div key={gi} className={g.label ? "" : gi > 0 ? "mt-3 border-t border-white/10 pt-3" : ""}>
          {g.label ? <div className="grp">{g.label}</div> : null}
          {g.keys.map((k) => {
            const m = MODULES[k];
            const soon = m.buildStage > LIVE_STAGE;
            const n = badge[k];
            return (
              <Link key={k} href={moduleHref(k)} onClick={onNavigate} className={`item ${here === k ? "on" : ""} ${soon ? "soon" : ""}`} aria-current={here === k ? "page" : undefined}>
                <Icon name={k} />
                {m.label}
                {n ? <span className="badge">{n}</span> : soon ? <span className="later">Stage {m.buildStage}</span> : null}
              </Link>
            );
          })}
        </div>
      ))}

      <div className="mt-auto px-3 pt-6 text-[12px] leading-relaxed text-[#7e9a9d]">
        All 4 stages are live: <b className="text-[#cfe3df]">find houses, launch them, fill the rooms, run your homes and grow</b>. Sending, payments and sync arrive with cloud accounts.
      </div>
    </nav>
  );
}
