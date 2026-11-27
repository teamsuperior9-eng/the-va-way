// Shared pieces of every guided workspace (deals, launches, placements):
// each step lists what it needs, where each answer comes from, and whether it's there yet.

export type NeedSource = "record" | "needed" | "calculated";
export type Need = { label: string; source: NeedSource; value?: string; ok: boolean };

export type FlowStep<C> = {
  key: string;
  title: string;
  owner: "Owner" | "VA" | "House manager";
  what: string;
  automatic: string[];
  /** Page that holds the detail for this step, when there is one. */
  link?: { href: (c: C) => string; label: string };
  needs: (c: C) => Need[];
};

export const has = (v?: string | number | null) => v !== undefined && v !== null && String(v).trim() !== "" && v !== 0;

/** First step that isn't finished yet. */
export function firstOpen(completed: number[], total: number) {
  for (let i = 0; i < total; i++) if (!completed.includes(i)) return i;
  return total - 1;
}
