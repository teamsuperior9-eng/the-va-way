"use client";

// The contact panel and the Twilio card talk to the server here.
//   accounts mode  draftOutreach, summarizeCall, sendText, startCall, emailOwner, connectTwilio and
//                  disconnectTwilio (functions/src/outreach.ts). The server reads the lead itself and
//                  runs every check again. orgs/{orgId}/twilio/status and /counts are read-only here.
//   sample mode    canned drafts and summaries, and sends recorded in this browser only
//                  (ops-contact.ts). Nothing is sent.

import { useCallback, useEffect, useState } from "react";
import { doc, onSnapshot, updateDoc } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { sampleSummary, type CallSummary, type DraftChannel, type DraftResult, type DraftVia } from "../../functions/src/ai";
import { useAccount } from "./cloud/auth";
import { firebase } from "./cloud/firebase";
import { friendly } from "./stripe";
import { useStore } from "./store";
import { dayString } from "./ops";

export type TwilioStatus = { connected: boolean; phone?: string; connectedAt?: string; connectedBy?: string; accountEnd?: string; webhookUrl?: string; test?: boolean };
export type TwilioCounts = { day?: string; texts?: number; calls?: number };
export type TwilioNumberChoice = { phone: string; name: string; sms: boolean; voice: boolean };
export type TwilioCredsInput = { accountSid: string; keySid: string; keySecret: string; authToken: string; phone?: string };

const SAMPLE_KEY = "cobunk:twilio:sample";
const PHONE_KEY = "cobunk:myphone";
const SAMPLE_STATUS: TwilioStatus = { connected: true, phone: "+15555550134", test: true, webhookUrl: "https://us-central1-YOUR-PROJECT.cloudfunctions.net/twilioInbound" };

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, v: string | null) {
  try {
    if (v === null) localStorage.removeItem(key);
    else localStorage.setItem(key, v);
  } catch {
    /* private window: the sample just doesn't remember */
  }
}

async function call<I, O>(name: string, data: I): Promise<O> {
  try {
    return (await httpsCallable<I, O>(firebase().functions, name)(data)).data;
  } catch (e) {
    throw new Error(friendly(e));
  }
}

/** The company's Twilio connection. Sample mode starts connected, so the panel can be tried. */
export function useTwilio() {
  const { mode } = useStore();
  const acc = useAccount();
  const orgId = acc?.orgId ?? undefined;
  const [status, setStatus] = useState<TwilioStatus | null | undefined>(undefined);
  const [counts, setCounts] = useState<TwilioCounts>({});

  useEffect(() => {
    if (mode === "local") {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setStatus(read(SAMPLE_KEY) === "off" ? { connected: false } : SAMPLE_STATUS);
      return;
    }
    if (!orgId) return;
    const db = firebase().db;
    const a = onSnapshot(doc(db, "orgs", orgId, "twilio", "status"), (d) => setStatus(d.exists() ? (d.data() as TwilioStatus) : { connected: false }), () => setStatus({ connected: false }));
    const b = onSnapshot(doc(db, "orgs", orgId, "twilio", "counts"), (d) => setCounts((d.data() as TwilioCounts) ?? {}), () => setCounts({}));
    return () => { a(); b(); };
  }, [mode, orgId]);

  /** Checks the credentials with Twilio. Without `phone` it lists the account's numbers; with one, it saves. */
  const connect = useCallback(async (c: TwilioCredsInput): Promise<{ saved: boolean; numbers: TwilioNumberChoice[]; webhookUrl?: string }> => {
    if (mode === "local") {
      const numbers = [{ phone: SAMPLE_STATUS.phone!, name: "Sample number", sms: true, voice: true }];
      if (!c.phone) return { saved: false, numbers };
      write(SAMPLE_KEY, null);
      setStatus(SAMPLE_STATUS);
      return { saved: true, numbers, webhookUrl: SAMPLE_STATUS.webhookUrl };
    }
    return call("connectTwilio", { orgId, ...c });
  }, [mode, orgId]);

  const disconnect = useCallback(async () => {
    if (mode === "local") {
      write(SAMPLE_KEY, "off");
      setStatus({ connected: false });
      return;
    }
    await call("disconnectTwilio", { orgId });
  }, [mode, orgId]);

  /** Today's counts, only if they're from today (UTC, like the server). */
  const today = new Date().toISOString().slice(0, 10);
  const fresh = counts.day === today ? counts : {};
  return { status, counts: fresh, mode, connect, disconnect, role: acc?.role ?? "owner", orgId };
}

/** Your own phone, which CoBunk rings first when you call an owner. Saved on your team record. */
export function useMyPhone() {
  const { mode } = useStore();
  const acc = useAccount();
  const orgId = acc?.orgId ?? undefined;
  const uid = acc?.me?.uid;
  const [phone, setPhone] = useState<string>("");

  useEffect(() => {
    if (mode === "local") {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPhone(read(PHONE_KEY) ?? "");
      return;
    }
    if (!orgId || !uid) return;
    return onSnapshot(doc(firebase().db, "orgs", orgId, "members", uid), (d) => setPhone(String(d.get("phone") ?? "")), () => setPhone(""));
  }, [mode, orgId, uid]);

  const save = useCallback(async (p: string) => {
    const v = p.trim().slice(0, 30);
    if (mode === "local") {
      write(PHONE_KEY, v || null);
      setPhone(v);
      return;
    }
    if (!orgId || !uid) throw new Error("Sign in again.");
    await updateDoc(doc(firebase().db, "orgs", orgId, "members", uid), { phone: v }).catch(() => { throw new Error("That didn't save. Try again."); });
  }, [mode, orgId, uid]);

  return { phone, save };
}

type About = { leadId: string; personId: string };

/** The server's calls. Sample mode never reaches these; the panel records sample sends itself. */
export function useOutreach() {
  const acc = useAccount();
  const orgId = acc?.orgId ?? undefined;
  return {
    draft: (a: About & { channel: DraftChannel; instruction?: string; previous?: string; via?: DraftVia; nudge?: 1 | 2; amount?: number; firstVia?: string }) =>
      call<object, { draft: DraftResult; sample: boolean }>("draftOutreach", { orgId, ...a }).then((r) => ({ ...r.draft, ...(r.sample ? { sample: true as const } : {}) })),
    summarize: (a: About & { notes: string }) =>
      call<object, { summary: CallSummary; sample: boolean }>("summarizeCall", { orgId, ...a }).then((r) => ({ ...r.summary, ...(r.sample ? { sample: true as const } : {}) })),
    sendText: (a: Omit<About, "leadId"> & { leadId?: string; body: string; template?: string }) => call<object, { sent: boolean; body: string; first: boolean; test: boolean; sentToday: number; limit: number }>("sendText", { orgId, ...a }),
    startCall: (a: About) => call<object, { started: boolean; test: boolean; ringing: string }>("startCall", { orgId, ...a }),
    emailOwner: (a: About & { subject: string; text: string }) => call<object, { mailId: string; text: string }>("emailOwner", { orgId, ...a }),
    /** A draft in To send that isn't to an owner: the server sends it from the company's email or number, with these words. */
    sendToSend: (a: { id: string; body: string; subject?: string }) => call<object, { status: "sent" }>("sendToSendNow", { orgId, ...a }),
    /** The AI writes a reply to check and send (nothing is sent). */
    suggestReply: (a: { personId: string; channel: "email" | "text"; instruction?: string }) => call<object, { reply: string; routine: boolean; why: string; problems: string[] }>("suggestReply", { orgId, ...a }),
    /** Runs the company's automations now (the same as the 5-minute schedule). */
    runNow: () => call<object, { ran: boolean }>("runAutomationsNow", { orgId }),
  };
}

/** Sample mode: a rough summary of the notes, made in the browser. */
export function sampleCallSummary(notes: string, now: string): CallSummary {
  return sampleSummary(notes, dayString(new Date(now)));
}
