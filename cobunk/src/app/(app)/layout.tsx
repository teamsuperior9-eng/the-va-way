import "../globals.css";
import { AuthProvider } from "@/lib/cloud/auth";
import { StoreProvider } from "@/lib/store";
import { MailProvider } from "@/lib/mail";
import { AppShell } from "@/components/AppShell";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <StoreProvider>
        <MailProvider>
          <AppShell>{children}</AppShell>
        </MailProvider>
      </StoreProvider>
    </AuthProvider>
  );
}
