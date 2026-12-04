"use client";

// The bell in the sidebar: your alerts (Today › Alerts), with how many are new. Red when one is urgent.

import Link from "next/link";
import { useStore } from "@/lib/store";
import { useMyAlerts } from "@/lib/alerts-seen";
import { useAlertChime } from "@/lib/alert-sound";
import { Icon } from "./Icon";

export function AlertBell({ onNavigate }: { onNavigate: () => void }) {
  const { state } = useStore();
  const { alerts, seen, fresh } = useMyAlerts(state);
  useAlertChime(state.org.id, alerts);
  const urgent = alerts.some((a) => a.urgent && a.at > seen);
  const label = fresh ? `Alerts: ${fresh} new${urgent ? ", one is urgent" : ""}` : "Alerts";
  return (
    <Link href="/today/alerts" className="side-toggle side-bell" onClick={onNavigate} aria-label={label} title={label}>
      <Icon name="bell" size={18} />
      {fresh ? <span className={`n ${urgent ? "urgent" : ""}`} aria-hidden>{fresh > 99 ? "99+" : fresh}</span> : null}
    </Link>
  );
}
