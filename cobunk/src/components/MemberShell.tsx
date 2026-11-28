"use client";

/* eslint-disable @next/next/no-html-link-for-pages -- "Back to CoBunk" loads a fresh page on purpose, so the member app and team app never share a store. */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMember } from "@/lib/member";
import { Icon, Logo, type IconName } from "./Icon";

const TABS: { href: string; label: string; icon: IconName }[] = [
  { href: "/my", label: "Home", icon: "home" },
  { href: "/my/rent", label: "Rent", icon: "money" },
  { href: "/my/repairs", label: "Repairs", icon: "upkeep" },
  { href: "/my/house", label: "House", icon: "house" },
];

/** A phone-first frame for the member app: who you are at the top, four tabs at the bottom. */
export function MemberShell({ children }: { children: React.ReactNode }) {
  const m = useMember();
  const path = usePathname();
  const first = m.portal.name.replace(/^(Ms\.|Mr\.)\s*/, "").split(" ")[0];

  return (
    <div className="min-h-screen bg-[var(--paper)] pb-[92px]">
      {m.sample ? (
        <div className="bg-[var(--ink)] px-4 py-2 text-[12.5px] text-[#cfe3df]">
          <div className="mx-auto flex max-w-[560px] flex-wrap items-center gap-x-3 gap-y-1">
            <span><b className="text-[var(--gold)]">Sample</b> · the member app as</span>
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

      <header className="mx-auto flex max-w-[560px] items-center gap-3 px-4 pb-2 pt-5">
        <Logo size={30} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[12px] font-bold uppercase tracking-[.08em] text-[var(--faint)]">{m.portal.orgName}</div>
          <div className="h truncate text-[19px]">{first}&apos;s home</div>
        </div>
      </header>

      <main className="mx-auto flex max-w-[560px] flex-col gap-4 px-4 pt-2">{children}</main>

      {m.account ? (
        <footer className="mx-auto mt-6 flex max-w-[560px] flex-wrap items-center justify-center gap-x-3 gap-y-2 px-4 text-[12.5px] text-[var(--muted)]">
          <span>{m.account.email}</span>
          {m.account.homes.length > 1 ? (
            <label>
              <span className="sr-only">House</span>
              <select className="input py-1 text-[12.5px]" value={m.account.orgId} onChange={(e) => m.account!.switchHome(e.target.value)}>
                {m.account.homes.map((h) => <option key={h.orgId} value={h.orgId}>{h.orgName}</option>)}
              </select>
            </label>
          ) : null}
          {m.account.onTeam ? <a href="/today" className="underline">Open CoBunk</a> : null}
          <button className="underline" onClick={() => m.account!.signOut()}>Sign out</button>
        </footer>
      ) : null}

      <nav aria-label="Member app" className="fixed inset-x-0 bottom-0 z-10 border-t border-[var(--line)] bg-white/95 backdrop-blur">
        <ul className="mx-auto grid max-w-[560px] grid-cols-4">
          {TABS.map((t) => {
            const on = t.href === "/my" ? path === "/my" : path.startsWith(t.href);
            return (
              <li key={t.href}>
                <Link href={t.href} aria-current={on ? "page" : undefined} className={`flex flex-col items-center gap-1 py-2.5 text-[12px] font-bold no-underline ${on ? "text-[var(--acc-ink)]" : "text-[var(--faint)]"}`}>
                  <span className={`flex h-8 w-12 items-center justify-center rounded-full ${on ? "bg-[var(--mint)]" : ""}`}><Icon name={t.icon} size={20} /></span>
                  {t.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}

/** Always on screen somewhere: who to call in an emergency. */
export function Emergency() {
  return (
    <section className="card flex flex-col gap-2 border-l-4 border-l-[var(--red)]">
      <h3 className="text-[16px]">In an emergency</h3>
      <a className="btn danger justify-start" href="tel:911"><Icon name="phone" size={18} /> Call 911</a>
      <a className="btn justify-start" href="tel:988"><Icon name="phone" size={18} /> Veterans Crisis Line: dial 988, then press 1</a>
    </section>
  );
}
