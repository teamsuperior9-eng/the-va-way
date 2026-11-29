// A listing's main photo, saved from Zillow or Craigslist by the CoBunk helper, so Leads can show the
// real house. Only https links on the sites' own photo hosts are kept: anything else is dropped.

import type { AppState } from "./types";

const HOSTS = [/^(?:[a-z0-9-]+\.)*zillowstatic\.com$/, /^images\.craigslist\.org$/];

/** The photo link if it's https on Zillow's or Craigslist's photo hosts, else undefined. */
export function listingPhoto(raw: unknown): string | undefined {
  if (typeof raw !== "string" || raw.length > 600) return undefined;
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "https:" || u.username || u.password || u.port) return undefined;
    return HOSTS.some((h) => h.test(u.hostname.toLowerCase())) ? u.toString() : undefined;
  } catch {
    return undefined;
  }
}

/** Puts the photo on the lead's house and on the post, where they don't have one yet. */
export function withPhoto(s: AppState, at: { leadId?: string; postId?: string }, raw: unknown): AppState {
  const photo = listingPhoto(raw);
  if (!photo) return s;
  const houseId = at.leadId ? s.leads.find((l) => l.id === at.leadId)?.houseId : undefined;
  const houseNeeds = !!houseId && s.houses.some((h) => h.id === houseId && !h.photo);
  const postNeeds = !!at.postId && s.posts.some((p) => p.id === at.postId && !p.photo);
  if (!houseNeeds && !postNeeds) return s;
  return {
    ...s,
    houses: houseNeeds ? s.houses.map((h) => (h.id === houseId ? { ...h, photo } : h)) : s.houses,
    posts: postNeeds ? s.posts.map((p) => (p.id === at.postId ? { ...p, photo } : p)) : s.posts,
  };
}
