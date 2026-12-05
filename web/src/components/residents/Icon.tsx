// Line icons for the residents page: one stroke weight, drawn on a 24px grid, colored by the text around them.
// Decorative only (aria-hidden): every icon sits next to words that say the same thing.

const PATHS = {
  bed: "M3 18v-7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v7M3 15h18M3 18v2M21 18v2M6 9V6.5A1.5 1.5 0 0 1 7.5 5h3A1.5 1.5 0 0 1 12 6.5V9",
  bolt: "M13 2 4 14h7l-1 8 9-12h-7l1-8Z",
  home: "M3 11 12 4l9 7M5 9.5V20h14V9.5M10 20v-5h4v5",
  lock: "M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3M12 15v2",
  wash: "M5 3h14v18H5zM5 7h14M8 5h.01M11 5h.01M12 10a4 4 0 1 1 0 8 4 4 0 0 1 0-8Z",
  calendar: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M9 14h2v2H9z",
  clock: "M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18ZM12 7v5l3 2",
  key: "M14.5 3a6.5 6.5 0 1 1-5.8 9.4L3 18v3h3v-2h2v-2h2l1.6-1.6A6.5 6.5 0 0 1 14.5 3ZM16 7.5h.01",
  tag: "M3 3h8l10 10-8 8L3 11V3ZM7.5 7.5h.01",
  moon: "M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z",
  door: "M6 21V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17M3 21h18M14 12h.01",
  broom: "M14 3 9.5 10.5M7 10l6 3.5-2.5 6.5c-2 .5-5-1-6.5-3l3-7ZM6.5 17l1.5-2.5M9 18.5l1-2.5",
  wrench: "M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4 2.6-2.6Z",
  out: "M10 4H5v16h5M14 8l4 4-4 4M18 12H9",
  phone: "M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A17 17 0 0 1 3 5a2 2 0 0 1 2-2Z",
  chat: "M4 5h16v11H9l-5 4V5Z",
  mail: "M3 5h18v14H3zM3 6l9 7 9-7",
  form: "M6 3h9l3 3v15H6zM9 9h6M9 13h6M9 17h4",
  eye: "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12ZM12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6Z",
  check: "M5 12.5 10 17 19 7",
  cross: "M6 6l12 12M18 6 6 18",
  no: "M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18ZM5.6 5.6l12.8 12.8",
  card: "M3 6h18v12H3zM3 10h18M7 15h4",
} as const;

export type IconName = keyof typeof PATHS;

export default function Icon({ name, className = "h-6 w-6" }: { name: IconName; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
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
