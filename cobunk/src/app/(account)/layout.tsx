import "../globals.css";
/* eslint-disable @next/next/no-html-link-for-pages -- links to the home page load a fresh page on purpose, so the landing page and app styles never mix. */
import { AuthProvider } from "@/lib/cloud/auth";
import { Logo } from "@/components/Icon";

export default function AccountLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <div className="min-h-screen bg-[var(--paper)] px-4 py-10">
        <div className="mx-auto flex w-full max-w-[460px] flex-col gap-6">
          <a href="/" className="flex items-center gap-3 self-center no-underline">
            <Logo />
            <span className="h text-[22px]">CoBunk</span>
          </a>
          {children}
          <p className="faint text-center text-[12.5px]">
            <a href="/" className="underline">Back to the CoBunk home page</a>
          </p>
        </div>
      </div>
    </AuthProvider>
  );
}
