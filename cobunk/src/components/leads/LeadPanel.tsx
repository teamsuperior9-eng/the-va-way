"use client";

import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { isPlaceholder, setOwnerRecord, STAGES, type LeadRow } from "@/lib/leads";
import { lookupAddress, useRentcast } from "@/lib/rentcast";
import { listingUrlOf, postMessaged, setLeadAnswer, type Answer } from "@/lib/follow-ups";
import { OUTCOME_LABEL } from "@/lib/ops";
import { Icon } from "@/components/Icon";
import { ContactOwner } from "@/components/contact/ContactOwner";
import { LandlordAnswers } from "./LandlordAnswers";
import { CopyOpen } from "./CopyOpen";
import { SOURCE_LABEL, fmtDate, money } from "@/components/ui";

/** A lead: the deal check, where it came from, the owner on record, and reaching the owner (text, email, call). */
export function LeadPanel({ row, onDone, onDeal }: { row: LeadRow; onDone: (m: string) => void; onDeal: (leadId: string) => void }) {
  const { act } = useStore();
  const { lead, house, person, deal, post, check } = row;
  if (!lead) return null;
  const stage = STAGES.find((s) => s.key === row.stage)!;
  const unknownOwner = isPlaceholder(person);

  return (
    <div className="flex flex-col gap-4">
      <div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={`chip ${stage.tone}`}>{stage.label}</span>
          <span className="chip">{SOURCE_LABEL[row.source]}{house?.listing ? " · RentCast" : ""}</span>
        </div>
        <h2 className="mt-2">{unknownOwner ? "Owner not known yet" : person?.name}</h2>
        <div className="muted text-sm">{person?.title ? `${person.title} · ` : ""}{house?.address}{house?.city ? `, ${house.city}` : ""}</div>
      </div>

      <div className="rounded-[14px] border border-[var(--line)] p-3">
        <span className={`chip ${check.tone}`}>{check.label}{check.profit && check.profit > 0 ? ` · about ${money(check.profit)}/mo` : ""}</span>
        <p className="muted mt-1.5 text-[13px]">{check.why}</p>
      </div>

      {house?.listing ? (
        <div className="rounded-[14px] bg-[#f4f8f6] p-3 text-[13.5px]">
          <b>Listed for rent{house.listing.sample ? " (sample)" : ""}</b>
          <p className="muted mt-0.5">
            {house.listing.listedOn ? `Since ${fmtDate(house.listing.listedOn)}` : "On the market"}{house.listing.daysOnMarket !== undefined ? ` · ${house.listing.daysOnMarket} ${house.listing.daysOnMarket === 1 ? "day" : "days"} listed` : ""}.{" "}
            {house.listing.contactKind === "agent" ? "Listed by an agent: ask if the owner would consider a 12-month company lease, or look up the owner below." : house.listing.contactKind === "office" ? "Listed by an office. Ask for the owner, or look them up below." : "No agent on the listing, so it may be the owner's own. Look up the owner below."}
          </p>
        </div>
      ) : null}

      {house ? <OwnerLookup houseId={house.id} onDone={onDone} /> : null}

      {deal ? (
        <Link className="btn pri" href={`/deals/${deal.id}`}>Open the deal <Icon name="arrow" size={15} strokeWidth={2.2} /></Link>
      ) : (
        <>
          {unknownOwner && !person?.phone ? (
            <p className="chip y self-start whitespace-normal">{house?.ownerRecord?.mailing ? "No phone yet. You could write to the owner's mailing address above." : "No phone yet. Look up the owner, or find them in county records."}</p>
          ) : null}
          <OwnerAnswer lead={lead} onDone={onDone} />
          {/* A new answer remounts it, so it opens on what to write next (standby, money off). */}
          <ContactOwner key={lead.status} lead={lead} house={house} onDone={onDone} />
          <LandlordAnswers />
          <div className="flex flex-wrap gap-2">
            <button className="btn gold" onClick={() => onDeal(lead.id)}>Start the deal <Icon name="arrow" size={15} strokeWidth={2.2} /></button>
          </div>
          <p className="faint text-[12.5px]">{lead.attempts ? `${lead.attempts} ${lead.attempts === 1 ? "call" : "calls"} so far. ` : ""}Starting the deal opens the guided steps with the owner&apos;s details carried over.</p>
        </>
      )}

      {post ? (
        <details className="rounded-[14px] border border-[var(--line)] p-3">
          <summary className="cursor-pointer text-[14px] font-semibold">The Facebook post · {post.status === "messaged" ? "you messaged them" : "not messaged yet"}</summary>
          <blockquote className="mt-2 rounded-[12px] bg-[#f6f8f7] p-3 text-[13.5px] italic">&ldquo;{post.text}&rdquo;</blockquote>
          <div className="mt-2 flex flex-col gap-2">
            {post.draft ? <CopyOpen text={post.draft} url={listingUrlOf(undefined, post)} where="the post" onCopied={onDone} onSent={() => { act((s, now) => postMessaged(s, post.id, now)); onDone("Logged. Nudges are set for day 2 and day 5 if they don't answer."); }} /> : null}
            {post.status !== "messaged" ? <button className="btn sm self-start" onClick={() => { act((s, now) => postMessaged(s, post.id, now)); onDone("Marked as messaged. Nudges are set for day 2 and day 5."); }}>I messaged them</button> : null}
          </div>
        </details>
      ) : null}
    </div>
  );
}

const ANSWERS: Answer[] = ["interested", "not_interested", "call_back"];

/** The owner's answer, however it came: moves the lead, and closes its nudges. */
function OwnerAnswer({ lead, onDone }: { lead: NonNullable<LeadRow["lead"]>; onDone: (m: string) => void }) {
  const { act } = useStore();
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Their answer">
      <span className="text-[13px] font-bold">Their answer</span>
      {ANSWERS.map((a) => (
        <button key={a} type="button" className={`btn sm ${lead.status === a ? "pri" : ""}`} aria-pressed={lead.status === a}
          onClick={() => { act((s, now) => setLeadAnswer(s, lead.id, a, now)); onDone(a === "not_interested" ? "Marked Not interested. Ask about another house coming free." : a === "interested" ? "Marked Interested. Ask about money off the first month." : `Marked ${OUTCOME_LABEL[a]}.`); }}>
          {OUTCOME_LABEL[a]}
        </button>
      ))}
    </div>
  );
}

/** Who owns the house, from public records through RentCast. */
export function OwnerLookup({ houseId, onDone }: { houseId: string; onDone: (m: string) => void }) {
  const { state, act } = useStore();
  const rc = useRentcast();
  const h = state.houses.find((x) => x.id === houseId);
  const [open, setOpen] = useState(false);
  const [address, setAddress] = useState(() => (h ? lookupAddress(h) : ""));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!h) return null;
  const rec = h.ownerRecord;

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await rc.owner(address);
      act((s, now) => setOwnerRecord(s, h.id, r.owner, now, r.sample));
      setOpen(false);
      onDone(r.owner ? `Owner on record: ${r.owner.names.join(" & ")}.${r.sample ? " (Sample result.)" : ""}` : "No owner on record for that address.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-2 rounded-[14px] border border-[var(--line)] p-3 text-[13.5px]">
      {rec ? (
        rec.names.length ? (
          <div>
            <b>Owner on record{rec.sample ? " (sample)" : ""}:</b> {rec.names.join(" & ")}{rec.type === "Organization" ? " (a company or trust)" : ""}
            <p className="muted mt-0.5">{rec.mailing ? `Mailing address: ${rec.mailing}. ` : ""}{rec.occupied === false ? "Doesn't live there. " : rec.occupied ? "Lives there. " : ""}Checked {fmtDate(rec.checkedOn)}.</p>
          </div>
        ) : <p className="muted">No owner on record for this address (checked {fmtDate(rec.checkedOn)}).</p>
      ) : (
        <p className="muted">Look up who owns it in public records: their name, whether it&apos;s a company or trust, and where they get mail. It doesn&apos;t give phone numbers.</p>
      )}
      {open ? (
        <div className="flex flex-col gap-2">
          <label className="field">Full address<input className="input" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Street, City, State, ZIP" /></label>
          <div className="flex gap-2">
            <button className="btn sm pri" disabled={busy} onClick={run}>{busy ? "Looking…" : "Look it up"}</button>
            <button className="btn sm ghost" onClick={() => setOpen(false)}>Cancel</button>
          </div>
          <p className="faint text-[12px]">Uses one of your company&apos;s RentCast searches this month.{rc.mode === "local" ? " Sample mode shows a made-up owner." : ""}</p>
        </div>
      ) : (
        <button className="btn sm self-start" onClick={() => setOpen(true)}>{rec ? "Look up again" : "Look up the owner"}</button>
      )}
      {error ? <p role="alert" className="font-semibold text-[#b42318]">{error}</p> : null}
    </div>
  );
}
