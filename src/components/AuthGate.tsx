"use client";

import { CalendarCheck2, ShieldCheck } from "lucide-react";

interface AuthGateProps {
  loading: boolean;
  signingIn: boolean;
  error: string | null;
  onSignIn: () => Promise<void>;
}

export function AuthGate({
  loading,
  signingIn,
  error,
  onSignIn,
}: AuthGateProps) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-between bg-zinc-950 px-6 py-12 text-zinc-50 md:border-x md:border-white/[0.06]">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 mx-auto h-64 max-w-md bg-gradient-to-b from-indigo-500/15 via-indigo-500/5 to-transparent"
      />

      <div className="pt-safe relative z-10 flex flex-1 flex-col items-center justify-center text-center">
        {/* App emblem */}
        <div className="flex h-20 w-20 items-center justify-center rounded-3xl border border-indigo-400/30 bg-gradient-to-br from-indigo-500/25 via-zinc-900 to-emerald-500/15 shadow-2xl shadow-indigo-500/20">
          <CalendarCheck2 className="h-10 w-10 text-indigo-300" />
        </div>

        <h1 className="mt-6 text-2xl font-bold tracking-tight text-zinc-50">
          ProductivityDaily
        </h1>
        <p className="mt-2 max-w-xs text-sm leading-relaxed text-zinc-400">
          Your personal university timetable, attendance tracker, catch-up queue,
          and morning push briefings.
        </p>

        {/* Sign-in card */}
        <div className="mt-8 w-full rounded-2xl border border-white/[0.08] bg-zinc-900/80 p-5 text-left">
          {loading ? (
            <div className="flex items-center justify-center py-4 text-xs text-zinc-400">
              Checking your account...
            </div>
          ) : (
            <>
              <button
                type="button"
                disabled={signingIn}
                onClick={onSignIn}
                className="flex min-h-[48px] w-full items-center justify-center gap-3 rounded-xl bg-white px-4 py-3 text-sm font-semibold text-zinc-950 shadow-lg shadow-black/30 transition active:scale-[0.98] hover:bg-zinc-100 disabled:opacity-60"
              >
                <svg
                  className="h-5 w-5"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    fill="#4285F4"
                    d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                  />
                </svg>
                {signingIn ? "Signing in..." : "Continue with Google"}
              </button>

              {error && (
                <p className="mt-3 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                  {error}
                </p>
              )}

              <div className="mt-4 flex items-start gap-2.5 text-[11px] leading-relaxed text-zinc-400">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <p>
                  Each Google account gets its own private timetable, attendance
                  history, catch-up queue, and morning push notifications synced
                  across devices.
                </p>
              </div>
            </>
          )}
        </div>
      </div>

      <p className="pb-safe relative z-10 text-center text-[11px] text-zinc-500">
        Sign in to sync your Outlook calendar &amp; attendance
      </p>
    </div>
  );
}
