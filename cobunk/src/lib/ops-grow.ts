// Stage 4 changes: campaigns, the Facebook finder and the Grow plan.
// Pure functions like the rest of ops: take the state, return a new one. Nothing is sent from here:
// a "send" records what you sent yourself after CoBunk copied it.

import type { AppState, Audience, Campaign, CampaignStep, Enrollment, FbPost, FinderSearch, GrowInputs, OutreachSettings } from "./types";
import { activity, addDays, addLead, dayString, task, uid } from "./ops";
import { logMessage } from "./ops-run";
import { audienceOf, blockedFor, dueSends, emailFooter, postDraft, readPost } from "./grow";
import { SITE_LABEL, readListingText, siteOf, type ListingRead } from "../../functions/src/listing-read";

const today = (now: string) => dayString(new Date(now));

// ---------- campaigns ----------

/** Starting steps for a new sequence, by audience. Every one can be edited. */
export function starterSteps(a: Audience): CampaignStep[] {
  const st = (day: number, kind: CampaignStep["kind"], body: string, subject?: string): CampaignStep => ({ id: uid("st"), day, kind, body, subject });
  if (a === "landlords")
    return [
      st(0, "email", "Thanks for talking with me today, {first name}. Here's how our company lease works: we lease the whole house for 12 or 24 months, pay rent on time every month, and handle cleaning and small repairs.", "Your house on {street}: next steps"),
      st(2, "email", "Quick follow-up, {first name}: we pay on time every month and take care of the house. Would a 15-minute walk-through work this week?", "Following up on {street}"),
      st(5, "task", "Call {first name} back about {street}."),
      st(8, "email", "Last note from me, {first name}. If the timing isn't right, do you have another property coming up? I'd be glad to hear about it.", "One last note"),
    ];
  if (a === "caseworkers")
    return [
      st(0, "email", "Hi {first name}, I'm {my name} with {company}. We run furnished shared homes with house rules and a house manager, and we have {open beds} beds open now. Can I send you our one-page sheet?", "Furnished rooms for your clients"),
      st(4, "email", "Hi {first name}, following up: we can usually move a client in within a week of an approved application. Who's the best person to send referrals to?", "Following up: open beds"),
      st(9, "task", "Call {first name} about referrals."),
    ];
  if (a === "applicants")
    return [
      st(0, "email", "Hi {first name}, to keep your spot on the waitlist please send a photo ID and proof of income (pay stubs, a benefits letter or an award letter all count the same).", "Your application: two documents"),
      st(3, "email", "Hi {first name}, just a reminder about your ID and proof of income. Reply here with any questions.", "Reminder: your documents"),
    ];
  return [st(0, "email", "Hi {first name}, a quick note from {company}: ", "News from your house")];
}

export function addCampaign(s: AppState, c: { name: string; audience: Audience; steps?: CampaignStep[] }, now: string): { state: AppState; campaignId: string } {
  const camp: Campaign = { id: uid("camp"), orgId: s.org.id, name: c.name, audience: c.audience, status: "draft", steps: c.steps ?? starterSteps(c.audience), createdAt: now };
  return { state: { ...s, campaigns: [...s.campaigns, camp] }, campaignId: camp.id };
}

export function updateCampaign(s: AppState, id: string, patch: Partial<Campaign>): AppState {
  return { ...s, campaigns: s.campaigns.map((c) => (c.id === id ? { ...c, ...patch, steps: (patch.steps ?? c.steps).slice().sort((a, b) => a.day - b.day) } : c)) };
}

/** Removes a draft, or a campaign nobody has been added to. */
export function removeCampaign(s: AppState, id: string): AppState {
  if (s.enrollments.some((e) => e.campaignId === id)) return s;
  return { ...s, campaigns: s.campaigns.filter((c) => c.id !== id) };
}

/** Adds people to a sequence. Skips anyone already in it, unsubscribed, or not in its audience. */
export function enroll(s: AppState, campaignId: string, personIds: string[], now: string): { state: AppState; added: number; skipped: number } {
  const c = s.campaigns.find((x) => x.id === campaignId);
  if (!c || !c.steps.length) return { state: s, added: 0, skipped: personIds.length };
  const on = today(now);
  const add: Enrollment[] = [];
  for (const pid of personIds) {
    const p = s.people.find((x) => x.id === pid);
    const already = s.enrollments.some((e) => e.campaignId === campaignId && e.personId === pid && e.status === "active");
    if (!p || already || p.unsubscribed || audienceOf(p) !== c.audience) continue;
    add.push({ id: uid("enr"), orgId: s.org.id, campaignId, personId: pid, startedOn: on, step: 0, nextOn: addDays(on, c.steps[0].day), status: "active", sent: 0, createdAt: now });
  }
  return { state: { ...s, enrollments: [...s.enrollments, ...add] }, added: add.length, skipped: personIds.length - add.length };
}

/** Moves an enrollment to its next step (or done). */
export function advance(s: AppState, e: Enrollment, sent: boolean, now: string): AppState {
  const c = s.campaigns.find((x) => x.id === e.campaignId);
  const next = e.step + 1;
  const done = !c || next >= c.steps.length;
  const on = today(now);
  const due = done ? undefined : addDays(e.startedOn, c!.steps[next].day);
  const upd: Enrollment = { ...e, step: next, sent: e.sent + (sent ? 1 : 0), status: done ? "done" : "active", nextOn: due && due < on ? on : due };
  return { ...s, enrollments: s.enrollments.map((x) => (x.id === e.id ? upd : x)) };
}

/** Records a due step: an email or text you sent yourself after CoBunk copied it, or a call task for the team. */
export function sendStep(s: AppState, enrollmentId: string, now: string): AppState {
  const d = dueSends(s, today(now)).find((x) => x.e.id === enrollmentId);
  if (!d) return s;
  if (d.step.kind === "task") {
    const h = s.houses.find((x) => x.ownerId === d.p.id);
    const state = task(s, { title: d.body, owner: "VA", due: today(now), houseId: h?.id, fromWorkflow: `Campaign · ${d.c.name}`, cal: "tour" }, now);
    return advance(state, d.e, false, now);
  }
  if (d.blocked) return s;
  const state = logMessage(s, { personId: d.p.id, channel: d.step.kind, dir: "out", at: now, subject: d.subject, body: d.body, via: "copied", campaignId: d.c.id });
  return advance(state, d.e, true, now);
}

/** Moves past a step without sending it (no email on file, no text consent, or you'd rather not). */
export function skipStep(s: AppState, enrollmentId: string, now: string): AppState {
  const e = s.enrollments.find((x) => x.id === enrollmentId);
  return e && e.status === "active" ? advance(s, e, false, now) : s;
}

export function stopEnrollment(s: AppState, enrollmentId: string): AppState {
  return { ...s, enrollments: s.enrollments.map((e) => (e.id === enrollmentId && e.status === "active" ? { ...e, status: "stopped", nextOn: undefined } : e)) };
}

/** They replied: every sequence they're in stops. Called when an inbound message is logged. */
export function stopOnReply(s: AppState, personId: string): AppState {
  if (!s.enrollments.some((e) => e.personId === personId && e.status === "active")) return s;
  return { ...s, enrollments: s.enrollments.map((e) => (e.personId === personId && e.status === "active" ? { ...e, status: "replied", nextOn: undefined } : e)) };
}

/** They asked for no more campaign email. Stops every sequence and keeps them out of new ones. */
export function setUnsubscribed(s: AppState, personId: string, off: boolean, now: string): AppState {
  const p = s.people.find((x) => x.id === personId);
  if (!p) return s;
  let state: AppState = { ...s, people: s.people.map((x) => (x.id === personId ? { ...x, unsubscribed: off } : x)) };
  if (off) {
    state = { ...state, enrollments: state.enrollments.map((e) => (e.personId === personId && e.status === "active" ? { ...e, status: "unsubscribed", nextOn: undefined } : e)) };
    state = activity(state, { at: now, kind: "note", text: `${p.name} unsubscribed from campaign email.`, personId });
  }
  return state;
}

/** A one-time email to everyone in an audience who can get one. Returns who it was logged for. */
export function announce(s: AppState, a: { audience: Audience; subject: string; body: string; personIds: string[] }, now: string): { state: AppState; count: number } {
  let state = s;
  let count = 0;
  for (const pid of a.personIds) {
    const p = s.people.find((x) => x.id === pid);
    if (!p || blockedFor(p, "email") || audienceOf(p) !== a.audience) continue;
    state = logMessage(state, { personId: p.id, channel: "email", dir: "out", at: now, subject: a.subject, body: a.body + emailFooter(s), via: "copied", campaignId: "announcement" });
    count += 1;
  }
  return { state, count };
}

export function updateOutreach(s: AppState, patch: Partial<OutreachSettings>): AppState {
  return { ...s, settings: { ...s.settings, outreach: { ...s.settings.outreach, ...patch } } };
}

// ---------- Facebook finder ----------

export function addPost(s: AppState, p: Omit<FbPost, "id" | "orgId" | "status" | "draft">): { state: AppState; postId: string; duplicate: boolean } {
  const dup = p.url ? s.posts.find((x) => x.url && x.url === p.url) : undefined;
  if (dup) return { state: s, postId: dup.id, duplicate: true };
  const post: FbPost = { ...p, id: uid("post"), orgId: s.org.id, status: p.who === "not_house" ? "skipped" : "new", draft: p.who === "not_house" ? undefined : postDraft(s, p) };
  return { state: { ...s, posts: [post, ...s.posts] }, postId: post.id, duplicate: false };
}

/** A pasted post: reads the details out of the text first. */
export function addPastedPost(s: AppState, input: { text: string; url?: string; author: string; where: string; area?: string; title?: string }, now: string) {
  const r = readPost(input.text);
  return addPost(s, { url: input.url || undefined, where: input.where || "Facebook", area: input.area || undefined, foundOn: today(now), title: input.title?.trim() || (r.bedrooms ? `${r.bedrooms} bed house` : "House for rent"), text: input.text.trim(), author: input.author.trim() || "Owner", ...r });
}

/** The same address however it's typed ("2005 Arborside Drive" and "2005 arborside dr."). */
const addressKey = (a: string) => a.toLowerCase().replace(/[.,#]/g, " ").replace(/\bstreet\b/g, "st").replace(/\bavenue\b/g, "ave").replace(/\bdrive\b/g, "dr").replace(/\broad\b/g, "rd").replace(/\blane\b/g, "ln").replace(/\bcourt\b/g, "ct").replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();
const sameAddr = (a?: string, b?: string) => !!a && !!b && addressKey(a) === addressKey(b);

/**
 * A listing pasted from any site (Zillow, Craigslist, Facebook, HotPads…): what the reader found
 * (`read`: the instant reader's or the AI's), filed with the Facebook posts as a New find with a
 * first message drafted. Once per link and once per address: a house already in Leads comes back
 * as `leadId` instead.
 */
export function addPastedListing(s: AppState, input: { text: string; url?: string; read?: ListingRead; author?: string; where?: string; title?: string }, now: string): { state: AppState; postId: string; duplicate: boolean; leadId?: string } {
  const url = input.url?.trim() || undefined;
  const r = input.read ?? readListingText(input.text, url);
  const site = siteOf(url) ?? r.site;
  if (r.address) {
    const dupPost = s.posts.find((p) => sameAddr(p.address, r.address) && (!p.city || !r.city || p.city.toLowerCase() === r.city.toLowerCase()));
    if (dupPost) return { state: s, postId: dupPost.id, duplicate: true, leadId: dupPost.leadId };
    const house = s.houses.find((h) => sameAddr(h.address, r.address) && (!h.city || !r.city || h.city.toLowerCase() === r.city.toLowerCase()));
    const lead = house && s.leads.find((l) => l.houseId === house.id);
    if (lead) return { state: s, postId: "", duplicate: true, leadId: lead.id };
  }
  const type = r.propertyType?.toLowerCase() ?? "house";
  const title = input.title?.trim() || (r.address ? `${r.address}${r.bedrooms ? ` · ${r.bedrooms} bed ${type}` : ""}` : r.bedrooms ? `${r.bedrooms} bed ${type}` : `${r.propertyType ?? "House"} for rent`);
  const author = input.author?.trim() || r.posterName || (r.who === "agent" ? "Agent or office" : "Owner");
  return addPost(s, {
    url, where: input.where?.trim() || SITE_LABEL[site], area: r.city || undefined, foundOn: today(now), title, text: input.text.trim(), author,
    who: r.who, bedrooms: r.bedrooms, bathrooms: r.bathrooms, rent: r.rent, phone: r.phone, email: r.email,
    site, address: r.address, city: r.city, state: r.state, zip: r.zip, sqft: r.sqft, propertyType: r.propertyType, whoFrom: r.whoFrom,
  });
}

export function updatePost(s: AppState, id: string, patch: Partial<FbPost>): AppState {
  return { ...s, posts: s.posts.map((p) => (p.id === id ? { ...p, ...patch } : p)) };
}

/** Saves the owner and house to Leads (once: seeing the post again adds nothing new). */
export function savePost(s: AppState, id: string, input: { address: string; ownerName?: string; phone?: string; email?: string }, now: string): AppState {
  const p = s.posts.find((x) => x.id === id);
  if (!p || p.leadId) return s;
  // A listing from another site is a "listing" lead; its link stays on the house (House.listingUrl).
  const source = p.site && p.site !== "facebook" ? "listing" : "facebook";
  const r = addLead(s, { address: input.address, city: p.city || s.org.city, bedrooms: p.bedrooms ?? 3, askingRent: p.rent, source, listingUrl: p.url, ownerName: input.ownerName || p.author, phone: input.phone || p.phone, email: input.email || p.email, textOk: false }, now);
  let state = r.state;
  const lead = state.leads.find((l) => l.id === r.leadId);
  if (lead && (p.state || p.zip || p.bathrooms)) {
    state = { ...state, houses: state.houses.map((h) => (h.id === lead.houseId ? { ...h, state: h.state ?? p.state, zip: h.zip ?? p.zip, bathrooms: h.bathrooms ?? p.bathrooms, listingUrl: h.listingUrl ?? p.url } : h)) };
  }
  return updatePost(state, id, { leadId: r.leadId, status: p.status === "messaged" ? "messaged" : "saved" });
}

/** "Facebook", "Zillow", "Craigslist"… where a post or listing came from. */
export const postSite = (p: Pick<FbPost, "site">) => SITE_LABEL[p.site ?? "facebook"];

/** You sent the first message yourself on Facebook. */
export function markPostMessaged(s: AppState, id: string, now: string): AppState {
  const p = s.posts.find((x) => x.id === id);
  if (!p) return s;
  const lead = s.leads.find((l) => l.id === p.leadId);
  const state = updatePost(s, id, { status: "messaged" });
  return activity(state, { at: now, kind: "note", text: `Messaged ${p.author} on ${postSite(p)} about "${p.title}" (you sent it).`, personId: lead?.personId, houseId: lead?.houseId });
}

export function addSearch(s: AppState, f: Omit<FinderSearch, "id" | "on">): AppState {
  return { ...s, settings: { ...s.settings, finder: [...s.settings.finder, { ...f, id: uid("fs"), on: true }] } };
}

export function updateSearch(s: AppState, id: string, patch: Partial<FinderSearch>): AppState {
  return { ...s, settings: { ...s.settings, finder: s.settings.finder.map((f) => (f.id === id ? { ...f, ...patch } : f)) } };
}

export function removeSearch(s: AppState, id: string): AppState {
  return { ...s, settings: { ...s.settings, finder: s.settings.finder.filter((f) => f.id !== id) } };
}

// ---------- grow plan ----------

export function saveGrow(s: AppState, g: GrowInputs, now: string): AppState {
  return { ...s, settings: { ...s.settings, grow: { ...g, savedOn: today(now) } } };
}
