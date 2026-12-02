"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  BarChart3,
  CalendarCheck2,
  CheckCircle2,
  PlayCircle,
  Settings,
  X,
} from "lucide-react";
import type {
  AttendanceStatus,
  SyncCalendarResponse,
  TabKey,
  TimetableSession,
} from "@/types/timetable";
import { createMockTimetable } from "@/data/mockTimetable";
import {
  mergeSyncedSessions,
  normalizeAttendanceStatus,
} from "@/lib/mergeSessions";
import {
  loadCloudState,
  saveSessionsBatchToCloud,
  saveUserSettingsToCloud,
  upsertSessionNotesInCloud,
  upsertSessionStatusInCloud,
} from "@/lib/firestoreStore";
import { usePWA } from "@/hooks/usePWA";
import { TodayTab } from "./TodayTab";
import { CatchUpTab } from "./CatchUpTab";
import { StatsTab } from "./StatsTab";
import { SettingsTab, type SyncActionResult } from "./SettingsTab";

const STORAGE_KEYS = {
  sessions: "proddaily_sessions_v1",
  icsUrl: "proddaily_ics_url_v1",
  lastSynced: "proddaily_last_synced_v1",
};

const VALID_TABS: TabKey[] = ["today", "catch-up", "stats", "settings"];

interface ToastState {
  id: number;
  variant: "success" | "error";
  title: string;
  subtitle?: string;
}

export function ProductivityApp() {
  const [activeTab, setActiveTab] = useState<TabKey>("today");
  const [sessions, setSessions] = useState<TimetableSession[]>(() =>
    createMockTimetable()
  );
  const [icsUrl, setIcsUrl] = useState<string>("");
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [cloudStatus, setCloudStatus] = useState<
    "connecting" | "connected" | "local" | "error"
  >("connecting");
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  const sessionsRef = useRef<TimetableSession[]>(sessions);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    sessionsRef.current = sessions;
  }, [sessions]);

  const showToast = useCallback(
    (variant: "success" | "error", title: string, subtitle?: string) => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
      setToast({ id: Date.now(), variant, title, subtitle });
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
      }, 4500);
    },
    []
  );

  const pwa = usePWA();

  // 1. Hydrate from localStorage for instant first paint, then hydrate from Firestore
  useEffect(() => {
    let cancelled = false;

    try {
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get("tab") as TabKey | null;
      if (tabParam && VALID_TABS.includes(tabParam)) {
        setActiveTab(tabParam);
      }

      const storedSessions = window.localStorage.getItem(STORAGE_KEYS.sessions);
      if (storedSessions) {
        const parsed = JSON.parse(storedSessions) as TimetableSession[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          const normalized = parsed.map((item) => ({
            ...item,
            status: normalizeAttendanceStatus(item.status),
          }));
          setSessions(normalized);
          sessionsRef.current = normalized;
        }
      }

      const storedUrl = window.localStorage.getItem(STORAGE_KEYS.icsUrl);
      if (storedUrl) setIcsUrl(storedUrl);

      const storedSync = window.localStorage.getItem(STORAGE_KEYS.lastSynced);
      if (storedSync) setLastSyncedAt(storedSync);
    } catch {
      // Ignore localStorage read errors
    } finally {
      setHydrated(true);
    }

    // Load persistent cloud state from Firestore
    loadCloudState()
      .then((cloud) => {
        if (cancelled) return;
        if (!cloud.connected) {
          setCloudStatus("local");
          return;
        }

        setCloudStatus("connected");
        setCloudError(null);

        if (cloud.settings?.icsUrl) {
          setIcsUrl(cloud.settings.icsUrl);
        }
        if (cloud.settings?.lastSyncedAt) {
          setLastSyncedAt(cloud.settings.lastSyncedAt);
        }
        if (cloud.sessions.length > 0) {
          setSessions(cloud.sessions);
          sessionsRef.current = cloud.sessions;
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setCloudStatus("error");
          setCloudError(err instanceof Error ? err.message : String(err));
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Persist local cache
  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(
        STORAGE_KEYS.sessions,
        JSON.stringify(sessions)
      );
    } catch {
      // Ignore storage quota issues
    }
  }, [sessions, hydrated]);

  const handleSetStatus = (id: string, status: AttendanceStatus) => {
    const target = sessionsRef.current.find((s) => s.id === id);

    setSessions((prev) =>
      prev.map((session) =>
        session.id === id ? { ...session, status } : session
      )
    );

    if (target) {
      upsertSessionStatusInCloud(target, status)
        .then((saved) => {
          if (saved) setCloudStatus("connected");
        })
        .catch(() => {
          setCloudStatus("error");
        });
    }
  };

  const handleUpdateNotes = (id: string, notes: string) => {
    const target = sessionsRef.current.find((s) => s.id === id);

    setSessions((prev) =>
      prev.map((session) =>
        session.id === id ? { ...session, notes } : session
      )
    );

    if (target) {
      upsertSessionNotesInCloud(target, notes)
        .then((saved) => {
          if (saved) setCloudStatus("connected");
        })
        .catch(() => {
          setCloudStatus("error");
        });
    }
  };

  const handleSaveIcsUrl = (url: string) => {
    setIcsUrl(url);
    try {
      window.localStorage.setItem(STORAGE_KEYS.icsUrl, url);
    } catch {
      // Ignore
    }

    saveUserSettingsToCloud({ icsUrl: url })
      .then((saved) => {
        if (saved) setCloudStatus("connected");
      })
      .catch(() => {
        setCloudStatus("error");
      });
  };

  const handleSyncNow = async (url: string): Promise<SyncActionResult> => {
    try {
      const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const response = await fetch("/api/sync-calendar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url, timeZone }),
      });

      const payload = (await response.json()) as Partial<SyncCalendarResponse> & {
        error?: string;
      };

      if (!response.ok || !Array.isArray(payload.events)) {
        const errorMessage =
          payload.error || "Could not sync calendar from that URL.";
        showToast("error", "Calendar Sync Failed", errorMessage);
        return { ok: false, error: errorMessage };
      }

      const prevSessions = sessionsRef.current;
      const staleMockIds = prevSessions
        .filter(
          (s) =>
            s.source === "mock" ||
            s.id.startsWith("today-") ||
            s.id.startsWith("past-")
        )
        .map((s) => s.id);

      const { merged, preservedCount } = mergeSyncedSessions(
        prevSessions,
        payload.events
      );

      setSessions(merged);
      sessionsRef.current = merged;

      const syncedCount = payload.syncedCount ?? payload.events.length;
      const singleCount = payload.singleCount ?? 0;
      const recurringCount = payload.recurringCount ?? 0;

      const formatted = new Date().toLocaleTimeString("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
      });
      const label = `Today at ${formatted}`;
      setLastSyncedAt(label);
      try {
        window.localStorage.setItem(STORAGE_KEYS.lastSynced, label);
      } catch {
        // Ignore
      }

      // Persist synced events & settings to Firestore
      try {
        await Promise.all([
          saveUserSettingsToCloud({ icsUrl: url, lastSyncedAt: label }),
          saveSessionsBatchToCloud(merged, { removeIds: staleMockIds }),
        ]);
        setCloudStatus("connected");
      } catch {
        setCloudStatus("error");
      }

      const subtitleParts: string[] = [];
      if (singleCount > 0) subtitleParts.push(`${singleCount} single`);
      if (recurringCount > 0) subtitleParts.push(`${recurringCount} recurring`);
      if (preservedCount > 0) {
        subtitleParts.push(`${preservedCount} logged preserved`);
      }

      showToast(
        "success",
        `Synced ${syncedCount} event${syncedCount === 1 ? "" : "s"}`,
        subtitleParts.length > 0 ? subtitleParts.join(" · ") : "Saved to Firestore"
      );

      return {
        ok: true,
        syncedCount,
        singleCount,
        recurringCount,
        preservedCount,
      };
    } catch {
      const errorMessage = "Network error while contacting /api/sync-calendar.";
      showToast("error", "Calendar Sync Failed", errorMessage);
      return { ok: false, error: errorMessage };
    }
  };

  const handleResetMockData = () => {
    const prevIds = sessionsRef.current.map((s) => s.id);
    const fresh = createMockTimetable();
    setSessions(fresh);
    sessionsRef.current = fresh;
    try {
      window.localStorage.setItem(STORAGE_KEYS.sessions, JSON.stringify(fresh));
    } catch {
      // Ignore
    }

    const freshIds = new Set(fresh.map((s) => s.id));
    const removeIds = prevIds.filter((id) => !freshIds.has(id));
    saveSessionsBatchToCloud(fresh, { removeIds })
      .then((saved) => {
        if (saved) setCloudStatus("connected");
      })
      .catch(() => {
        setCloudStatus("error");
      });

    showToast("success", "Mock Timetable Restored", "Sample sessions loaded.");
  };

  const missedCount = sessions.filter((s) => s.status === "missed").length;

  const navItems: {
    key: TabKey;
    label: string;
    icon: typeof CalendarCheck2;
    badge?: number;
  }[] = [
    { key: "today", label: "Today", icon: CalendarCheck2 },
    {
      key: "catch-up",
      label: "Catch-Up",
      icon: PlayCircle,
      badge: missedCount > 0 ? missedCount : undefined,
    },
    { key: "stats", label: "Stats", icon: BarChart3 },
    { key: "settings", label: "Settings", icon: Settings },
  ];

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-zinc-950 text-zinc-50 md:border-x md:border-white/[0.06]">
      {/* Subtle top ambient glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 mx-auto h-40 max-w-md bg-gradient-to-b from-indigo-500/10 to-transparent"
      />

      {/* Confirmation Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="pt-safe pointer-events-none fixed inset-x-0 top-0 z-50 mx-auto max-w-md px-4"
        >
          <div
            className={`pointer-events-auto flex items-start gap-3 rounded-2xl border px-4 py-3 shadow-2xl shadow-black/60 backdrop-blur-xl ${
              toast.variant === "success"
                ? "border-emerald-400/35 bg-zinc-900/95 text-zinc-50"
                : "border-rose-400/35 bg-zinc-900/95 text-zinc-50"
            }`}
          >
            {toast.variant === "success" ? (
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
            ) : (
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
            )}
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-zinc-50">
                {toast.title}
              </p>
              {toast.subtitle && (
                <p className="mt-0.5 text-[11px] leading-snug text-zinc-400">
                  {toast.subtitle}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Dismiss notification"
              className="rounded-lg p-1 text-zinc-400 transition hover:text-zinc-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Main scrollable content */}
      <main className="pt-safe pb-nav-safe relative z-10 flex-1 px-4">
        {activeTab === "today" && (
          <TodayTab
            sessions={sessions}
            onSetStatus={handleSetStatus}
            pwa={pwa}
          />
        )}
        {activeTab === "catch-up" && (
          <CatchUpTab
            sessions={sessions}
            onSetStatus={handleSetStatus}
            onUpdateNotes={handleUpdateNotes}
          />
        )}
        {activeTab === "stats" && <StatsTab sessions={sessions} />}
        {activeTab === "settings" && (
          <SettingsTab
            icsUrl={icsUrl}
            lastSyncedAt={lastSyncedAt}
            cloudStatus={cloudStatus}
            cloudError={cloudError}
            onSaveIcsUrl={handleSaveIcsUrl}
            onSyncNow={handleSyncNow}
            onResetMockData={handleResetMockData}
            pwa={pwa}
          />
        )}
      </main>

      {/* Bottom iOS-style frosted tab bar */}
      <nav
        aria-label="Primary navigation"
        className="pb-safe fixed inset-x-0 bottom-0 z-30 mx-auto max-w-md border-t border-white/10 bg-zinc-950/85 backdrop-blur-xl"
      >
        <div className="grid grid-cols-4 px-2 pt-2">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.key;

            return (
              <button
                key={item.key}
                type="button"
                aria-current={isActive ? "page" : undefined}
                onClick={() => setActiveTab(item.key)}
                className={`relative flex min-h-[50px] flex-col items-center justify-center gap-1 rounded-xl px-1 py-1 transition active:scale-95 ${
                  isActive
                    ? "text-indigo-400"
                    : "text-zinc-500 hover:text-zinc-300"
                }`}
              >
                <span className="relative">
                  <Icon
                    className="h-5 w-5"
                    strokeWidth={isActive ? 2.25 : 1.85}
                  />
                  {item.badge !== undefined && (
                    <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold leading-none text-white ring-2 ring-zinc-950">
                      {item.badge}
                    </span>
                  )}
                </span>
                <span
                  className={`text-[11px] font-medium leading-none ${
                    isActive ? "text-indigo-300" : "text-zinc-500"
                  }`}
                >
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
