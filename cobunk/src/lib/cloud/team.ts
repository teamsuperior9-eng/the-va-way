// Team roles and what each one may do. The Firestore rules (firestore.rules) enforce the same limits.

export type TeamRole = "owner" | "va" | "manager" | "bookkeeper";

export const ROLES: { key: TeamRole; label: string; does: string }[] = [
  { key: "owner", label: "Owner", does: "Everything, including the team, settings and the company details" },
  { key: "va", label: "VA", does: "Leads, deals, placements, the inbox, campaigns and settings" },
  { key: "manager", label: "House manager", does: "Houses, rooms, upkeep, safety and move-ins" },
  { key: "bookkeeper", label: "Bookkeeper", does: "Rent, bills, deposits and loans" },
];

/** The task owner names used across the app ("Owner", "VA", "House manager", "Bookkeeper"). */
export const ROLE_LABEL: Record<TeamRole, string> = Object.fromEntries(ROLES.map((r) => [r.key, r.label])) as Record<TeamRole, string>;

export type Member = { uid: string; email: string; name: string; role: TeamRole; joinedAt: string };
export type Invite = { email: string; role: TeamRole; orgName: string; invitedBy: string; createdAt: string };
/** A company someone belongs to, as shown in the company switcher. */
export type Membership = { orgId: string; orgName: string; role: TeamRole };

export const canManageTeam = (r: TeamRole | undefined) => r === "owner";
export const canEditSettings = (r: TeamRole | undefined) => r === "owner" || r === "va";

export function normEmail(email: string) {
  return email.trim().toLowerCase();
}

export function validEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

/** A short, readable company id from its name, with a random tail so two companies never clash. */
export function newOrgId(name: string, rand: () => number = Math.random) {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 24) || "company";
  const tail = Array.from({ length: 6 }, () => "abcdefghjkmnpqrstuvwxyz23456789"[Math.floor(rand() * 31)]).join("");
  return `${slug}-${tail}`;
}

/** The invite message the owner copies and sends themselves. */
export function inviteMessage(i: { orgName: string; role: TeamRole; from: string; link: string; email: string }) {
  return `Hi, ${i.from} added you to ${i.orgName} on CoBunk as ${ROLE_LABEL[i.role]}.\n\nTo join, sign in at ${i.link} with this email address: ${i.email}\n\nIf you use a password, CoBunk will ask you to confirm your email first.`;
}
