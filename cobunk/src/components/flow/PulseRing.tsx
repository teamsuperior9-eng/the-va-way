// A ring that fills as the day's work gets done. Motion only when the count changes.

export function PulseRing({ done, total, label, size = 112, dark = false }: { done: number; total: number; label: string; size?: number; dark?: boolean }) {
  const r = 42;
  const c = 2 * Math.PI * r;
  const part = total ? Math.min(1, done / total) : 0;
  return (
    <div className="flex flex-col items-center gap-1" role="img" aria-label={`${label}: ${done} of ${total}`}>
      <div className="relative" style={{ width: size, height: size }}>
        <svg viewBox="0 0 100 100" width={size} height={size} className="-rotate-90">
          <circle cx="50" cy="50" r={r} fill="none" stroke={dark ? "rgba(255,255,255,.14)" : "#e4ece9"} strokeWidth="9" />
          <circle cx="50" cy="50" r={r} fill="none" stroke={part >= 1 ? "#4fd1a1" : "#ffd45e"} strokeWidth="9" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - part)} className="motion-safe:transition-[stroke-dashoffset] motion-safe:duration-700" />
        </svg>
        <span className="absolute inset-0 flex items-center justify-center">
          <b className={`text-[26px] leading-none ${dark ? "text-white" : ""}`}>{done}<span className={`text-[15px] ${dark ? "text-[#8fb3b0]" : "faint"}`}>/{total}</span></b>
        </span>
      </div>
      <span className={`text-[12px] font-bold ${dark ? "text-[#bcd2cf]" : "muted"}`}>{label}</span>
    </div>
  );
}
