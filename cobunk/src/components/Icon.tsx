import type { ModuleKey } from "@/lib/arch";

// Simple line icons, 20px, drawn with the text color.
const PATHS: Record<ModuleKey | "menu" | "close" | "check" | "arrow" | "phone" | "plus" | "search" | "fold", string> = {
  home: "M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1z",
  inbox: "M4 13h4l1.5 3h5L16 13h4M5 5h14l1 8v6a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-6z",
  calendar: "M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM4 10h16M8 3v5M16 3v5",
  leads: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4M8 12l2-2 2 1.5 2-3",
  deal: "M4 12l4-4 4 3 4-5 4 4M4 19h16M8 15v4M12 13v6M16 15v4",
  launch: "M12 3c3 2 5 5.5 5 9.5L15 16H9l-2-3.5C7 8.5 9 5 12 3zM9 16l-2 4 3-1.5M15 16l2 4-3-1.5M12 10.5v.01",
  rooms: "M4 5h7v6H4zM13 5h7v6h-7zM4 13h7v6H4zM13 13h7v6h-7z",
  placement: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M16 11l2 2 4-4",
  partners: "M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM16 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2 20c0-3 2.7-5.5 6-5.5s6 2.5 6 5.5M14 14.6c.6-.1 1.3-.1 2-.1 3.3 0 6 2.5 6 5.5",
  house: "M3 11 12 4l9 7M5 9.5V20h14V9.5M10 20v-5h4v5",
  money: "M12 3v18M16.5 7.5C16 6 14.3 5 12 5c-2.8 0-4.5 1.4-4.5 3.2 0 4.3 9 2.2 9 6.6 0 1.9-1.9 3.2-4.5 3.2-2.4 0-4.2-1-4.8-2.7",
  upkeep: "M14.5 5.5a4 4 0 0 0-5.3 5.2L4 16l4 4 5.3-5.2a4 4 0 0 0 5.2-5.3l-2.6 2.6-2.7-.7-.7-2.7z",
  people: "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4.4 3.6-7 8-7s8 2.6 8 7",
  documents: "M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM14 3v5h5M9 13h6M9 17h6",
  automations: "M6 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM18 16a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM8 6h6a4 4 0 0 1 0 8h-4a4 4 0 0 0 0 8h6",
  houseAuto: "M6 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM18 16a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM8 6h6a4 4 0 0 1 0 8h-4a4 4 0 0 0 0 8h6",
  memberAuto: "M6 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM18 16a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM8 6h6a4 4 0 0 1 0 8h-4a4 4 0 0 0 0 8h6",
  applicantAuto: "M6 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM18 16a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM8 6h6a4 4 0 0 1 0 8h-4a4 4 0 0 0 0 8h6",
  campaigns: "M4 10v4l3 .5L9 20h2l-1-5.2 9 3.2V6L7 9.5zM19 9.5v5",
  scale: "M4 20 10 14l4 4 6-9M14 9h6v6",
  settings: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 13.5l1.6 1.2-2 3.4-1.9-.8a7 7 0 0 1-2 1.2L14.8 21h-4l-.3-2.1a7 7 0 0 1-2-1.2l-1.9.8-2-3.4 1.6-1.2a7 7 0 0 1 0-2.4L4.6 10l2-3.4 1.9.8a7 7 0 0 1 2-1.2L10.8 3h4l.3 2.1a7 7 0 0 1 2 1.2l1.9-.8 2 3.4-1.6 1.2a7 7 0 0 1 0 2.4z",
  menu: "M4 7h16M4 12h16M4 17h16",
  close: "M6 6l12 12M18 6 6 18",
  check: "M5 12.5l4.5 4.5L19 7.5",
  arrow: "M5 12h14M13 6l6 6-6 6",
  phone: "M6.5 3.5h3l1.5 4-2 1.5a11 11 0 0 0 6 6l1.5-2 4 1.5v3a2 2 0 0 1-2 2A16 16 0 0 1 4.5 5.5a2 2 0 0 1 2-2z",
  plus: "M12 5v14M5 12h14",
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4",
  // Fold the sidebar: a double chevron pointing left (turned around by CSS when it's folded).
  fold: "M12 6l-6 6 6 6M18 6l-6 6 6 6",
};

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 20, className, strokeWidth = 1.8 }: { name: IconName; size?: number; className?: string; strokeWidth?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

/**
 * The CoBunk mark: a roof over four windows. Three are lit (filled beds) and one is green (an open bed),
 * the whole product in one icon. `onDark` turns the roof white for dark grounds.
 */
export function Logo({ size = 34, onDark = false }: { size?: number; onDark?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true" className="shrink-0">
      <path d="M5 18 20 6l15 12" fill="none" stroke={onDark ? "#fff" : "#0B2229"} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="10" y="18" width="9" height="8" rx="1.6" fill="#FFD45E" />
      <rect x="21" y="18" width="9" height="8" rx="1.6" fill="#FFD45E" />
      <rect x="10" y="28" width="9" height="8" rx="1.6" fill="#FFD45E" />
      <rect x="21" y="28" width="9" height="8" rx="1.6" fill="#1FB47F" />
    </svg>
  );
}
