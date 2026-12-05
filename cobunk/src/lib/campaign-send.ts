// Campaigns that send by themselves. A due email or text step in a campaign with "Sends by itself"
// on becomes a To send item, and the server sends it the way it sends a workflow's messages: from
// the company's mailbox or Twilio number, with the same last checks (opt-outs, nothing left to fill
// in, your own contact since, never twice). The rules here decide when a step may go:
//
// - inside the campaign sending hours (Campaigns › Sending safeguards), their time, and on weekdays
//   if that's on; texts also only 8 AM to 9 PM their time (the server checks that too)
// - within the daily limit
// - not while every automation is paused, or for 2 days after your own call or message to them
// - not an email without your mailing address in the footer
// - not the same email or text they already got in the last 14 days, from anywhere
// - new owners and cold leads, and contacts set to drafts only, get a draft a person sends
//
// Run ids are fixed (`camp~${enrollment}~${step}`), so the app and the server doing it at once
// write the same records.

import type { AppState, House, Person } from "./types";
import type { ToSend } from "./workflow-types";
import { dueSends, sentToday, type DueSend } from "./grow";
import { advance, sendStep } from "./ops-grow";
import { manualContact, pauseEnds } from "./automation-rules";
import { autoBlock, draftFlags, inProcess, automationSettings, sentByOther } from "./workflows";
import { dayString } from "./ops";
import { localMinutes, quietCheck, stateOfAddress, toE164, zonesFor } from "../../functions/src/sms";

const MANUAL_DAYS_MS = 2 * 86_400_000;

export const campaignSendId = (enrollmentId: string, step: number) => `camp~${enrollmentId}~${step}`;

const minutes = (hhmm: string) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

function houseOf(s: AppState, p: Person): House | undefined {
  return s.houses.find((h) => h.ownerId === p.id) ?? s.houses.find((h) => h.rooms.some((r) => r.beds.some((b) => b.memberId === p.id)));
}

/** Their time zones: the house's state, their mailing address and the area code, like texts. */
function zonesOf(s: AppState, p: Person): string[] {
  const h = houseOf(s, p);
  return zonesFor({ state: [h?.state, stateOfAddress(h?.ownerRecord?.mailing), stateOfAddress(p.mailingAddress)], phone: toE164(p.phone) }).zones;
}

/** Why a campaign message can't go to them right now because of the time, or null. */
export function campaignWindow(s: AppState, p: Person, channel: "email" | "text", now: string): string | null {
  const o = s.settings.outreach;
  const at = new Date(now);
  const zones = zonesOf(s, p);
  if (o.weekdaysOnly) {
    const weekend = zones.some((z) => /Sat|Sun/.test(new Intl.DateTimeFormat("en-US", { timeZone: z, weekday: "short" }).format(at)));
    if (weekend) return "Weekdays only. It goes Monday.";
  }
  const from = minutes(o.windowFrom) ?? 8 * 60;
  const to = minutes(o.windowTo) ?? 18 * 60;
  if (zones.some((z) => { const m = localMinutes(z, at); return m < from || m >= to; })) return `Sends between ${fmt(o.windowFrom)} and ${fmt(o.windowTo)} their time.`;
  if (channel === "text" && !quietCheck(at, zones).ok) return "Texts go 8 AM to 9 PM their time.";
  return null;
}

const fmt = (hhmm: string) => {
  const m = minutes(hhmm);
  if (m == null) return hhmm;
  const h = Math.floor(m / 60);
  return `${h % 12 || 12}${m % 60 ? `:${String(m % 60).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`;
};

export type AutoState = { kind: "goes" | "waits" | "draft" | "skip" | "hand"; why: string };

/**
 * What happens to a due step in a campaign that sends by itself, now: it goes, it waits (and why,
 * till when), it becomes a draft for a person, or it's skipped. `left`: sends left today.
 */
export function autoStateOf(s: AppState, d: DueSend, now: string, left: number): AutoState {
  if (!d.c.autoSend) return { kind: "hand", why: "You send this one." };
  if (d.step.kind === "task") return { kind: "goes", why: "A call task goes on Today." };
  if (d.blocked) return { kind: "hand", why: d.blocked };
  if (s.settings.automations?.paused) return { kind: "waits", why: "Every automation is paused." };
  const channel = d.step.kind;
  if (channel === "email" && !s.settings.outreach.mailingAddress.trim()) return { kind: "waits", why: "Add your mailing address in Sending safeguards first: every campaign email needs it." };
  if (left <= 0) return { kind: "waits", why: "Today's limit is reached. It goes tomorrow." };
  const mine = manualContact(s, d.p.id, new Date(Date.parse(now) - MANUAL_DAYS_MS).toISOString());
  if (mine && !mine.campaignId) return { kind: "waits", why: `You contacted them yourself. It goes after ${new Date(pauseEnds(mine)).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}.` };
  const win = campaignWindow(s, d.p, channel, now);
  if (win) return { kind: "waits", why: win };
  const id = campaignSendId(d.e.id, d.e.step);
  const other = sentByOther(s, d.p.id, channel, now, id, { subject: d.subject });
  if (other) return { kind: "skip", why: `They got the same ${channel} on ${new Date(other.at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}.` };
  const flags = draftFlags(`${d.subject ?? ""}\n${d.body}`, automationSettings(s));
  const first = d.p.name.split(" ")[0];
  const why = !inProcess(s, d.p, now) ? `${first} is new to you, so a person sends this one.`
    : autoBlock(d.p, channel) ?? (flags.length ? "The fair housing check flagged a word, so a person looks first." : null);
  if (why) return { kind: "draft", why };
  return { kind: "goes", why: channel === "email" ? "Goes by itself from your email." : "Goes by itself by text." };
}

/**
 * Turns due steps in campaigns that send by themselves into To send items (or call tasks), and moves
 * each contact to their next step. Returns `s` itself when nothing changed.
 */
export function queueCampaigns(s: AppState, now: string): AppState {
  if (!s.campaigns.some((c) => c.autoSend && c.status === "running")) return s;
  const today = dayString(new Date(now));
  let state = s;
  let left = s.settings.outreach.dailyLimit - sentToday(s, today);
  for (const d of dueSends(s, today)) {
    if (!d.c.autoSend) continue;
    const a = autoStateOf(state, d, now, left);
    if (a.kind === "hand" || a.kind === "waits") continue;
    if (d.step.kind === "task") { state = sendStep(state, d.e.id, now); continue; }
    const e = state.enrollments.find((x) => x.id === d.e.id);
    if (!e || e.step !== d.e.step) continue;
    if (a.kind === "skip") { state = advance(state, e, false, now); continue; }
    const id = campaignSendId(e.id, e.step);
    if (!state.toSend.some((t) => t.id === id)) {
      const channel = d.step.kind;
      const item: ToSend = {
        id, orgId: s.org.id, personId: d.p.id, ...(houseOf(state, d.p) ? { houseId: houseOf(state, d.p)!.id } : {}),
        channel, ...(d.subject ? { subject: d.subject } : {}), body: d.body, campaignId: d.c.id, enrollmentId: e.id,
        flags: draftFlags(`${d.subject ?? ""}\n${d.body}`, automationSettings(state)),
        ...(a.kind === "goes" ? { auto: true, status: "queued" as const } : { status: "waiting" as const, note: a.why }),
        createdAt: now,
      };
      state = { ...state, toSend: [item, ...state.toSend] };
      if (a.kind === "goes") left--;
    }
    state = advance(state, e, a.kind === "goes", now);
  }
  return state;
}

/** Whether queueCampaigns has anything to do now: cheap enough to ask every minute. */
export function campaignsDue(s: AppState, now: string): boolean {
  return queueCampaigns(s, now) !== s;
}

/** Where a To send item came from, by name: its workflow, or its campaign. */
export function sourceOf(s: Pick<AppState, "workflows" | "campaigns">, t: Pick<ToSend, "workflowId" | "campaignId">): { id: string; name: string } | undefined {
  const w = t.workflowId ? s.workflows.find((x) => x.id === t.workflowId) : undefined;
  if (w) return w;
  const c = t.campaignId ? s.campaigns.find((x) => x.id === t.campaignId) : undefined;
  return c ? { id: c.id, name: `Campaign “${c.name}”` } : undefined;
}
