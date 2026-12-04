import type { Agency, AppState, Person } from "./types";
import { profileOf } from "./company-profile";
import type { ReferralContext } from "./referral-scripts";

/** The first saved caseworker at an agency, if there is one. */
export function caseworkerFor(s: AppState, agency?: Agency): Person | undefined {
  return agency ? s.people.find((p) => p.roles.includes("caseworker") && p.agencyId === agency.id) : undefined;
}

/** The home to point a script at: the first house with an open bed, then the first running house. */
export function referralProperty(s: AppState): string {
  const withOpen = s.houses.find((h) => h.rooms.some((r) => r.beds.some((b) => b.status === "open")));
  const running = withOpen ?? s.houses.find((h) => h.status === "open" || h.status === "full") ?? s.houses[0];
  return running?.address ?? "";
}

export function referralContext(s: AppState, agency?: Agency, contact?: Person): ReferralContext {
  const profile = profileOf(s);
  let openBeds = 0, openShared = 0, openPrivate = 0;
  for (const house of s.houses) {
    for (const room of house.rooms) {
      const open = room.beds.filter((b) => b.status === "open").length;
      if (!open) continue;
      openBeds += open;
      if (room.beds.length > 1) openShared += open;
      else openPrivate += open;
    }
  }
  return {
    orgName: profile.displayName,
    ownerName: profile.signerName || s.org.ownerName,
    city: profile.city || s.org.city,
    phone: profile.phone || "",
    email: profile.email || "",
    agencyName: agency?.name,
    contactName: contact?.name,
    area: agency?.area || profile.city || s.org.city,
    property: referralProperty(s),
    date: new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }),
    openBeds,
    openShared,
    openPrivate,
  };
}

/** A mailto/Message-center-safe body with the placeholders filled from the records. */
export function messageHref(script: { channel: "email" | "text"; subject?: string; body?: string }, personId: string, text: { subject?: string; body: string }): string {
  const q = new URLSearchParams({ p: personId, channel: script.channel });
  if (text.subject) q.set("subject", text.subject);
  q.set("body", text.body);
  return `/inbox?${q.toString()}`;
}
