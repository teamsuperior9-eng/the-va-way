"use client";

// Where Stripe ends when a member pays rent from the iPhone / Android app (docs/MEMBER_APP.md).
// Stripe runs in the phone's browser sheet, which can't see the app's sign-in, so instead of the
// Rent page it lands here: one button opens the app again (com.cobunk.member://open?to=...), and the
// app closes the sheet and shows Rent, which updates by itself once Stripe confirms.

import { useSearchParams } from "next/navigation";
import { Suspense, useEffect } from "react";
import { APP_SCHEME, backTarget } from "@/lib/native-app";

function BackToApp() {
  const q = useSearchParams();
  const target = backTarget(q.get("to"), q);
  const href = `${APP_SCHEME}://open?to=${encodeURIComponent(target)}`;
  // Back from paying rent (?paid=) or from saving a card (?card=).
  const card = q.has("card");
  const cancelled = (card ? q.get("card") : q.get("paid")) === "cancelled";

  // Try once by itself; the button is there if the phone asks first or blocks it.
  useEffect(() => {
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- the app's own scheme, not a page here
    const t = setTimeout(() => { window.location.href = href; }, 400);
    return () => clearTimeout(t);
  }, [href]);

  return (
    <section className="card flex flex-col gap-3 text-center">
      <h2 className="text-[22px]">
        {card ? (cancelled ? "Your card wasn't saved" : "Your card is saved") : cancelled ? "You didn't finish paying" : "Thanks! Your payment is on its way"}
      </h2>
      <p className="muted text-[14.5px]">
        {cancelled
          ? `Nothing was charged. Go back to the CoBunk app to ${card ? "add it" : "try"} again.`
          : card ? "Go back to the CoBunk app to see it on your Rent page." : "Go back to the CoBunk app. Your Rent page updates by itself once your bank confirms."}
      </p>
      <a className="btn pri self-center" href={href}>Back to the CoBunk app</a>
      <p className="faint text-[12.5px]">If nothing happens, close this window. You&apos;re still in the app underneath.</p>
    </section>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<p className="card muted text-center text-[14px]" role="status">One moment…</p>}>
      <BackToApp />
    </Suspense>
  );
}
