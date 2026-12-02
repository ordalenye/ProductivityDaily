"use client";

import { useEffect, useState } from "react";
import {
  AlertCircle,
  BellRing,
  CalendarSync,
  Check,
  Code2,
  Link2,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Trash2,
} from "lucide-react";
import type { PWAState } from "@/hooks/usePWA";

export interface SyncActionResult {
  ok: boolean;
  syncedCount?: number;
  singleCount?: number;
  recurringCount?: number;
  preservedCount?: number;
  error?: string;
}

interface AccountInfo {
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
}

interface SettingsTabProps {
  account: AccountInfo;
  onSignOut: () => Promise<void>;
  isDevAccount: boolean;
  devMode: boolean;
  onToggleDevMode: () => void;
  icsUrl: string;
  lastSyncedAt: string | null;
  cloudStatus: "connecting" | "connected" | "local" | "error";
  cloudError: string | null;
  onSaveIcsUrl: (url: string) => void;
  onSyncNow: (url: string) => Promise<SyncActionResult>;
  onWipeTimetable: () => Promise<void>;
  pwa: PWAState;
}

export function SettingsTab({
  account,
  onSignOut,
  isDevAccount,
  devMode,
  onToggleDevMode,
  icsUrl,
  lastSyncedAt,
  cloudStatus,
  cloudError,
  onSaveIcsUrl,
  onSyncNow,
  onWipeTimetable,
  pwa,
}: SettingsTabProps) {
  const [draftUrl, setDraftUrl] = useState(icsUrl);
  const [savedNotice, setSavedNotice] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [urlError, setUrlError] = useState<string | null>(null);
  const [confirmingWipe, setConfirmingWipe] = useState(false);
  const [wiping, setWiping] = useState(false);
  const [sendingTestPush, setSendingTestPush] = useState(false);
  const [testPushResult, setTestPushResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  useEffect(() => {
    setDraftUrl(icsUrl);
  }, [icsUrl]);

  const validateUrl = (value: string): string | null => {
    const trimmed = value.trim();
    if (!trimmed) return "Please enter your Outlook .ics calendar URL.";
    try {
      const parsed = new URL(trimmed.replace(/^webcal:\/\//i, "https://"));
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
        return "URL must start with https://, http://, or webcal://.";
      }
      return null;
    } catch {
      return "Enter a valid calendar URL (e.g. https://outlook.office365.com/.../calendar.ics).";
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const error = validateUrl(draftUrl);
    if (error) {
      setUrlError(error);
      return;
    }
    setUrlError(null);
    setSyncError(null);
    onSaveIcsUrl(draftUrl.trim());
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2500);
  };

  const handleSync = async () => {
    const candidate = draftUrl.trim() || icsUrl.trim();
    const error = validateUrl(candidate);
    if (error) {
      setUrlError(error);
      return;
    }

    setUrlError(null);
    setSyncError(null);
    setSyncMessage(null);

    if (candidate !== icsUrl) {
      onSaveIcsUrl(candidate);
    }

    setSyncing(true);
    try {
      const result = await onSyncNow(candidate);
      if (result.ok) {
        const count = result.syncedCount ?? 0;
        const details: string[] = [];
        if (result.singleCount) details.push(`${result.singleCount} single`);
        if (result.recurringCount) {
          details.push(`${result.recurringCount} recurring`);
        }
        const detailSuffix =
          details.length > 0 ? ` (${details.join(", ")})` : "";
        const preservedSuffix =
          result.preservedCount && result.preservedCount > 0
            ? ` · ${result.preservedCount} logged status${
                result.preservedCount === 1 ? "" : "es"
              } preserved`
            : "";

        setSyncMessage(
          `Synced ${count} event${count === 1 ? "" : "s"}${detailSuffix}${preservedSuffix}.`
        );
      } else {
        setSyncError(result.error || "Failed to sync calendar.");
      }
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <header>
        <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
          Account &amp; Calendar
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-zinc-50">
          Settings
        </h1>
      </header>

      {/* Signed-in Google Account */}
      <section className="rounded-2xl border border-white/[0.08] bg-zinc-900/80 p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            {account.photoURL ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={account.photoURL}
                alt={account.displayName || "Profile"}
                referrerPolicy="no-referrer"
                className="h-10 w-10 shrink-0 rounded-full border border-white/15 object-cover"
              />
            ) : (
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-indigo-500/20 text-sm font-semibold text-indigo-200 ring-1 ring-indigo-400/30">
                {(account.displayName || account.email || "U")
                  .charAt(0)
                  .toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <p className="truncate text-sm font-semibold text-zinc-100">
                  {account.displayName || "Signed-in Student"}
                </p>
                {isDevAccount && (
                  <span className="shrink-0 rounded-md border border-amber-400/35 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-300">
                    Dev
                  </span>
                )}
              </div>
              <p className="truncate text-xs text-zinc-400">
                {account.email || "Google Account"}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-white/10 bg-zinc-950/80 px-3 py-2 text-xs font-medium text-zinc-300 transition active:scale-[0.98] hover:border-rose-500/30 hover:text-rose-200"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>
      </section>

      {/* Developer Mode Toggle (visible only to allowlisted dev accounts) */}
      {isDevAccount && (
        <section className="rounded-2xl border border-amber-400/25 bg-amber-500/[0.07] p-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-300 ring-1 ring-amber-400/30">
                <Code2 className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-xs font-semibold text-amber-100">
                  Developer Mode
                </h2>
                <p className="mt-0.5 text-[11px] leading-relaxed text-zinc-400">
                  Unlock test push notifications and PWA diagnostics. Starts off
                  automatically.
                </p>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={devMode}
              aria-label="Toggle Developer Mode"
              onClick={onToggleDevMode}
              className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors ${
                devMode
                  ? "border-amber-400/50 bg-amber-500"
                  : "border-white/15 bg-zinc-800"
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                  devMode ? "translate-x-6" : "translate-x-1"
                }`}
              />
            </button>
          </div>
        </section>
      )}

      {/* Outlook .ics Calendar Sync */}
      <section className="rounded-2xl border border-white/[0.08] bg-zinc-900/80 p-5">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-300 ring-1 ring-sky-400/25">
            <CalendarSync className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">
              Outlook Calendar (.ics)
            </h2>
            <p className="mt-0.5 text-xs leading-relaxed text-zinc-400">
              Paste your university Outlook published ICS feed URL to import
              single and recurring lectures, tutorials, workshops, and labs.
            </p>
          </div>
        </div>

        <form onSubmit={handleSave} className="mt-4 space-y-3">
          <div>
            <label
              htmlFor="outlook-ics-url"
              className="mb-1.5 block text-xs font-medium text-zinc-300"
            >
              Outlook .ics Calendar URL
            </label>
            <div className="relative">
              <Link2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <input
                id="outlook-ics-url"
                type="url"
                inputMode="url"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={draftUrl}
                onChange={(e) => {
                  setDraftUrl(e.target.value);
                  if (urlError) setUrlError(null);
                  if (syncError) setSyncError(null);
                }}
                placeholder="https://outlook.office365.com/owa/calendar/.../calendar.ics"
                className="w-full rounded-xl border border-white/10 bg-zinc-950/90 py-3 pl-10 pr-3.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-indigo-400/60 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
              />
            </div>
            {urlError && (
              <p className="mt-1.5 text-xs text-rose-400">{urlError}</p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="submit"
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-white/10 bg-zinc-800/90 px-4 py-2.5 text-xs font-semibold text-zinc-100 transition active:scale-[0.98] hover:bg-zinc-700"
            >
              {savedNotice ? (
                <>
                  <Check className="h-4 w-4 text-emerald-400" />
                  Saved
                </>
              ) : (
                "Save URL"
              )}
            </button>

            <button
              type="button"
              disabled={syncing}
              onClick={handleSync}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-indigo-500 px-4 py-2.5 text-xs font-semibold text-white shadow-md shadow-indigo-500/20 transition active:scale-[0.98] hover:bg-indigo-400 disabled:opacity-60"
            >
              <RefreshCw
                className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`}
              />
              {syncing ? "Syncing..." : "Sync Now"}
            </button>
          </div>
        </form>

        {syncMessage && (
          <p className="mt-3 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
            {syncMessage}
          </p>
        )}

        {syncError && (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 py-2.5 text-xs text-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <span>{syncError}</span>
          </div>
        )}

        <div className="mt-3.5 flex items-center justify-between border-t border-white/[0.06] pt-3 text-[11px] text-zinc-400">
          <span>Last synced</span>
          <span className="font-medium text-zinc-300">
            {lastSyncedAt ?? "Not synced yet"}
          </span>
        </div>
      </section>

      {/* Developer Tools: PWA Diagnostics & Test Push (only when Dev Mode is active) */}
      {devMode && (
        <section className="rounded-2xl border border-amber-400/20 bg-zinc-900/80 p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              <h2 className="text-sm font-semibold text-zinc-100">
                PWA &amp; Service Worker Status
              </h2>
            </div>
            <span className="rounded-md border border-amber-400/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-300">
              Dev
            </span>
          </div>

          <dl className="mt-3.5 divide-y divide-white/[0.06] text-xs">
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-zinc-400">Cloud Storage (Firestore)</dt>
              <dd className="flex items-center gap-1.5 font-medium text-zinc-200">
                <span
                  className={`h-2 w-2 rounded-full ${
                    cloudStatus === "connected"
                      ? "bg-emerald-400"
                      : cloudStatus === "error"
                        ? "bg-rose-400"
                        : "bg-amber-400"
                  }`}
                />
                {cloudStatus === "connected"
                  ? "Connected"
                  : cloudStatus === "connecting"
                    ? "Connecting..."
                    : cloudStatus === "error"
                      ? "Sync Error (Local Fallback)"
                      : "Local Only"}
              </dd>
            </div>

            {cloudStatus === "error" && cloudError && (
              <div className="py-2">
                <p className="rounded-lg border border-rose-500/25 bg-rose-500/10 px-2.5 py-1.5 text-[11px] leading-relaxed text-rose-200">
                  {cloudError}
                </p>
              </div>
            )}

            <div className="flex items-center justify-between py-2.5">
              <dt className="text-zinc-400">Service Worker</dt>
              <dd className="flex items-center gap-1.5 font-medium text-zinc-200">
                <span
                  className={`h-2 w-2 rounded-full ${
                    pwa.swStatus === "registered"
                      ? "bg-emerald-400"
                      : pwa.swStatus === "error"
                        ? "bg-rose-400"
                        : "bg-amber-400"
                  }`}
                />
                {pwa.swStatus === "registered"
                  ? `Active (${pwa.swState ?? "ready"})`
                  : pwa.swStatus === "registering"
                    ? "Registering..."
                    : pwa.swStatus === "unsupported"
                      ? "Unsupported"
                      : "Error"}
              </dd>
            </div>

            <div className="flex items-center justify-between py-2.5">
              <dt className="text-zinc-400">Display Mode</dt>
              <dd className="font-medium text-zinc-200">
                {pwa.isStandalone ? "Standalone (Home Screen)" : "Browser Tab"}
              </dd>
            </div>

            <div className="flex items-center justify-between py-2.5">
              <dt className="text-zinc-400">Push Notifications</dt>
              <dd className="font-medium capitalize text-zinc-200">
                {pwa.notificationPermission}
              </dd>
            </div>
          </dl>

          {/* Send Test Web Push Notification button */}
          <div className="mt-3.5 space-y-2">
            <button
              type="button"
              disabled={sendingTestPush}
              onClick={async () => {
                setSendingTestPush(true);
                setTestPushResult(null);
                try {
                  const res = await pwa.sendServerTestNotification();
                  setTestPushResult(res);
                } finally {
                  setSendingTestPush(false);
                }
              }}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-amber-400/35 bg-amber-500/15 px-4 py-2.5 text-xs font-semibold text-amber-200 transition active:scale-[0.98] hover:bg-amber-500/25 disabled:opacity-60"
            >
              <BellRing className="h-4 w-4" />
              {sendingTestPush ? "Sending Push..." : "Send Test Notification"}
            </button>

            {testPushResult && (
              <p
                className={`rounded-xl border px-3 py-2 text-xs leading-relaxed ${
                  testPushResult.ok
                    ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-200"
                    : "border-rose-500/25 bg-rose-500/10 text-rose-200"
                }`}
              >
                {testPushResult.message}
              </p>
            )}
          </div>
        </section>
      )}

      {/* Install on iPhone tip (shown when running in a browser tab) */}
      {!pwa.isStandalone && (
        <section className="rounded-2xl border border-white/[0.08] bg-zinc-900/70 p-4">
          <div className="flex items-start gap-2.5 text-[11px] leading-relaxed text-zinc-400">
            <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-indigo-300" />
            <p>
              To install on iPhone: open in Safari, tap{" "}
              <span className="font-semibold text-zinc-200">Share</span>, then
              select{" "}
              <span className="font-semibold text-zinc-200">
                Add to Home Screen
              </span>
              .
            </p>
          </div>
        </section>
      )}

      {/* Wipe Timetable */}
      <section className="rounded-2xl border border-rose-500/20 bg-rose-950/15 p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-xs font-semibold text-rose-200">
              Wipe Timetable
            </h2>
            <p className="mt-0.5 text-[11px] leading-relaxed text-zinc-400">
              Remove all sessions, attendance logs, and the linked calendar URL
              from this account so you can reset or import a different
              timetable.
            </p>
          </div>
          {!confirmingWipe && (
            <button
              type="button"
              onClick={() => setConfirmingWipe(true)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-200 transition active:scale-[0.98] hover:bg-rose-500/25"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Wipe
            </button>
          )}
        </div>

        {confirmingWipe && (
          <div className="mt-3 rounded-xl border border-rose-500/25 bg-zinc-950/80 p-3">
            <p className="text-xs font-medium text-rose-200">
              Wipe your entire timetable from this account?
            </p>
            <p className="mt-0.5 text-[11px] text-zinc-400">
              This deletes all saved sessions and clears your synced .ics URL.
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={wiping}
                onClick={() => setConfirmingWipe(false)}
                className="flex min-h-[38px] items-center justify-center rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-300 transition active:scale-[0.98] hover:text-zinc-100 disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={wiping}
                onClick={async () => {
                  setWiping(true);
                  try {
                    await onWipeTimetable();
                    setDraftUrl("");
                    setSyncMessage(null);
                    setSyncError(null);
                    setUrlError(null);
                    setConfirmingWipe(false);
                  } finally {
                    setWiping(false);
                  }
                }}
                className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-rose-500 px-3 py-2 text-xs font-semibold text-white transition active:scale-[0.98] hover:bg-rose-400 disabled:opacity-60"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {wiping ? "Wiping..." : "Confirm Wipe"}
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
