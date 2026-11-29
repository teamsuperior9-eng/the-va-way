"use client";

import { useStore } from "@/lib/store";
import { updateSettings } from "@/lib/ops-fill";
import { useAccount } from "@/lib/cloud/auth";
import { canEditSettings } from "@/lib/cloud/team";
import { appMembers, buildPortal } from "@/lib/portal";
import { MemberAccess, useResidents } from "@/components/MemberAccess";
import { PersonLink, useToast } from "@/components/ui";
import { NoticeDaysSetting } from "@/components/EndMembership";

const SEES = [
  ["Rent", "Their rent plan, what's due or late, and every payment you've recorded. With Stripe connected they pay online, save a card and can turn on autopay, which pays rent on its due day."],
  ["Pay links", "Hold payments and deposits you've sent them, to pay right there, and the ones they've paid."],
  ["Repairs", "Send a repair request and follow it until it's fixed. It lands in Upkeep › Repairs."],
  ["House", "Their address and bed, the house manager to call or text, the chore chart and the house rules."],
  ["Messages", "Their texts and emails with you in one conversation. What they send lands in the Message center."],
  ["Documents", "What's waiting for their signature, and what they've signed."],
  ["Moving in & out", "Their Member Application steps, getting started, and the move-out countdown once notice is given."],
  ["Emergencies", "911 and the Veterans Crisis Line (988, then press 1) on every screen."],
];

export default function MemberAppPage() {
  const { state, act } = useStore();
  const acc = useAccount();
  const links = useResidents();
  const toast = useToast();
  const members = appMembers(state);
  const canEdit = !acc || canEditSettings(acc.role);
  const using = links ? new Set(links.residents.map((r) => r.personId)).size : 0;

  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
      <section className="card !p-0">
        <div className="p-5 pb-2">
          <h3>Members</h3>
          <p className="muted text-[14px]">
            {acc
              ? `Each member signs in with their own email and sees only their own room, rent and requests. ${using} of ${members.length} use it.`
              : "This copy runs on the sample company, so there are no member accounts. See the member app as any member below. With accounts on, you invite each member by email instead."}
          </p>
        </div>
        <ul>
          {members.map((p) => {
            const h = buildPortal(state, p.id)?.house;
            return (
              <li key={p.id} className="flex flex-col gap-2 border-t border-[#f0f2f1] px-5 py-3 md:flex-row md:items-center">
                <div className="min-w-0 md:w-[220px] md:flex-none">
                  <PersonLink p={p} />
                  <span className="faint block truncate text-[12.5px]">{h ? `${h.address}${h.bed ? ` · ${h.bed}` : ""}` : "No house yet"}</span>
                </div>
                <div className="min-w-0 flex-1"><MemberAccess person={p} links={links} onDone={toast.show} hint={false} /></div>
              </li>
            );
          })}
          {!members.length ? <li className="faint border-t border-[#f0f2f1] px-5 py-4 text-sm">No members yet. Members show here once they move in.</li> : null}
        </ul>
      </section>

      <aside className="flex flex-col gap-4">
        <section className="card flex flex-col gap-3">
          <h3>How members pay rent</h3>
          <label className="field">
            Shown on their Rent page
            <textarea
              className="textarea"
              value={state.settings.memberApp.payHow}
              disabled={!canEdit}
              onChange={(e) => act((s) => updateSettings(s, (x) => ({ ...x, memberApp: { ...x.memberApp, payHow: e.target.value } })))}
            />
          </label>
          <p className="faint text-[12.5px]">{canEdit ? "Say how and where to pay: money order to the house manager, your Cash App, an agency voucher. With Stripe connected (Settings → Integrations), members also get a Pay now button, and this shows as other ways to pay." : "Owners and VAs change this."}</p>
        </section>
        <section className="card flex flex-col gap-3">
          <h3>Ending a membership</h3>
          <NoticeDaysSetting />
        </section>
        <section className="card flex flex-col gap-2">
          <h3>What members see</h3>
          {SEES.map(([t, d]) => (
            <div key={t} className="border-b border-[#f0f2f1] py-2 text-[14px] last:border-0">
              <b>{t}</b>
              <div className="muted text-[13px]">{d}</div>
            </div>
          ))}
          <p className="faint text-[12.5px]">Members never see other members, your costs, your leases or anything else in CoBunk.{acc ? " Their page updates a moment after you change their records, while someone on your team has CoBunk open." : ""}</p>
          {!acc && members[0] ? <a className="btn sm self-start" href={`/my?as=${encodeURIComponent(members[0].id)}`}>Open the member app</a> : null}
        </section>
      </aside>
      {toast.node}
    </div>
  );
}
