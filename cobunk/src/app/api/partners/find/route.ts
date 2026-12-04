// Find partners (Referral network › Find partners): POST { where, state, radius, categories } and get back
// the places near there from public directories (server/partner-sources.ts). Nothing about the company or
// its people is sent anywhere: only the place and the kinds of places.
//
// The directories are public and free, so anyone can ask, but slowly: 20 searches an hour from one address,
// and the same search within 6 hours comes from memory.

import { findPlaces } from "@/server/partner-sources";
import { FINDER_CATEGORIES, findProblem, type FinderCategory, type FinderQuery, type FinderResult } from "@/lib/partner-finder";

export const runtime = "nodejs";
export const maxDuration = 90;

const HOUR = 3600_000;
const LIMIT = 20;
const seen = new Map<string, number[]>();
const kept = new Map<string, { at: number; result: FinderResult }>();

function ipOf(req: Request): string {
  return (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || req.headers.get("x-real-ip") || "local";
}

function readQuery(x: unknown): FinderQuery {
  const b = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  const cats = Array.isArray(b.categories) ? b.categories.filter((c): c is FinderCategory => typeof c === "string" && c in FINDER_CATEGORIES) : [];
  return {
    name: typeof b.name === "string" ? b.name.trim().slice(0, 100) : "",
    where: typeof b.where === "string" ? b.where.slice(0, 100) : "",
    state: typeof b.state === "string" ? b.state.toUpperCase().slice(0, 2) : "",
    radius: Number(b.radius),
    categories: Array.from(new Set(cats)),
  };
}

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Send the search as JSON." }, { status: 400 });
  }
  const q = readQuery(body);
  const problem = findProblem(q);
  if (problem) return Response.json({ error: problem }, { status: 400 });

  const key = JSON.stringify([q.name?.trim().toLowerCase() ?? "", q.where.trim().toLowerCase(), q.state, q.radius, [...q.categories].sort()]);
  const had = kept.get(key);
  if (had && Date.now() - had.at < 6 * HOUR) return Response.json(had.result);

  const ip = ipOf(req);
  const times = (seen.get(ip) ?? []).filter((t) => Date.now() - t < HOUR);
  if (times.length >= LIMIT) return Response.json({ error: "That's a lot of searches for one hour. Try again a little later." }, { status: 429 });
  seen.set(ip, [...times, Date.now()]);

  // "Last checked" in the searcher's own day (the server's clock is UTC); anything odd falls back to the server's.
  const server = new Date().toISOString().slice(0, 10);
  const asked = typeof (body as { today?: unknown }).today === "string" ? String((body as { today: string }).today) : "";
  const today = /^\d{4}-\d{2}-\d{2}$/.test(asked) && Math.abs(Date.parse(asked) - Date.parse(server)) <= 86_400_000 ? asked : server;
  try {
    const r = await findPlaces(q, today);
    if ("error" in r) return Response.json(r, { status: 404 });
    kept.set(key, { at: Date.now(), result: r });
    if (kept.size > 200) kept.delete(kept.keys().next().value!);
    return Response.json(r);
  } catch (e) {
    console.error("Find partners failed", String(e));
    return Response.json({ error: "The search didn't finish. Try again in a minute." }, { status: 502 });
  }
}
