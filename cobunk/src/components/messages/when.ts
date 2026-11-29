import { dayString } from "@/lib/ops";

/** A time the way a conversation list shows it: 3:05 PM, Yesterday, Tue, or Nov 20. */
export function when(iso: string, now = new Date()) {
  const d = new Date(iso);
  if (dayString(d) === dayString(now)) return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  const y = new Date(now);
  y.setDate(y.getDate() - 1);
  if (dayString(d) === dayString(y)) return "Yesterday";
  if ((now.getTime() - d.getTime()) / 86400000 < 6) return d.toLocaleDateString("en-US", { weekday: "short" });
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}
