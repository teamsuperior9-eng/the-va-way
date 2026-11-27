"use client";

import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { logCall, OUTCOME_LABEL } from "@/lib/ops";
import { isPlaceholder, setOwnerRecord, STAGES, type LeadRow } from "@/lib/leads";
import { lookupAddress, useRentcast } from "@/lib/rentcast";
import { markPostMessaged } from "@/lib/ops-grow";
import type { LeadStatus } from "@/lib/types";
import { Icon } from "@/components/Icon";
import { EmailButton } from "@/components/Email";
import { LandlordAnswers } from "./LandlordAnswers";
import { SOURCE_LABEL, fmtDate, money } from "@/components/ui";

const OUTCOMES: Exclude<LeadStatus, "new" | "deal">[] = ["interested", "call_back", "voicemail", "no_answer", "not_interested"];

/** A lead: who to reach and how, the deal check, where it came from, the owner on record, and logging the call. */
export function LeadPanel({ row, onDone, onDeal }: { row: LeadRow; onDone: (m: string) => void; onDeal: (leadId: string) => void }) {
  const { state, act } = useStore();
  const [outcome, setOutcome] = useState<(typeof OUTCOMES)[number] | "">("");
  const [note, setNote] = useState("");
  const { lead, house, person, deal, post, check } = row;
  if (!lead) return null;
  const stage = STAGES.find((s) => s.key === row.stage)!;
  const unknownOwner = isPlaceholder(person);
  const first = person?.name.split(" ")[0] ?? "there";

  const saveCall = () => {
    if (!outcome) return;
    act((s, now) => logCall(s, lead.id, outcome, note, now));
    onDone(`Call logged on ${person?.name}'s record.`);
    setNote("");
    setOutcome("");
  };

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
          <div className="flex flex-wrap gap-2">
            {person?.phone ? (
              <a className="btn pri flex-1" href={`tel:${person.phone.replace(/[^\d+]/g, "")}`}><Icon name="phone" size={16} /> Call {person.phone}</a>
            ) : (
              <span className="chip y self-start">{unknownOwner ? "No phone yet. Look up the owner, or find them in county records." : house?.ownerRecord?.mailing ? "No phone on file. You could write to the owner's mailing address above." : "No phone on file."}</span>
            )}
            {person?.email ? (
              <EmailButton small person={person} label={`Email ${first}`} subject={`Your rental at ${house?.address ?? "your house"}`} text={`Hi ${first},\n\nI saw ${house?.address ?? "your house"} is for rent. I run ${state.org.name}, a local housing company. We'd lease the whole home on a 12-month company lease, with rent paid on time every month and the upkeep handled. Is it still available, and could I see it this week?\n\nThank you,\n${state.org.name}`} about={{ houseId: house?.id }} onSent={onDone} />
            ) : null}
          </div>
          <div className="rounded-[14px] bg-[#f4f8f6] p-3 text-[13.5px] leading-relaxed">
            <b>What to say:</b> &ldquo;Hi, I run a small company that leases whole houses for the long term and rents the rooms to working adults and veterans. We pay on time every month and handle the upkeep. Would you be open to that?&rdquo;
          </div>
          <LandlordAnswers />
          <fieldset className="flex flex-col gap-2 border-0 p-0">
            <legend className="field mb-2">How did the call go?</legend>
            <div className="flex flex-wrap gap-2">
              {OUTCOMES.map((o) => (
                <button key={o} type="button" className={`btn sm ${outcome === o ? "pri" : ""}`} aria-pressed={outcome === o} onClick={() => setOutcome(o)}>{OUTCOME_LABEL[o]}</button>
              ))}
            </div>
          </fieldset>
          <label className="field">Notes
            <textarea className="textarea" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Best time to call back, what they asked, how many people they'd allow…" />
          </label>
          <div className="flex flex-wrap gap-2">
            <button className="btn" disabled={!outcome} onClick={saveCall}>Save call</button>
            <button className="btn gold" onClick={() => onDeal(lead.id)}>Start the deal <Icon name="arrow" size={15} strokeWidth={2.2} /></button>
          </div>
          <p className="faint text-[12.5px]">{lead.attempts ? `${lead.attempts} ${lead.attempts === 1 ? "call" : "calls"} so far. ` : ""}Starting the deal opens the guided steps with the owner&apos;s details carried over. Texting stays off unless the owner said yes{person?.textOk ? " (they did)" : ""}.</p>
        </>
      )}

      {post ? (
        <details className="rounded-[14px] border border-[var(--line)] p-3">
          <summary className="cursor-pointer text-[14px] font-semibold">The Facebook post · {post.status === "messaged" ? "you messaged them" : "not messaged yet"}</summary>
          <blockquote className="mt-2 rounded-[12px] bg-[#f6f8f7] p-3 text-[13.5px] italic">&ldquo;{post.text}&rdquo;</blockquote>
          <div className="mt-2 flex flex-wrap gap-2">
            {post.draft ? <button className="btn sm" onClick={() => { navigator.clipboard?.writeText(post.draft!); onDone("Copied. Paste it into Facebook Messenger and send it yourself."); }}>Copy first message</button> : null}
            {post.url ? <a className="btn sm" href={post.url} target="_blank" rel="noreferrer">Open the post</a> : null}
            {post.status !== "messaged" ? <button className="btn sm" onClick={() => { act((s, now) => markPostMessaged(s, post.id, now)); onDone("Marked as messaged."); }}>I messaged them</button> : null}
          </div>
        </details>
      ) : null}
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
