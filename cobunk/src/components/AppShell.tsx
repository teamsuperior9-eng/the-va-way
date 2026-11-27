"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { useStore } from "@/lib/store";
import { Sidebar } from "./Sidebar";
import { ModuleTabs } from "./ModuleTabs";
import { Icon, Logo } from "./Icon";
import { ago } from "./ui";

export function AppShell({ children }: { children: React.ReactNode }) {
  const [menu, setMenu] = useState(false);
  const pathname = usePathname();
  const { savedAt, reset } = useStore();

  return (
    <div className="shell">
      <div className="topbar">
        <button className="btn sm ghost !text-white" onClick={() => setMenu(true)} aria-label="Open menu">
          <Icon name="menu" />
        </button>
        <Logo size={26} />
        <span className="h text-[16px]">CoBunk</span>
      </div>
      <Sidebar open={menu} onNavigate={() => setMenu(false)} />
      {menu ? <button className="fixed inset-0 z-[35] cursor-default bg-transparent" aria-label="Close menu" onClick={() => setMenu(false)} /> : null}
      <main className="main">
        <ModuleTabs key={pathname} />
        {children}
        <footer className="faint mt-16 flex flex-wrap items-center gap-3 border-t border-[var(--line)] pt-4 text-[12.5px]">
          <span className="win lit" style={{ width: 10 }} aria-hidden="true" />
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
        </footer>
      </main>
    </div>
  );
}
