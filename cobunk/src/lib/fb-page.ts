"use client";

// The company's own Facebook Page, from the app's side.
//   accounts mode  facebookConnect / facebookPickPage / facebookDisconnect / facebookPost / facebookDraft
//                  (functions/src/facebook.ts). The Page's token stays on the server; the app reads only
//                  orgs/{orgId}/facebook/status.
//   sample mode    a sample Page in this browser. Posting records the post; nothing goes to Facebook.

import { useCallback, useEffect, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { useAccount } from "./cloud/auth";
import { firebase } from "./cloud/firebase";
import { friendly } from "./stripe";
import { useStore } from "./store";
import type { PostFacts } from "../../functions/src/facebook-model";

export type FbPageStatus = { connected: boolean; pageId?: string; pageName?: string; choose?: { id: string; name: string }[]; connectedBy?: string; connectedAt?: string; test?: boolean };

const SAMPLE_KEY = "cobunk:fbpage:sample";

function read(): string | null {
  try { return localStorage.getItem(SAMPLE_KEY); } catch { return null; }
}
function write(v: string | null) {
  try { if (v === null) localStorage.removeItem(SAMPLE_KEY); else localStorage.setItem(SAMPLE_KEY, v); } catch { /* private window */ }
}

async function call<I, O>(name: string, data: I): Promise<O> {
  try {
    return (await httpsCallable<I, O>(firebase().functions, name)(data)).data;
  } catch (e) {
    throw new Error(friendly(e));
  }
}

export function useFbPage() {
  const { mode, state } = useStore();
  const acc = useAccount();
  const orgId = acc?.orgId ?? undefined;
  const [status, setStatus] = useState<FbPageStatus | undefined>(undefined);
  const sampleStatus = useCallback((): FbPageStatus => ({ connected: true, pageId: "sample", pageName: `${state.org.name} (sample Page)`, test: true }), [state.org.name]);

  useEffect(() => {
    if (mode === "local") {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setStatus(read() === "off" ? { connected: false } : sampleStatus());
      return;
    }
    if (!orgId) return;
    return onSnapshot(doc(firebase().db, "orgs", orgId, "facebook", "status"), (d) => setStatus(d.exists() ? (d.data() as FbPageStatus) : { connected: false }), () => setStatus({ connected: false }));
  }, [mode, orgId, sampleStatus]);

  /** Sends the owner to Meta's sign-in (accounts mode), or connects the sample Page. */
  const connect = useCallback(async () => {
    if (mode === "local") { write(null); setStatus(sampleStatus()); return; }
    const r = await call<{ orgId?: string; origin: string }, { url: string }>("facebookConnect", { orgId, origin: window.location.origin });
    window.location.assign(r.url);
  }, [mode, orgId, sampleStatus]);

  const pick = useCallback(async (pageId: string) => {
    if (mode === "local") return;
    await call("facebookPickPage", { orgId, pageId });
  }, [mode, orgId]);

  const disconnect = useCallback(async () => {
    if (mode === "local") { write("off"); setStatus({ connected: false }); return; }
    await call("facebookDisconnect", { orgId });
  }, [mode, orgId]);

  /** One post on the Page. Sample mode: nothing goes to Facebook, and there's no link. */
  const post = useCallback(async (text: string, photoPaths: string[]): Promise<{ url?: string; simulated: boolean }> => {
    if (mode === "local") return { simulated: true };
    const r = await call<unknown, { url: string; test?: boolean }>("facebookPost", { orgId, text, photoPaths });
    return { url: r.url, simulated: !!r.test };
  }, [mode, orgId]);

  /** The AI's version of a post. Null when the AI isn't available (sample mode, the emulator): keep CoBunk's draft. */
  const aiDraft = useCallback(async (facts: PostFacts): Promise<{ title?: string; text: string } | null> => {
    if (mode === "local") return null;
    const r = await call<unknown, { title?: string; text?: string; sample?: boolean }>("facebookDraft", { orgId, facts });
    return r.sample || !r.text ? null : { title: r.title, text: r.text };
  }, [mode, orgId]);

  return { status, mode, connect, pick, disconnect, post, aiDraft, role: acc?.role ?? "owner" };
}
