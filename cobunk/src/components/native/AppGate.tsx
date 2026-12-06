"use client";

// The iPhone / Android apps' front door (docs/MEMBER_APP.md): their own sign-in, since each app holds
// only its own screens. The member app's build shows it at /, /signin, /start, /today and /partner;
// the partner app's at /, /signin, /start, /today and /my, so every place the shared code sends
// someone lands here. NATIVE_APP_KIND says which app this is.
//
//   signed out          sign in, create an account (members and partners are invited by email) or reset the password
//   a member / partner  straight to their screens (/my or /partner)
//   invited             confirm the email if needed, then "Open my member app" / "Open my partner portal"
//   anyone else         "This app is for members" (or referral partners), with a link to CoBunk on the web
//
// Email and password only: Google's pop-up sign-in can't run inside an app.

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  updateProfile,
} from "firebase/auth";
import { cloudEnabled, firebase } from "@/lib/cloud/firebase";
import { AuthProvider, useAuth } from "@/lib/cloud/auth";
import { acceptCaseworkerInvite, acceptResidentInvite, deleteCaseworkerInvite, deleteResidentInvite } from "@/lib/cloud/sync";
import { validEmail } from "@/lib/cloud/team";
import { Logo } from "@/components/Icon";
import { APP_HOME, NATIVE_APP_KIND, PUBLIC_APP_ORIGIN, inAppPathFor, openExternal } from "@/lib/native-app";
import "@/app/globals.css";

type Mode = "signin" | "create" | "reset";

const PARTNER = NATIVE_APP_KIND === "partner";
const HOME = APP_HOME[NATIVE_APP_KIND];

/** The words that differ between the member app and the partner app. */
const COPY = PARTNER
  ? {
    name: "CoBunk Partners",
    tagline: "Refer clients, follow each step to a home, and see open beds.",
    invitedEmail: "Use the email the house invited.",
    inviteSub: "Referrals, your clients and open beds",
    open: "Open my partner portal",
    opening: "Opening your partner portal…",
    notForYou: "This app is for referral partners",
    notForYouText: "It's for caseworkers and others who refer clients to a CoBunk house.",
    askInvite: "Ask the house you work with to invite this email to the partner portal.",
    noInviteFor: "There's no partner invite for",
  }
  : {
    name: "CoBunk",
    tagline: "Your rent, house rules and repairs, in one place.",
    invitedEmail: "Use the email your house invited.",
    inviteSub: "Your rent, house rules and repairs",
    open: "Open my member app",
    opening: "Opening your member app…",
    notForYou: "This app is for members",
    notForYouText: "It's for people renting a room in a CoBunk house.",
    askInvite: "Ask your house manager to invite this email to the member app.",
    noInviteFor: "There's no member invite for",
  };

function authMessage(e: unknown) {
  const code = (e as { code?: string })?.code ?? "";
  const known: Record<string, string> = {
    "auth/invalid-credential": "That email and password don't match an account.",
    "auth/wrong-password": "That email and password don't match an account.",
    "auth/user-not-found": "That email and password don't match an account.",
    "auth/email-already-in-use": "There's already an account with that email. Sign in instead.",
    "auth/weak-password": "Use a longer password: at least 8 characters.",
    "auth/invalid-email": "That email address doesn't look right.",
    "auth/too-many-requests": "Too many tries. Wait a few minutes, or reset your password.",
    "auth/network-request-failed": "Can't reach the sign-in service. Check your connection.",
  };
  return known[code] ?? "Something went wrong signing in. Try again.";
}

export function AppGate() {
  if (!cloudEnabled) {
    return <Frame><p className="card muted text-center text-[14.5px]">This copy of the app isn&apos;t connected to CoBunk. Build it with the CoBunk settings (docs/MEMBER_APP.md).</p></Frame>;
  }
  return (
    <AuthProvider>
      <Frame><Gate /></Frame>
    </AuthProvider>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[var(--paper)] px-4 py-10">
      <div className="mx-auto flex w-full max-w-[460px] flex-col gap-6">
        <div className="flex items-center gap-3 self-center">
          <Logo />
          <span className="h text-[22px]">{COPY.name}</span>
        </div>
        {children}
      </div>
    </div>
  );
}

function Gate() {
  const acc = useAuth();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Somewhere this app's screens can open: a member's homes, or a partner's.
  const mine = PARTNER ? acc.partnerHomes.length > 0 : acc.homes.length > 0;

  // The app serves its start page for any address it has no file for, so a page reloaded at, say,
  // /my/rent opens here first: go on to the screen that was asked for.
  useEffect(() => {
    const { pathname, search } = window.location;
    // /pay and /sign are the app's own pages; /pay/{token} (a link written for the website) moves to /pay?token=.
    const target = /^\/(pay|sign)$/.test(pathname) ? `${pathname}${search}` : /^\/(my|partner|pay|sign)\//.test(`${pathname}/`) ? inAppPathFor(`${PUBLIC_APP_ORIGIN}${pathname}${search}`) : null;
    if (target) router.replace(target);
  }, [router]);

  useEffect(() => {
    if (acc.ready && acc.user && mine && !/^\/(my|partner|pay|sign)(\/|$)/.test(window.location.pathname)) router.replace(HOME);
  }, [acc.ready, acc.user, mine, router]);

  if (!acc.ready) return <section className="card muted text-center text-[14.5px]" role="status">Checking your account…</section>;
  if (!acc.user) return <SignIn />;
  if (mine) return <section className="card muted text-center text-[14.5px]" role="status">{COPY.opening}</section>;

  const { user, me, refresh, signOut } = acc;
  const invites = PARTNER ? acc.partnerInvites : acc.memberInvites;
  const needsVerify = !user.emailVerified && user.providerData.some((p) => p.providerId === "password");
  const run = async (key: string, fn: () => Promise<void>) => {
    setError(null);
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      setError((e as { code?: string })?.code === "permission-denied"
        ? needsVerify ? `Confirm your email first, then open your ${PARTNER ? "partner portal" : "member app"}.` : "That didn't work. Ask the house to check the invite."
        : "Something went wrong. Try again.");
    } finally {
      setBusy(null);
    }
  };

  if (invites.length && me) {
    return (
      <section className="card flex flex-col gap-3">
        <h2>Your invite</h2>
        {needsVerify ? (
          <div className="rounded-[12px] bg-[var(--gold-l)] p-3 text-[13.5px] text-[var(--gold-ink)]">
            <b>Confirm your email first.</b> We sent a link to {me.email}. Open it, then come back here.
            <div className="mt-2 flex flex-wrap gap-2">
              <button className="btn sm" disabled={!!busy} onClick={() => run("reload", async () => { await user.reload(); await refresh(); })}>I&apos;ve confirmed it</button>
              <button className="btn sm" disabled={!!busy} onClick={() => run("resend", async () => { await sendEmailVerification(user); })}>Send the link again</button>
            </div>
          </div>
        ) : null}
        {invites.map((i) => (
          <div key={i.orgId} className="flex flex-wrap items-center gap-3 rounded-[12px] border border-[var(--line)] p-3">
            <div className="min-w-0 flex-1">
              <b className="block">{i.orgName}</b>
              <span className="muted text-[13px]">{COPY.inviteSub}</span>
            </div>
            <button className="btn sm" disabled={!!busy} onClick={() => run(`no-${i.orgId}`, async () => {
              await (PARTNER ? deleteCaseworkerInvite(firebase().db, i.orgId, i.email) : deleteResidentInvite(firebase().db, i.orgId, i.email));
              await refresh();
            })}>Decline</button>
            <button className="btn sm pri" disabled={!!busy || needsVerify} onClick={() => run(`join-${i.orgId}`, async () => {
              if (PARTNER) await acceptCaseworkerInvite(firebase().db, me, i as (typeof acc.partnerInvites)[number]);
              else {
                await acceptResidentInvite(firebase().db, me, i as (typeof acc.memberInvites)[number]);
                localStorage.setItem(`cobunk:home:${user.uid}`, i.orgId);
              }
              await refresh();
            })}>
              {busy === `join-${i.orgId}` ? "Opening…" : COPY.open}
            </button>
          </div>
        ))}
        {error ? <p role="alert" className="text-[13.5px] font-semibold text-[#b42318]">{error}</p> : null}
        <button className="muted self-start py-2 text-[13.5px] underline" onClick={() => signOut()}>Sign out</button>
      </section>
    );
  }

  return (
    <section className="card flex flex-col gap-3">
      <h2>{COPY.notForYou}</h2>
      <p className="muted text-[14.5px]">
        {COPY.notForYouText} {me?.email ? <>{COPY.noInviteFor} <b>{me.email}</b> yet. </> : null}
        {COPY.askInvite}
      </p>
      {acc.memberships.length || (PARTNER ? acc.homes.length : acc.partnerHomes.length) ? (
        <button className="btn self-start" onClick={() => openExternal(`${PUBLIC_APP_ORIGIN}/signin`)}>Open CoBunk on the web</button>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <button className="btn sm" disabled={!!busy} onClick={() => run("check", async () => { await refresh(); })}>{busy === "check" ? "Checking…" : "Check again"}</button>
        <button className="btn sm" onClick={() => signOut()}>Sign out</button>
      </div>
      {error ? <p role="alert" className="text-[13.5px] font-semibold text-[#b42318]">{error}</p> : null}
    </section>
  );
}

function SignIn() {
  const acc = useAuth();
  const [mode, setMode] = useState<Mode>("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const go = async (fn: () => Promise<void>) => {
    setError(null);
    setNote(null);
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setError(authMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const { auth } = firebase();
    if (!validEmail(email)) return setError("Enter your email address.");
    if (mode === "reset") {
      return go(async () => {
        await sendPasswordResetEmail(auth, email.trim());
        setNote("If there's an account for that email, we sent a link to reset the password.");
        setMode("signin");
      });
    }
    if (mode === "create") {
      if (!name.trim()) return setError("Enter your name.");
      if (password.length < 8) return setError("Use a longer password: at least 8 characters.");
      return go(async () => {
        const { user } = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await updateProfile(user, { displayName: name.trim() });
        await sendEmailVerification(user).catch(() => undefined);
        await acc.refresh();
      });
    }
    return go(async () => { await signInWithEmailAndPassword(auth, email.trim(), password); });
  };

  return (
    <section className="card flex flex-col gap-4">
      <div>
        <h2>{mode === "create" ? "Create your account" : mode === "reset" ? "Reset your password" : "Sign in"}</h2>
        <p className="muted text-[14px]">
          {mode === "create" ? COPY.invitedEmail : mode === "reset" ? "We'll email you a link to choose a new password." : COPY.tagline}
        </p>
      </div>
      <form className="flex flex-col gap-3" onSubmit={submit} noValidate>
        {mode === "create" ? (
          <label className="field">
            Your name
            <input className="input" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
        ) : null}
        <label className="field">
          Email
          <input className="input" type="email" inputMode="email" autoCapitalize="none" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        {mode !== "reset" ? (
          <label className="field">
            Password
            <input className="input" type="password" autoComplete={mode === "create" ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} />
            {mode === "create" ? <span className="faint text-[12px] font-semibold">At least 8 characters.</span> : null}
          </label>
        ) : null}
        {error ? <p role="alert" className="text-[13.5px] font-semibold text-[#b42318]">{error}</p> : null}
        {note ? <p role="status" className="text-[13.5px] font-semibold text-[var(--acc-ink)]">{note}</p> : null}
        <button className="btn pri" type="submit" disabled={busy}>
          {busy ? "One moment…" : mode === "create" ? "Create account" : mode === "reset" ? "Send the link" : "Sign in"}
        </button>
        {mode === "create" ? (
          <p className="faint text-[12.5px]">
            By creating an account, you agree to CoBunk&apos;s{" "}
            <button type="button" className="underline" onClick={() => openExternal(`${PUBLIC_APP_ORIGIN.replace("app.", "")}/terms`)}>Terms of Service</button> and{" "}
            <button type="button" className="underline" onClick={() => openExternal(`${PUBLIC_APP_ORIGIN.replace("app.", "")}/privacy`)}>Privacy Policy</button>.
          </p>
        ) : null}
      </form>
      <div className="flex flex-wrap justify-between gap-x-2 text-[13.5px]">
        {mode === "signin" ? (
          <>
            <button className="py-2.5 font-bold underline" onClick={() => { setMode("create"); setError(null); }}>Create an account</button>
            <button className="muted py-2.5 underline" onClick={() => { setMode("reset"); setError(null); }}>Forgot your password?</button>
          </>
        ) : (
          <button className="py-2.5 font-bold underline" onClick={() => { setMode("signin"); setError(null); }}>Back to sign in</button>
        )}
      </div>
    </section>
  );
}
