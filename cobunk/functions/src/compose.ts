// What an email from CoBunk looks like, and what may be sent. Pure functions with tests, used by
// the sendMail function (index.ts) and by the app (to show the same footer and limits).
//
// A team member writes the subject and the words. The server adds everything else: the
// recipient (looked up from the person or invite record, never taken from the app), the
// "Company via CoBunk" sender, a reply-to of the team member who sent it, and the footer.

export type MailKind = "message" | "invite" | "memberInvite" | "partnerInvite";
/** queued: saved by the app. sending: the server took it. sent / failed / blocked: done. */
export type MailStatus = "queued" | "sending" | "sent" | "failed" | "blocked";
export type TeamRole = "owner" | "va" | "manager" | "bookkeeper";

/** orgs/{orgId}/outbox/{id}. The app writes the first block; only the server writes the rest. */
export type OutboxDoc = {
  id: string;
  kind: MailKind;
  /** message: the person record it goes to. */
  personId?: string;
  /** invite / memberInvite: the invite it's for (orgs/{orgId}/invites or residentInvites). */
  inviteEmail?: string;
  subject: string;
  text: string;
  createdBy: string;
  createdAt: string;
  status: MailStatus;
  // Written by the server.
  to?: string;
  sentAt?: string;
  error?: string;
  /** Logged by the emulator or a project with no email key, not delivered. */
  test?: boolean;
};

/** Emails one company can send in a day (UTC). Keeps a mistake, or a stolen login, small. */
export const DAY_LIMIT = 100;
export const SUBJECT_MAX = 200;
export const TEXT_MAX = 10000;

/** Who may send which kind. Matches who may create the invite in firestore.rules. */
export function canSend(kind: MailKind, role: TeamRole | undefined): boolean {
  if (!role) return false;
  if (kind === "invite") return role === "owner";
  if (kind === "memberInvite" || kind === "partnerInvite") return role === "owner" || role === "va" || role === "manager";
  return true;
}

/** One line of plain text: no line breaks or control characters (they could add mail headers). */
export function oneLine(s: string, max: number) {
  return s.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

/** Why this email can't go, or null if it can. */
export function mailProblem(m: { subject: string; text: string }): string | null {
  if (!oneLine(m.subject, SUBJECT_MAX)) return "Add a subject.";
  if (m.subject.length > SUBJECT_MAX) return `Keep the subject under ${SUBJECT_MAX} characters.`;
  if (!m.text.trim()) return "Write a message.";
  if (m.text.length > TEXT_MAX) return `Keep the message under ${TEXT_MAX.toLocaleString("en-US")} characters.`;
  return null;
}

export function validAddress(email: string | undefined): email is string {
  return !!email && email.length <= 254 && /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/.test(email);
}

/** The name in the From line: the company's, without characters that would break the header. */
export function senderName(orgName: string) {
  const clean = oneLine(orgName, 60).replace(/["<>\\]/g, "");
  return `${clean || "Your housing team"} via CoBunk`;
}

export function footer(from: { name: string; orgName: string }) {
  const first = oneLine(from.name, 60).split(" ")[0] || "them";
  return `\n\n--\nSent by ${oneLine(from.name, 60) || "your housing team"} at ${oneLine(from.orgName, 80)} using CoBunk. Reply to this email to reach ${first}.`;
}

export type Email = { from: string; to: string; replyTo: string; subject: string; text: string };

/** The email as it's handed to the provider. `fromAddress` is CoBunk's sending address. */
export function buildEmail(i: { fromAddress: string; orgName: string; sender: { name: string; email: string }; to: string; subject: string; text: string }): Email {
  return {
    from: `"${senderName(i.orgName)}" <${i.fromAddress}>`,
    to: i.to,
    replyTo: i.sender.email,
    subject: oneLine(i.subject, SUBJECT_MAX),
    text: `${i.text.replace(/\r\n?/g, "\n").trim().slice(0, TEXT_MAX)}${footer({ name: i.sender.name, orgName: i.orgName })}`,
  };
}

/** The day an email counts against, in UTC. */
export const dayKey = (iso: string) => iso.slice(0, 10);

/** The day's count after one more email, or null if the company is at its limit. */
export function nextCount(saved: { day?: string; count?: number } | undefined, today: string, limit = DAY_LIMIT): number | null {
  const n = saved?.day === today ? saved.count ?? 0 : 0;
  return n >= limit ? null : n + 1;
}

export const BLOCKED = {
  notTeam: "Only people on the team can send email.",
  role: "Your role can't send this email.",
  noPerson: "That person isn't in your records any more.",
  noEmail: "There's no email address on their record.",
  noInvite: "That invite was cancelled or already used.",
  limit: `Your company has sent ${DAY_LIMIT} emails today. Try again tomorrow, or copy it and send it yourself.`,
  bad: "That email is missing a subject or a message.",
} as const;

// ---------- email to a house owner (the contact panel on a lead) ----------

/**
 * What every email to an owner ends with (CAN-SPAM): the company's postal address and how to stop
 * getting them. The emailOwner function adds it on the server, so it can't be left out; sendMail
 * then adds the usual "Sent by … using CoBunk" line below it.
 */
export function ownerEmailFooter(orgName: string, mailingAddress: string) {
  const addr = mailingAddress.replace(/\r\n?/g, "\n").trim();
  return `\n\n—\n${oneLine(orgName, 80) || "Our company"}${addr ? `\n${addr}` : ""}\nDon't want emails from us? Reply "unsubscribe" and we won't email you again.`;
}

export const OWNER_EMAIL_BLOCKED = {
  noAddress: "Add your company's mailing address in Campaigns → Sending safeguards first. Every email to an owner has to include it.",
  unsubscribed: "They asked not to get emails from you. CoBunk won't email them.",
} as const;
