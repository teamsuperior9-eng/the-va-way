"use client";

import { useStore } from "@/lib/store";
import { dailyGoalOf, setDailyGoal } from "@/lib/leads";

// 0 is no limit. The steps get bigger as the goal grows.
const STEPS = [0, 10, 20, 30, 40, 50, 75, 100, 150, 200, 300, 500];

/** Your daily goal for owners reached, changed in place: no limit, or a number of owners a day. */
export function GoalPicker({ dark = false }: { dark?: boolean }) {
  const { state, act } = useStore();
  const goal = dailyGoalOf(state);
  const lower = [...STEPS].reverse().find((n) => n < goal) ?? 0;
  const higher = STEPS.find((n) => n > goal);
  return (
    <div className={`hn-goal${dark ? " dark" : ""}`} role="group" aria-label="Daily goal">
      <span>Daily goal</span>
      <button type="button" aria-label="Lower the daily goal" disabled={!goal} onClick={() => act((s) => setDailyGoal(s, lower))}>−</button>
      <b aria-live="polite">{goal ? `${goal} owners` : "No limit"}</b>
      <button type="button" aria-label="Raise the daily goal" disabled={higher === undefined} onClick={() => act((s) => setDailyGoal(s, higher ?? goal))}>+</button>
    </div>
  );
}
