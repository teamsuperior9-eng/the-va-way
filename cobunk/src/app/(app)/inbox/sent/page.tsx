"use client";

import { MailChip } from "@/components/Email";
import { Empty, PersonLink } from "@/components/ui";
import { DAY_LIMIT, useMail, type OutboxDoc } from "@/lib/mail";
import { useStore } from "@/lib/store";

const KIND: Record<OutboxDoc["kind"], string> = { message: "Email", invite: "Team invite", memberInvite: "Member app invite", partnerInvite: "Partner portal invite" };

function when(iso: string) {
  return new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export default function SentEmailPage() {
  const { state } = useStore();
  const mail = useMail();
  const today = new Date().toISOString().slice(0, 10);
  const sentToday = mail.outbox.filter((m) => m.createdAt.slice(0, 10) === today && m.status !== "blocked").length;
  const trouble = mail.outbox.filter((m) => m.status === "failed" || m.status === "blocked").length;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline gap-3">
        <p className="muted mr-auto max-w-[70ch] text-[14px]">
          Every email CoBunk sent for your company, newest first. Each one went out when someone on the team pressed Send. Replies go to that person&apos;s own email.
        </p>
        <span className="chip">{sentToday} of {DAY_LIMIT} today</span>
        {trouble ? <span className="chip r">{trouble} didn&apos;t send</span> : null}
      </div>
      {mail.mode === "local" ? <p className="rounded-[12px] bg-[#eaf2fb] p-3 text-[13.5px]">Sample mode: emails are shown here as if sent, but nothing leaves this browser.</p> : null}

      {mail.outbox.length ? (
        <section className="card !p-0">
          <div className="overflow-x-auto"><table className="tbl">
            <thead><tr><th>When</th><th>To</th><th>What</th><th>Subject</th><th>How it went</th></tr></thead>
            <tbody>
              {mail.outbox.map((m) => {
                const p = m.personId ? state.people.find((x) => x.id === m.personId) : undefined;
                return (
                  <tr key={m.id}>
                    <td className="muted whitespace-nowrap">{when(m.createdAt)}</td>
                    <td>{p ? <PersonLink p={p} /> : null}<span className="muted block text-[12.5px]">{m.to ?? m.inviteEmail ?? ""}</span></td>
                    <td>{KIND[m.kind]}</td>
                    <td className="max-w-[34ch] truncate">{m.subject}</td>
                    <td><MailChip id={m.id} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table></div>
        </section>
      ) : (
        <Empty title="No emails sent yet">Write one in the Inbox, or email an invite, a reminder or a caseworker update.</Empty>
      )}
    </div>
  );
}
