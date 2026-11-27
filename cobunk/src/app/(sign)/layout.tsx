import type { Metadata } from "next";
import "../globals.css";

export const metadata: Metadata = { title: "Sign a document", robots: { index: false, follow: false } };

/** Signing links: open to anyone with the link, no account needed. */
export default function SignLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-screen bg-[var(--paper)] px-4 py-8">
      <div className="mx-auto flex max-w-[760px] flex-col gap-4">
        {children}
        <p className="faint text-center text-[12px] print:hidden">Sent with CoBunk</p>
      </div>
    </main>
  );
}
