// Line icons for the caseworkers page: plain stroked SVG on a 24px grid, drawn in currentColor.
// Decorative only (aria-hidden): the words next to each icon carry the meaning.

const PATHS = {
  message: "M4 5h16v11H9l-5 4z M8 9.5h8 M8 12.5h5",
  key: "M8 12a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M10.8 13.2l8.7-8.7 M16.5 7.5l2.5 2.5 M14 10l2 2",
  calendar: "M4 6h16v14H4z M4 10.5h16 M8.5 3.5v4 M15.5 3.5v4 M8 14h3 M13 14h3 M8 17h3",
  phone:
    "M6.5 4h3l1.6 4.2-2.1 1.3a10.5 10.5 0 0 0 5.5 5.5l1.3-2.1L20 14.5v3a2 2 0 0 1-2.2 2A15.5 15.5 0 0 1 4.5 6.2 2 2 0 0 1 6.5 4z",
  sms: "M4 5h16v11H9l-5 4z M8.5 10.5h.01 M12 10.5h.01 M15.5 10.5h.01",
  mail: "M3.5 6h17v12h-17z M3.5 7l8.5 6.5L20.5 7",
  clock: "M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z M12 7.5V12l3 2",
  check: "M5 12.5l4.5 4.5L19 7.5",
  x: "M6.5 6.5l11 11 M17.5 6.5l-11 11",
  doc: "M7 3.5h7l4.5 4.5v12.5H7z M14 3.5V8h4.5 M10 12.5h6 M10 16h6",
  users:
    "M9 4.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7z M3 20a6 6 0 0 1 12 0 M16 5.2a3 3 0 0 1 0 5.6 M17.5 14.2A5.5 5.5 0 0 1 21 20",
  home: "M4 11l8-7 8 7v9.5H4z M10 20.5V15h4v5.5",
  arrow: "M5 12h14 M13 6l6 6-6 6",
  coin: "M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z M14.8 9.3c-.4-1-1.5-1.6-2.8-1.6-1.6 0-2.8.8-2.8 2.1 0 2.9 5.8 1.4 5.8 4.3 0 1.3-1.2 2.2-3 2.2-1.4 0-2.6-.6-3-1.7 M12 6v1.7 M12 16.3V18",
  heart: "M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z",
} as const;

export type IconName = keyof typeof PATHS;

export default function Icon({ name, className = "h-5 w-5", strokeWidth = 1.8 }: { name: IconName; className?: string; strokeWidth?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
