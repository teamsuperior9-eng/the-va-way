"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useStore } from "@/lib/store";
import { Sidebar } from "./Sidebar";
import { ModuleTabs } from "./ModuleTabs";
import { StepNext } from "./StepRail";
import { Icon, Logo } from "./Icon";
import { ago } from "./ui";

export function AppShell({ children }: { children: React.ReactNode }) {
  const [menu, setMenu] = useState(false);
  const pathname = usePathname();
  const { savedAt, reset, mode, saving, error, clearError, state, billing } = useStore();
  const onBilling = pathname === "/settings/billing";

  // Phones: Escape closes the menu.
  useEffect(() => {
    if (!menu) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setMenu(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menu]);

  return (
    <div className="shell">
      <div className="topbar">
        <button className="btn sm ghost menu-btn !text-white" onClick={() => setMenu(true)} aria-label="Open menu" aria-expanded={menu}>
          <Icon name="menu" />
        </button>
        <Logo size={26} onDark />
        <span className="h text-[16px]">CoBunk</span>
      </div>
      <Sidebar open={menu} onNavigate={() => setMenu(false)} />
      {menu ? <button className="fixed inset-0 z-[35] cursor-default bg-transparent" aria-label="Close menu" onClick={() => setMenu(false)} /> : null}
      <main className="main">
        {error ? (
          <div role="alert" className="mb-4 flex items-center gap-3 rounded-[14px] border border-[#f3c9c4] bg-[#fdf1ef] px-4 py-3 text-[14px] text-[#8a2a1f]">
            <span className="flex-1">{error}</span>
            <button className="btn sm ghost" onClick={clearError}>Dismiss</button>
          </div>
        ) : null}
        {billing && !onBilling ? <PlanBanner kind={billing.kind} daysLeft={billing.daysLeft} /> : null}
        <ModuleTabs key={pathname} />
        {children}
        <StepNext />
        <footer className="faint mt-16 flex flex-wrap items-center gap-3 border-t border-[var(--line)] pt-4 text-[12.5px]">
          <span className="win lit" style={{ width: 10 }} aria-hidden="true" />
          {mode === "cloud" ? (
            <span>{saving ? "Saving…" : savedAt ? `Saved to ${state.org.name} ${ago(savedAt)}` : `Everything you change saves to ${state.org.name} and your team sees it right away.`}</span>
          ) : (
            <>
              <span>{savedAt ? `Saved on this computer ${ago(savedAt)}` : "Everything you change saves on this computer as you go."}</span>
              <span>·</span>
              <span>Sample company: Sunrise Co-Living. All names and addresses are made up.</span>
              <button
                className="btn sm ghost ml-auto"
                onClick={() => {
                  if (confirm("Put the sample company back the way it started? Your changes on this computer will be removed.")) reset();
                }}
              >
                Reset sample data
              </button>
            </>
          )}
        </footer>
      </main>
    </div>
  );
}

/** The free trial running out, a payment Stripe couldn't take, or a trial that has ended. */
function PlanBanner({ kind, daysLeft }: { kind: string; daysLeft: number | null }) {
  const soon = kind === "trial" && daysLeft !== null && daysLeft <= 5;
  if (!soon && kind !== "past_due" && kind !== "ended") return null;
  const bad = kind !== "trial";
  const text = kind === "ended" ? "Your free trial has ended. Everything is still here to read; choose a plan to make changes again."
    : kind === "past_due" ? "Stripe couldn't take the last payment for CoBunk. Update the card so nothing stops."
    : daysLeft === 1 ? "Your free trial ends today." : `Your free trial ends in ${daysLeft} days.`;
  return (
    <div role={bad ? "alert" : "status"} className={`mb-4 flex flex-wrap items-center gap-3 rounded-[14px] border px-4 py-3 text-[14px] ${bad ? "border-[#f3c9c4] bg-[#fdf1ef] text-[#8a2a1f]" : "border-[#efd98a] bg-[#fff8dc] text-[#6c4a00]"}`}>
      <span className="flex-1">{text}</span>
      <Link className="btn sm" href="/settings/billing">{kind === "past_due" ? "Billing" : "Choose a plan"}</Link>
    </div>
  );
}
