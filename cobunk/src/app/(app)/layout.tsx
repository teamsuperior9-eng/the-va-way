import "../globals.css";
import "leaflet/dist/leaflet.css";
import { AuthProvider } from "@/lib/cloud/auth";
import { StoreProvider } from "@/lib/store";
import { MailProvider } from "@/lib/mail";
import { AppShell } from "@/components/AppShell";
import { ZillowInbox } from "@/components/zillow/ZillowInbox";
import "@/components/zillow/zillow.css";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <StoreProvider>
        <MailProvider>
          <AppShell>{children}</AppShell>
          <ZillowInbox />
        </MailProvider>
      </StoreProvider>
    </AuthProvider>
  );
}
