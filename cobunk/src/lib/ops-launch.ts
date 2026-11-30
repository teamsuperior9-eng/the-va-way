// Stage 2 state changes for launching houses and Members › Beds. Pure functions, like ops.ts.

import type { AppState, Bed, CalEvent, House, Launch } from "./types";
import { activity, addDays, dayString, task, uid, updateHouse } from "./ops";
import { LAUNCH_STEPS, launchCtx, roomPrice } from "./launch-steps";
import { defaultAd } from "./listing";
import { logSafety, openTurnover } from "./ops-run";
import { noteSkip } from "./step-skips";

export function updateLaunch(s: AppState, id: string, fn: (l: Launch) => Launch, now: string): AppState {
  return { ...s, launches: s.launches.map((l) => (l.id === id ? { ...fn(l), savedAt: now } : l)) };
}

export function addEvent(s: AppState, e: Omit<CalEvent, "id" | "orgId">): AppState {
  return { ...s, events: [...s.events, { ...e, id: uid("e"), orgId: s.org.id }] };
}
export function removeEvent(s: AppState, id: string): AppState {
  return { ...s, events: s.events.filter((e) => e.id !== id) };
}

/** Starts the guided launch for a house whose lease (or purchase) is signed. The lease step is already done. */
export function startLaunch(s: AppState, houseId: string, dealId: string | undefined, start: string, now: string): { state: AppState; launchId: string } {
  const live = s.launches.find((l) => l.houseId === houseId);
  if (live) return { state: s, launchId: live.id };
  const h = s.houses.find((x) => x.id === houseId);
  if (!h) throw new Error("House not found");
  const price = h.rooms[0]?.beds[0]?.price ?? 0;
  const l: Launch = {
    id: uid("ln"),
    orgId: s.org.id,
    houseId,
    dealId,
    step: 1,
    completed: [0],
    checks: {},
    fields: { openDate: addDays(start, 19), ad: defaultAd(h.address, price) },
    shots: {},
    status: "active",
    createdAt: now,
    savedAt: now,
  };
  let state: AppState = { ...s, launches: [...s.launches, l] };
  state = updateHouse(state, houseId, { launchId: l.id });
  state = task(state, { title: `${LAUNCH_STEPS[1].title} · ${h.address}`, owner: "Owner", due: addDays(now, 2), houseId, launchId: l.id, fromWorkflow: "Launch · Lease & permission", cal: "safe" }, now);
  return { state, launchId: l.id };
}

export function goToLaunchStep(s: AppState, id: string, step: number, now: string): AppState {
  return updateLaunch(s, id, (l) => ({ ...l, step: Math.max(0, Math.min(step, LAUNCH_STEPS.length - 1)) }), now);
}

export function missingForLaunch(s: AppState, id: string): string[] {
  const l = s.launches.find((x) => x.id === id);
  if (!l) return ["Launch not found"];
  const c = launchCtx(s, l);
  if (!c) return ["House record is missing"];
  const def = LAUNCH_STEPS[l.step];
  return def ? def.needs(c).filter((n) => !n.ok).map((n) => n.label) : [];
}

const bedsMap = (h: House, fn: (b: Bed) => Bed): House => ({ ...h, rooms: h.rooms.map((r) => ({ ...r, beds: r.beds.map(fn) })) });

export function completeLaunchStep(s: AppState, id: string, now: string, skipReason?: string): { state: AppState; missing: string[] } {
  const missing = missingForLaunch(s, id);
  // Unfinished items hold the step unless the person said why they're skipping them (step-skips.ts).
  if (missing.length && !skipReason?.trim()) return { state: s, missing };
  const l = s.launches.find((x) => x.id === id)!;
  const c = launchCtx(s, l)!;
  const h = c.h;
  const def = LAUNCH_STEPS[l.step];
  const last = l.step === LAUNCH_STEPS.length - 1;
  const wf = `Launch · ${def.title}`;
  const links = { houseId: h.id, launchId: l.id };
  const nextTitle = LAUNCH_STEPS[l.step + 1]?.title;
  const nextOwner = LAUNCH_STEPS[l.step + 1]?.owner;

  let state = updateLaunch(s, id, (x) => ({
    ...x,
    completed: x.completed.includes(x.step) ? x.completed : [...x.completed, x.step].sort((a, b) => a - b),
    step: last ? LAUNCH_STEPS.length : x.step + 1,
    status: last ? "open" : x.status,
    openedAt: last ? now : x.openedAt,
  }), now);
  state = activity(state, { at: now, kind: "step", text: `Launch: ${def.title} done for ${h.address}.`, ...links });
  if (missing.length) state = noteSkip(state, { flow: "launch", id, step: l.step, title: def.title, where: h.address, reason: skipReason!, missing, links }, now);

  switch (def.key) {
    case "rules":
      state = task(state, { title: `Renew the insurance (policy ${l.fields.policy}) · ${h.address}`, owner: "Owner", due: addDays(now, 335), ...links, fromWorkflow: wf, cal: "safe" }, now);
      break;
    case "utilities":
      state = task(state, { title: `Log the first utility bills · ${h.address}`, owner: "Bookkeeper", due: addDays(now, 30), ...links, fromWorkflow: wf, cal: "money" }, now);
      break;
    case "safety":
      state = addEvent(state, { date: addDays(now, 365), title: `Yearly safety check · ${h.address}`, kind: "safe", houseId: h.id });
      state = logSafety(state, h.id, ["smoke", "co", "extinguisher", "exits"], dayString(new Date(now)), now);
      break;
    case "listing":
      state = activity(state, { at: now, kind: "system", text: `Listing for ${h.address} passed the wording check. Beds show in the caseworker portal.`, ...links });
      break;
    case "open": {
      let matched = 0;
      state = { ...state, houses: state.houses.map((x) => (x.id === h.id ? bedsMap(x, (b) => (b.status === "setup" ? { ...b, status: "open" } : b)) : x)) };
      const beds = state.houses.find((x) => x.id === h.id)!.rooms.flatMap((r) => r.beds);
      state = updateHouse(state, h.id, { status: beds.some((b) => b.status !== "filled") ? "open" : "full" });
      for (const b of beds) {
        if (!b.matchedId) continue;
        matched += 1;
        const pl = state.placements.find((p) => p.personId === b.matchedId && p.status === "active");
        const cw = state.people.find((p) => p.id === pl?.caseworkerId);
        const who = state.people.find((p) => p.id === b.matchedId);
        if (cw) state = activity(state, { at: now, kind: "system", text: `${cw.name} was told ${who?.name ?? "their client"}'s bed at ${h.address} is open.`, personId: cw.id, placementId: pl?.id, houseId: h.id });
      }
      state = addEvent(state, { date: l.fields.openDate || dayString(new Date(now)), title: `Beds open · ${h.address}`, kind: "move", houseId: h.id });
      state = activity(state, { at: now, kind: "system", text: `${h.address} is open: ${beds.filter((b) => b.status === "open").length} beds on Members › Beds${matched ? `, ${matched} already matched` : ""}.`, ...links });
      break;
    }
  }
  if (!last && nextTitle) {
    state = task(state, { title: `${nextTitle} · ${h.address}`, owner: nextOwner ?? "House manager", due: addDays(now, 2), ...links, fromWorkflow: wf, cal: def.key === "poster" || def.key === "furnish" ? "move" : "care" }, now);
  }
  // Tasks made for the step just finished are done now.
  state = { ...state, tasks: state.tasks.map((t) => (t.launchId === id && !t.done && t.title.startsWith(`${def.title} · `) ? { ...t, done: true } : t)) };
  return { state, missing: [] };
}

/** The ad price follows the bed price unless someone changed the ad by hand. */
export function launchPrice(s: AppState, l: Launch) {
  const c = launchCtx(s, l);
  return c ? roomPrice(c) : 0;
}

// ---------- Members › Beds ----------

function editBed(s: AppState, houseId: string, bedId: string, fn: (b: Bed) => Bed): AppState {
  return { ...s, houses: s.houses.map((h) => (h.id === houseId ? bedsMap(h, (b) => (b.id === bedId ? fn(b) : b)) : h)) };
}

function refreshHouseStatus(s: AppState, houseId: string): AppState {
  const h = s.houses.find((x) => x.id === houseId);
  if (!h || (h.status !== "open" && h.status !== "full")) return s;
  const beds = h.rooms.flatMap((r) => r.beds);
  return updateHouse(s, houseId, { status: beds.length && beds.every((b) => b.status === "filled") ? "full" : "open" });
}

export function setLate(s: AppState, houseId: string, bedId: string, late: boolean, now: string): AppState {
  const h = s.houses.find((x) => x.id === houseId);
  const b = h?.rooms.flatMap((r) => r.beds).find((x) => x.id === bedId);
  if (!h || !b) return s;
  let state = editBed(s, houseId, bedId, (x) => ({ ...x, late }));
  const p = s.people.find((x) => x.id === b.memberId);
  state = activity(state, { at: now, kind: "note", text: late ? `Rent marked late for ${p?.name ?? "bed " + b.label} at ${h.address}.` : `Rent caught up for ${p?.name ?? "bed " + b.label} at ${h.address}.`, houseId, personId: p?.id });
  if (late) state = task(state, { title: `Remind ${p?.name ?? "the member"} about rent · ${h.address}`, owner: "Bookkeeper", due: dayString(new Date(now)), houseId, personId: p?.id, fromWorkflow: "Members › Beds", cal: "money" }, now);
  return state;
}

/** A member moves out: the bed turns over and gets a cleaning task. */
export function startTurnover(s: AppState, houseId: string, bedId: string, readyOn: string, now: string): AppState {
  const h = s.houses.find((x) => x.id === houseId);
  const b = h?.rooms.flatMap((r) => r.beds).find((x) => x.id === bedId);
  if (!h || !b || b.status !== "filled") return s;
  const p = s.people.find((x) => x.id === b.memberId);
  let state = editBed(s, houseId, bedId, (x) => ({ ...x, status: "turnover", memberId: undefined, late: false, readyOn }));
  if (p) state = { ...state, people: state.people.map((x) => (x.id === p.id ? { ...x, roles: x.roles.filter((r) => r !== "member"), notes: [x.notes, `Moved out of ${h.address} bed ${b.label}.`].filter(Boolean).join(" ") } : x)) };
  state = updateHouse(state, houseId, { status: "open" });
  state = activity(state, { at: now, kind: "system", text: `${p?.name ?? "A member"} moved out of ${h.address}, bed ${b.label}. Turnover until ${readyOn}.`, houseId, personId: p?.id });
  state = task(state, { title: `Turn over bed ${b.label}: clean, check, new photos · ${h.address}`, owner: "House manager", due: readyOn, houseId, fromWorkflow: "Members › Beds", cal: "care" }, now);
  return openTurnover(state, houseId, bedId, p?.id, readyOn, now);
}

export function bedReady(s: AppState, houseId: string, bedId: string, now: string): AppState {
  const h = s.houses.find((x) => x.id === houseId);
  const b = h?.rooms.flatMap((r) => r.beds).find((x) => x.id === bedId);
  if (!h || !b || b.status !== "turnover") return s;
  let state = editBed(s, houseId, bedId, (x) => ({ ...x, status: "open", readyOn: undefined }));
  state = refreshHouseStatus(state, houseId);
  // Reopening from Members › Beds finishes the turnover checklist too.
  const on = dayString(new Date(now));
  state = { ...state, turnovers: state.turnovers.map((t) => (t.status === "active" && t.houseId === houseId && t.bedId === bedId ? { ...t, status: "done", doneOn: on, checks: { ...t.checks, reopen: true } } : t)) };
  state = { ...state, tasks: state.tasks.map((t) => (!t.done && t.houseId === houseId && t.title.startsWith(`Turn over bed ${b.label}:`) ? { ...t, done: true } : t)) };
  return activity(state, { at: now, kind: "system", text: `Bed ${b.label} at ${h.address} is ready and open.`, houseId });
}
