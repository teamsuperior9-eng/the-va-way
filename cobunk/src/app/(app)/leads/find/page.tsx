"use client";

import { useToast } from "@/components/ui";
import { AddListing } from "@/components/leads/AddPost";
import { HuntHero } from "@/components/leads/hunt/HuntHero";
import { SearchSummary } from "@/components/leads/hunt/SearchPanel";
import { FreshFinds } from "@/components/leads/hunt/FreshFinds";
import { LeadSources } from "@/components/leads/LeadSources";
import "@/components/leads/hunt/hunt.css";

/** Leads › Find leads: today's hunt, what came in, any listing by hand, and where leads come from. The search and the helpers are in What to look for. */
export default function FindLeadsPage() {
  const toast = useToast();
  return (
    <div className="hn">
      <HuntHero />
      <SearchSummary />
      <FreshFinds onDone={toast.show} />
      <section className="hn-sec" aria-labelledby="hn-drop">
        <div className="hn-sec-h">
          <div>
            <p className="hn-eyebrow">Found one yourself?</p>
            <h2 id="hn-drop">Drop in any listing</h2>
            <p>Paste a link and the listing&apos;s text from Zillow, Craigslist, Facebook, HotPads or any site. CoBunk reads the address, rent and who listed it, runs the deal check, and adds it to Fresh finds.</p>
          </div>
        </div>
        <div className="hn-drop">
          <AddListing onAdded={(_, m) => toast.show(/already/.test(m) ? m : `${m} It's in Fresh finds.`)} />
        </div>
        <p className="hn-hint">CoBunk never visits these sites by itself, and never calls, texts or messages anyone by itself.</p>
      </section>
      <LeadSources />
      {toast.node}
    </div>
  );
}
