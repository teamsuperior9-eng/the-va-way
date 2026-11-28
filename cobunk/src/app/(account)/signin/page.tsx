"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from "firebase/auth";
import { cloudEnabled, firebase, usingEmulator } from "@/lib/cloud/firebase";
import { useAccount } from "@/lib/cloud/auth";
import { validEmail } from "@/lib/cloud/team";

type Mode = "signin" | "create" | "reset";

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
    "auth/popup-blocked": "Your browser blocked the Google window. Allow pop-ups for this site and try again.",
  };
  return known[code] ?? "Something went wrong signing in. Try again.";
}

export default function SignInPage() {
  const acc = useAccount();
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const signedIn = !!(acc?.ready && acc.user);
  useEffect(() => {
    if (!acc?.ready || !acc.user || busy) return;
    // Your team's app first; members of a house go to their member app; anyone else picks at /start.
    router.replace(acc.memberships.length ? "/today" : acc.homes.length ? "/my" : acc.partnerHomes.length ? "/partner" : "/start");
  }, [acc?.ready, acc?.user, acc?.memberships.length, acc?.homes.length, acc?.partnerHomes.length, busy, router]);

  if (!cloudEnabled) {
    return (
      <section className="card flex flex-col gap-3">
        <h2>Sample company</h2>
        <p className="muted text-[14.5px]">Accounts aren&apos;t turned on in this copy of CoBunk. It runs on a made-up company, Sunrise Co-Living, saved in this browser.</p>
        <Link className="btn pri self-start" href="/today">Open the sample company</Link>
      </section>
    );
  }

  if (!acc?.ready || signedIn) {
    return <section className="card muted text-center text-[14.5px]" role="status">Checking your account…</section>;
  }

  const go = async (fn: () => Promise<void>) => {
    setError(null);
    setNote(null);
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      if ((e as { code?: string })?.code !== "auth/popup-closed-by-user") setError(authMessage(e));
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
    return go(async () => {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    });
  };

  const google = () => go(async () => {
    await signInWithPopup(firebase().auth, new GoogleAuthProvider());
  });

  return (
    <section className="card flex flex-col gap-4">
      <div>
        <h2>{mode === "create" ? "Create your account" : mode === "reset" ? "Reset your password" : "Sign in"}</h2>
        <p className="muted text-[14px]">
          {mode === "create" ? "Then set up your company or join your team's." : mode === "reset" ? "We'll email you a link to choose a new password." : "Welcome back."}
        </p>
      </div>

      {mode !== "reset" ? (
        <>
          <button className="btn" type="button" onClick={google} disabled={busy}>
            <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" /><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" /><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" /><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" /></svg>
            Continue with Google
          </button>
          <div className="faint flex items-center gap-3 text-[12px] font-bold uppercase tracking-[.08em]">
            <span className="h-px flex-1 bg-[var(--line)]" />or<span className="h-px flex-1 bg-[var(--line)]" />
          </div>
        </>
      ) : null}

      <form className="flex flex-col gap-3" onSubmit={submit} noValidate>
        {mode === "create" ? (
          <label className="field">
            Your name
            <input className="input" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
        ) : null}
        <label className="field">
          Email
          <input className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        {mode !== "reset" ? (
          <label className="field">
            Password
            <input
              className="input"
              type="password"
              autoComplete={mode === "create" ? "new-password" : "current-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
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
            By creating an account, you agree to CoBunk&apos;s <a href="/terms" target="_blank" rel="noreferrer" className="underline">Terms of Service</a> and{" "}
            <a href="/privacy" target="_blank" rel="noreferrer" className="underline">Privacy Policy</a>.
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
      {usingEmulator ? <p className="faint text-[12px]">Local test mode: accounts and data live in the Firebase emulators on this computer.</p> : null}
    </section>
  );
}
