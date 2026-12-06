// The company's own "pay rent" link (Settings › Business setup › Link to pay), opened from the
// member app's Pay rent button. Usually a Stripe Payment Link on the company's own Stripe account,
// where the member types the amount they owe.
//
// For a Stripe Payment Link (buy.stripe.com) the button fills in what Stripe lets a link carry
// (https://docs.stripe.com/payment-links/url-parameters), so the payment matches up with the member:
//   prefilled_email       the member's email, so Stripe sends the receipt there
//   client_reference_id   the member's id in CoBunk, shown on the payment in Stripe
// Any other link opens as it is.

/** Stripe allows letters, digits, dashes and underscores, up to 200 characters. */
const REF_RE = /^[A-Za-z0-9_-]{1,200}$/;

/** True for an https link the button can open. */
export function rentLinkOk(link: string | undefined | null): link is string {
  return !!link && /^https:\/\/[^\s]+\.[^\s]+/.test(link.trim());
}

/** The address the Pay rent button opens, or null when there's no usable link. */
export function rentLinkUrl(link: string | undefined | null, who: { email?: string; memberId?: string }): string | null {
  if (!rentLinkOk(link)) return null;
  let u: URL;
  try {
    u = new URL(link.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:") return null;
  if (u.hostname === "buy.stripe.com") {
    const email = who.email?.trim();
    if (email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && !u.searchParams.has("prefilled_email")) u.searchParams.set("prefilled_email", email);
    const ref = who.memberId?.trim();
    if (ref && REF_RE.test(ref) && !u.searchParams.has("client_reference_id")) u.searchParams.set("client_reference_id", ref);
  }
  return u.toString();
}
