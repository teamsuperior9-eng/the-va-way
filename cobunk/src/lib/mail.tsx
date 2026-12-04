"use client";

// Sending email from CoBunk. A team member writes it and presses Send; nothing goes out on its own.
//   accounts mode  saved to orgs/{orgId}/outbox; the sendMail function sends it (cloud/mail.ts)
//   sample mode    kept in this browser and shown as sent, but nothing leaves it
// Campaigns and texts are still copied and sent by you.

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { canSend, mailProblem, type MailKind, type OutboxDoc } from "../../functions/src/compose";
import { useAccount } from "./cloud/auth";
import { firebase } from "./cloud/firebase";
import { queueMail, watchOutbox } from "./cloud/mail";
import { logMessage, markThreadRead } from "./ops-run";
import { uid } from "./ops";
import { useStore } from "./store";
import type { Person } from "./types";

export { DAY_LIMIT, footer, mailProblem, senderName, type MailKind, type MailStatus, type OutboxDoc } from "../../functions/src/compose";

export type Outgoing = { kind: MailKind; personId?: string; inviteEmail?: string; subject: string; text: string };
/** What an email to a person is about, for their inbox thread. */
/** What an email is about. `template`: the message template it came from, so automations don't send it again. */
export type About = { houseId?: string; dealId?: string; placementId?: string; template?: string };

type Mail = {
  /** local: sample mode, nothing is really sent. */
  mode: "local" | "cloud";
  /** Newest first. */
  outbox: OutboxDoc[];
  get: (id: string) => OutboxDoc | undefined;
  can: (kind: MailKind) => boolean;
  /** Saves the email for sending and returns its id. Throws an Error with a message to show. */
  send: (o: Outgoing) => Promise<string>;
  /** Emails a person and puts it on their inbox thread. */
  email: (p: Person, subject: string, text: string, about?: About) => Promise<string>;
};

const Ctx = createContext<Mail | null>(null);
const localKey = (orgId: string) => `cobunk:outbox:${orgId}`;

function readLocal(orgId: string): OutboxDoc[] {
  try {
    return JSON.parse(localStorage.getItem(localKey(orgId)) ?? "[]") as OutboxDoc[];
  } catch {
    return [];
  }
}

export function MailProvider({ children }: { children: React.ReactNode }) {
  const { state, act, mode } = useStore();
  const acc = useAccount();
  const orgId = state.org.id;
  const [local, setLocal] = useState<OutboxDoc[]>(() => (mode === "local" ? readLocal(orgId) : []));
  const [cloud, setCloud] = useState<OutboxDoc[]>([]);

  useEffect(() => {
    if (mode !== "cloud" || !acc?.orgId) return;
    return watchOutbox(firebase().db, acc.orgId, setCloud, (e) => console.warn("Sent email:", e.message));
  }, [mode, acc?.orgId]);

  const outbox = mode === "cloud" ? cloud : local;
  const byId = useMemo(() => new Map(outbox.map((m) => [m.id, m])), [outbox]);
  const role = acc?.role;
  const can = useCallback((kind: MailKind) => (mode === "local" ? true : canSend(kind, role)), [mode, role]);

  const send = useCallback(async (o: Outgoing) => {
    const problem = mailProblem(o);
    if (problem) throw new Error(problem);
    const now = new Date().toISOString();
    const id = uid("mail");
    if (mode === "local") {
      const to = o.kind === "message" ? state.people.find((p) => p.id === o.personId)?.email : o.inviteEmail;
      if (!to) throw new Error("There's no email address on their record.");
      const rec: OutboxDoc = { ...o, id, createdBy: "sample", createdAt: now, status: "sent", to: to.trim().toLowerCase(), sentAt: now, test: true };
      setLocal((cur) => {
        const next = [rec, ...cur].slice(0, 200);
        localStorage.setItem(localKey(orgId), JSON.stringify(next));
        return next;
      });
      return id;
    }
    const me = acc?.user?.uid;
    if (!me || !acc?.orgId) throw new Error("Sign in again to send email.");
    if (!canSend(o.kind, role)) throw new Error("Your role can't send this email.");
    try {
      await queueMail(firebase().db, acc.orgId, { ...o, id, createdBy: me, createdAt: now, status: "queued" });
    } catch (e) {
      const code = (e as { code?: string })?.code;
      throw new Error(code === "permission-denied" ? "CoBunk couldn't send that. Check they're still in your records, then try again." : "That didn't send. Check your connection and try again.");
    }
    return id;
  }, [mode, state.people, orgId, acc, role]);

  const email = useCallback(async (p: Person, subject: string, text: string, about: About = {}) => {
    if (!p.email) throw new Error(`There's no email address on ${p.name}'s record.`);
    const id = await send({ kind: "message", personId: p.id, subject, text });
    act((s, now) => markThreadRead(logMessage(s, { personId: p.id, channel: "email", dir: "out", at: now, subject, body: text.trim(), via: "sent", mailId: id, ...about }), p.id));
    return id;
  }, [send, act]);

  const value = useMemo<Mail>(() => ({ mode, outbox, get: (id) => byId.get(id), can, send, email }), [mode, outbox, byId, can, send, email]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useMail(): Mail {
  const v = useContext(Ctx);
  if (!v) throw new Error("useMail must be used inside MailProvider");
  return v;
}

/** How an email is doing, in words, and the chip colour. */
export function mailState(m: OutboxDoc | undefined, mode: "local" | "cloud"): { text: string; tone: string } {
  if (!m) return { text: "Sending…", tone: "" };
  if (m.status === "queued" || m.status === "sending") return { text: "Sending…", tone: "" };
  if (m.status === "sent") {
    if (mode === "local") return { text: "Sample: not really sent", tone: "b" };
    return m.test ? { text: "Logged, not delivered (email isn't set up yet)", tone: "y" } : { text: "Sent", tone: "g" };
  }
  return { text: m.status === "blocked" ? "Not sent" : "Didn't send", tone: "r" };
}
