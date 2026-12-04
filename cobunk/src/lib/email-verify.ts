// Email verification rules shared by the app and the server: one normal form, one verdict per
// address, and one decision at send time. No DNS or Firestore here, so the rules can be tested.
//
// CoBunk does not buy a verifier. It starts with syntax and the domain's MX records, lets Resend's
// bounce, complaint and suppression events mark an address bad forever, and leaves catch-all and
// unknown results for a person to check. The separate SMTP worker can later replace an MX-only
// result with a mailbox-level verdict.

export type EmailVerdict = "valid" | "invalid" | "catch_all" | "unknown" | "unverified";
export type EmailCheckSource = "syntax" | "mx" | "smtp" | "resend";
export type EmailCheck = {
  email: string;
  verdict: EmailVerdict;
  source: EmailCheckSource;
  /** Plain words for the person who pressed Send. */
  reason?: string;
  checkedAt: string;
  /** The MX hosts that were found, when the check reached DNS. */
  mx?: string[];
};
export type EmailGate = { action: "allow" | "hold" | "block"; reason?: string };

/**
 * The address as CoBunk compares it: no display name, no surrounding punctuation, lowercase.
 * Empty when it isn't a usable mailbox. A plus tag is kept: it is still a different mailbox.
 */
export function normalizeEmail(raw: unknown): string {
  if (typeof raw !== "string") return "";
  let s = raw.trim();
  const angle = /<([^<>]+)>/.exec(s);
  if (angle) s = angle[1];
  s = s.replace(/^mailto:/i, "").trim().toLowerCase().replace(/[.,;:]+$/, "");
  if (!s || s.length > 254) return "";
  const at = s.lastIndexOf("@");
  if (at < 1 || at === s.length - 1) return "";
  const local = s.slice(0, at);
  const domain = s.slice(at + 1);
  if (local.length > 64 || local.startsWith(".") || local.endsWith(".") || local.includes("..")) return "";
  if (!/^[a-z0-9!#$%&'*+/=?^_`{|}~.-]+$/i.test(local)) return "";
  if (!/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(domain)) return "";
  return s;
}

/**
 * What Send does with a check:
 *   invalid            block  a bounce, complaint or no mail server: never send again
 *   catch_all, unknown hold   the domain or mailbox needs a person to confirm it
 *   valid, unverified  allow  the mailbox passed SMTP, or at least the domain has a mail server
 * No check at all is allowed: the server always checks before it gets here, and an old queued
 * message should not be stranded by a missing cache record.
 */
export function gateEmail(check: Pick<EmailCheck, "verdict" | "reason"> | null | undefined): EmailGate {
  switch (check?.verdict) {
    case "invalid":
      return { action: "block", reason: check.reason || "This address bounced, complained, or has no mail server." };
    case "catch_all":
      return { action: "hold", reason: check.reason || "This domain accepts every address, so a person should confirm the mailbox." };
    case "unknown":
      return { action: "hold", reason: check.reason || "The mailbox couldn't be verified. A person should check it." };
    default:
      return { action: "allow" };
  }
}

/** A held recipient is waiting for a person; it is not a failed send. */
export function holdReason(email: string, gate: EmailGate): string {
  return gate.action === "block" ? `Blocked: ${email} ${gate.reason}` : `Held: ${email} ${gate.reason}`;
}
