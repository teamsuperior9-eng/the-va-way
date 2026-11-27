import "../globals.css";
import { AuthProvider } from "@/lib/cloud/auth";
import { StoreProvider } from "@/lib/store";
import { AppShell } from "@/components/AppShell";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <StoreProvider>
        <AppShell>{children}</AppShell>
      </StoreProvider>
    </AuthProvider>
  );
}
