"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  AlertCircle,
  BarChart3,
  CalendarCheck2,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ClipboardCheck,
  GraduationCap,
  Home,
  LayoutGrid,
  PlayCircle,
  Settings,
  Timer,
  X,
} from "lucide-react";
import type {
  AppModuleKey,
  Assessment,
  AttendanceStatus,
  CountdownUnit,
  FitnessGoals,
  FocusSession,
  GarminConnectionPublic,
  GarminDailyMetrics,
  GarminRegion,
  GarminStatKey,
  HomeReminder,
  StravaActivity,
  StravaConnectionPublic,
  SyncCalendarResponse,
  TabKey,
  TimetableSession,
} from "@/types/timetable";
import {
  mergeSyncedSessions,
  normalizeAttendanceStatus,
} from "@/lib/mergeSessions";
import { isDevEmail } from "@/lib/devMode";
import {
  addDaysToIsoDate,
  formatAssessmentReminderNotification,
  isAssessmentInNotifyWindow,
} from "@/lib/assessmentUtils";
import { formatHomeReminderNotification } from "@/lib/homeReminderUtils";
import {
  isWorkspaceModuleKey,
  type ActiveWorkspaceModule,
} from "@/lib/modules";
import { formatShortDate, getRelativeDateISO } from "@/lib/dateUtils";
import {
  deleteAssessmentInCloud,
  deleteFocusSessionInCloud,
  deleteHomeReminderInCloud,
  deleteHomeRemindersBatchInCloud,
  loadCloudState,
  saveFitnessActivitiesBatchToCloud,
  saveGarminMetricsBatchToCloud,
  saveSessionsBatchToCloud,
  saveUserSettingsToCloud,
  upsertAssessmentInCloud,
  upsertFocusSessionInCloud,
  upsertHomeReminderInCloud,
  upsertSessionNotesInCloud,
  upsertSessionStatusInCloud,
  wipeAccountTimetableInCloud,
} from "@/lib/firestoreStore";
import { formatStudyDuration } from "@/lib/focusUtils";
import {
  DEFAULT_FITNESS_GOALS,
  DEFAULT_GARMIN_PINNED_STATS,
  generateDemoActivities,
  generateDemoGarminMetrics,
  isFitnessReminder,
  normalizeFitnessGoals,
  normalizeGarminPinnedStats,
} from "@/lib/fitnessUtils";
import { useAuth } from "@/hooks/useAuth";
import { usePWA } from "@/hooks/usePWA";
import { AuthGate } from "./AuthGate";
import { ModuleHub } from "./ModuleHub";
import { HomeModule, type HomeReminderDraft } from "./HomeModule";
import { FocusModule, type FocusSessionDraft } from "./FocusModule";
import { FitnessModule } from "./FitnessModule";
import { TodayTab } from "./TodayTab";
import { CalendarTab } from "./CalendarTab";
import { AssessmentsTab, type AssessmentDraft } from "./AssessmentsTab";
import { CatchUpTab } from "./CatchUpTab";
import { StatsTab } from "./StatsTab";
import { SettingsTab, type SyncActionResult } from "./SettingsTab";

function storageKeysForUser(userId: string) {
  return {
    sessions: `proddaily_sessions_v2_${userId}`,
    assessments: `proddaily_assessments_v1_${userId}`,
    homeReminders: `proddaily_home_reminders_v1_${userId}`,
    focusSessions: `proddaily_focus_sessions_v1_${userId}`,
    fitnessActivities: `proddaily_fitness_activities_v1_${userId}`,
    garminMetrics: `proddaily_garmin_metrics_v1_${userId}`,
    garminPinnedStats: `proddaily_garmin_pinned_v1_${userId}`,
    fitnessGoals: `proddaily_fitness_goals_v1_${userId}`,
    countdownUnit: `proddaily_assessment_unit_v1_${userId}`,
    lastAssessmentNotified: `proddaily_assessment_notified_v1_${userId}`,
    lastHomeNotified: `proddaily_home_notified_v1_${userId}`,
    icsUrl: `proddaily_ics_url_v2_${userId}`,
    lastSynced: `proddaily_last_synced_v2_${userId}`,
  };
}

const VALID_TABS: TabKey[] = [
  "today",
  "calendar",
  "assessments",
  "catch-up",
  "stats",
  "settings",
];

const VALID_COUNTDOWN_UNITS: CountdownUnit[] = [
  "days-hours",
  "hours",
  "minutes",
  "seconds",
];

const CATCH_UP_RETENTION_MS = 3 * 24 * 60 * 60 * 1000;

interface ToastState {
  id: number;
  variant: "success" | "error";
  title: string;
  subtitle?: string;
}

export function ProductivityApp() {
  const auth = useAuth();
  const userId = auth.user?.uid ?? null;

  const [activeModule, setActiveModule] = useState<AppModuleKey>("hub");
  const [activeTab, setActiveTab] = useState<TabKey>("today");
  const [sessions, setSessions] = useState<TimetableSession[]>([]);
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [homeReminders, setHomeReminders] = useState<HomeReminder[]>([]);
  const [focusSessions, setFocusSessions] = useState<FocusSession[]>([]);
  const [fitnessActivities, setFitnessActivities] = useState<StravaActivity[]>(
    []
  );
  const [fitnessGoals, setFitnessGoals] = useState<FitnessGoals>(
    DEFAULT_FITNESS_GOALS
  );
  const [stravaConnection, setStravaConnection] =
    useState<StravaConnectionPublic | null>(null);
  const [stravaSyncing, setStravaSyncing] = useState(false);
  const [stravaBackfillProgress, setStravaBackfillProgress] = useState<
    string | null
  >(null);
  const [stravaConnecting, setStravaConnecting] = useState(false);
  const [garminMetrics, setGarminMetrics] = useState<GarminDailyMetrics[]>([]);
  const [garminConnection, setGarminConnection] =
    useState<GarminConnectionPublic | null>(null);
  const [garminSyncing, setGarminSyncing] = useState(false);
  const [garminConnecting, setGarminConnecting] = useState(false);
  const [garminPinnedStats, setGarminPinnedStats] = useState<GarminStatKey[]>(
    DEFAULT_GARMIN_PINNED_STATS
  );
  const [countdownUnit, setCountdownUnit] =
    useState<CountdownUnit>("days-hours");
  const [icsUrl, setIcsUrl] = useState<string>("");
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [hydratedUserId, setHydratedUserId] = useState<string | null>(null);
  const [cloudStatus, setCloudStatus] = useState<
    "connecting" | "connected" | "local" | "error"
  >("connecting");
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [devMode, setDevMode] = useState(false);

  const isDevAccount = isDevEmail(auth.user?.email);
  const devModeActive = isDevAccount && devMode;

  useEffect(() => {
    setDevMode(false);
  }, [userId, isDevAccount]);

  const sessionsRef = useRef<TimetableSession[]>(sessions);
  const assessmentsRef = useRef<Assessment[]>(assessments);
  const homeRemindersRef = useRef<HomeReminder[]>(homeReminders);
  const focusSessionsRef = useRef<FocusSession[]>(focusSessions);
  const fitnessActivitiesRef = useRef<StravaActivity[]>(fitnessActivities);
  const garminMetricsRef = useRef<GarminDailyMetrics[]>(garminMetrics);
  const autoCompletedTodayRef = useRef<Set<string>>(new Set());
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    sessionsRef.current = sessions;
  }, [sessions]);

  useEffect(() => {
    assessmentsRef.current = assessments;
  }, [assessments]);

  useEffect(() => {
    homeRemindersRef.current = homeReminders;
  }, [homeReminders]);

  useEffect(() => {
    focusSessionsRef.current = focusSessions;
  }, [focusSessions]);

  useEffect(() => {
    fitnessActivitiesRef.current = fitnessActivities;
  }, [fitnessActivities]);

  useEffect(() => {
    garminMetricsRef.current = garminMetrics;
  }, [garminMetrics]);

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

  const pwa = usePWA({ userId, getIdToken: auth.getIdToken });

  // Hydrate per-user local cache & private Firestore account whenever userId changes
  useEffect(() => {
    if (!userId) {
      setHydratedUserId(null);
      return;
    }

    let cancelled = false;
    const keys = storageKeysForUser(userId);
    setCloudStatus("connecting");
    setCloudError(null);

    try {
      const params = new URLSearchParams(window.location.search);
      const moduleParam = params.get("module");
      const tabParam = params.get("tab") as TabKey | null;
      const stravaParam = params.get("strava");
      if (isWorkspaceModuleKey(moduleParam)) {
        setActiveModule(moduleParam);
        if (
          moduleParam === "university" &&
          tabParam &&
          VALID_TABS.includes(tabParam)
        ) {
          setActiveTab(tabParam);
        }
      } else if (tabParam && VALID_TABS.includes(tabParam)) {
        // Backwards compatibility for legacy ?tab=... notification URLs
        setActiveModule("university");
        setActiveTab(tabParam);
      }

      if (stravaParam) {
        const stravaReason = params.get("reason");
        if (stravaParam === "connected") {
          showToast(
            "success",
            "Strava Connected",
            "Your recent workouts have been synced."
          );
        } else if (stravaParam === "denied") {
          showToast(
            "error",
            "Strava Cancelled",
            "Authorization was cancelled on Strava."
          );
        } else {
          showToast(
            "error",
            "Strava Connection Failed",
            stravaReason || "Please try connecting again."
          );
        }
        // Clean query param so reload doesn't repeat the toast
        const cleanUrl = `${window.location.pathname}?module=fitness`;
        window.history.replaceState({}, "", cleanUrl);
      }

      const storedSessions = window.localStorage.getItem(keys.sessions);
      if (storedSessions) {
        const parsed = JSON.parse(storedSessions) as TimetableSession[];
        if (Array.isArray(parsed)) {
          const normalized = parsed.map((item) => ({
            ...item,
            status: normalizeAttendanceStatus(item.status),
          }));
          setSessions(normalized);
          sessionsRef.current = normalized;
        }
      } else {
        setSessions([]);
        sessionsRef.current = [];
      }

      const storedAssessments = window.localStorage.getItem(keys.assessments);
      if (storedAssessments) {
        const parsedAssessments = JSON.parse(storedAssessments) as Assessment[];
        if (Array.isArray(parsedAssessments)) {
          setAssessments(parsedAssessments);
          assessmentsRef.current = parsedAssessments;
        }
      } else {
        setAssessments([]);
        assessmentsRef.current = [];
      }

      const storedHomeReminders = window.localStorage.getItem(
        keys.homeReminders
      );
      if (storedHomeReminders) {
        const parsedReminders = JSON.parse(
          storedHomeReminders
        ) as HomeReminder[];
        if (Array.isArray(parsedReminders)) {
          setHomeReminders(parsedReminders);
          homeRemindersRef.current = parsedReminders;
        }
      } else {
        setHomeReminders([]);
        homeRemindersRef.current = [];
      }

      const storedFocusSessions = window.localStorage.getItem(
        keys.focusSessions
      );
      if (storedFocusSessions) {
        const parsedFocus = JSON.parse(storedFocusSessions) as FocusSession[];
        if (Array.isArray(parsedFocus)) {
          setFocusSessions(parsedFocus);
          focusSessionsRef.current = parsedFocus;
        }
      } else {
        setFocusSessions([]);
        focusSessionsRef.current = [];
      }

      const storedFitness = window.localStorage.getItem(keys.fitnessActivities);
      if (storedFitness) {
        const parsedFitness = JSON.parse(storedFitness) as StravaActivity[];
        if (Array.isArray(parsedFitness)) {
          setFitnessActivities(parsedFitness);
          fitnessActivitiesRef.current = parsedFitness;
        }
      } else {
        setFitnessActivities([]);
        fitnessActivitiesRef.current = [];
      }

      const storedGarmin = window.localStorage.getItem(keys.garminMetrics);
      if (storedGarmin) {
        const parsedGarmin = JSON.parse(storedGarmin) as GarminDailyMetrics[];
        if (Array.isArray(parsedGarmin)) {
          setGarminMetrics(parsedGarmin);
          garminMetricsRef.current = parsedGarmin;
        }
      } else {
        setGarminMetrics([]);
        garminMetricsRef.current = [];
      }

      const storedPinned = window.localStorage.getItem(keys.garminPinnedStats);
      if (storedPinned) {
        setGarminPinnedStats(
          normalizeGarminPinnedStats(JSON.parse(storedPinned))
        );
      } else {
        setGarminPinnedStats(DEFAULT_GARMIN_PINNED_STATS);
      }

      const storedGoals = window.localStorage.getItem(keys.fitnessGoals);
      if (storedGoals) {
        setFitnessGoals(
          normalizeFitnessGoals(JSON.parse(storedGoals) as Partial<FitnessGoals>)
        );
      } else {
        setFitnessGoals(DEFAULT_FITNESS_GOALS);
      }

      const storedUnit = window.localStorage.getItem(
        keys.countdownUnit
      ) as CountdownUnit | null;
      if (storedUnit && VALID_COUNTDOWN_UNITS.includes(storedUnit)) {
        setCountdownUnit(storedUnit);
      }

      setIcsUrl(window.localStorage.getItem(keys.icsUrl) ?? "");
      setLastSyncedAt(window.localStorage.getItem(keys.lastSynced) ?? null);
    } catch {
      setSessions([]);
      sessionsRef.current = [];
      setAssessments([]);
      assessmentsRef.current = [];
      setHomeReminders([]);
      homeRemindersRef.current = [];
      setFocusSessions([]);
      focusSessionsRef.current = [];
      setIcsUrl("");
      setLastSyncedAt(null);
    } finally {
      setHydratedUserId(userId);
    }

    // Load this user's private cloud state from users/{userId}
    loadCloudState(userId)
      .then((cloud) => {
        if (cancelled) return;
        if (!cloud.connected) {
          setCloudStatus("local");
          return;
        }

        setCloudStatus("connected");
        setCloudError(null);

        // Ensure profile metadata is stored on the user document
        saveUserSettingsToCloud(userId, {
          email: auth.user?.email ?? null,
          displayName: auth.user?.displayName ?? null,
        }).catch(() => {});

        if (cloud.settings?.icsUrl !== undefined) {
          setIcsUrl(cloud.settings.icsUrl);
        }
        if (cloud.settings?.lastSyncedAt !== undefined) {
          setLastSyncedAt(cloud.settings.lastSyncedAt);
        }
        if (
          cloud.settings?.assessmentCountdownUnit &&
          VALID_COUNTDOWN_UNITS.includes(cloud.settings.assessmentCountdownUnit)
        ) {
          setCountdownUnit(cloud.settings.assessmentCountdownUnit);
        }
        setSessions(cloud.sessions);
        sessionsRef.current = cloud.sessions;
        setAssessments(cloud.assessments);
        assessmentsRef.current = cloud.assessments;
        setHomeReminders(cloud.homeReminders);
        homeRemindersRef.current = cloud.homeReminders;
        setFocusSessions(cloud.focusSessions);
        focusSessionsRef.current = cloud.focusSessions;
        setFitnessActivities(cloud.fitnessActivities);
        fitnessActivitiesRef.current = cloud.fitnessActivities;
        setGarminMetrics(cloud.garminMetrics);
        garminMetricsRef.current = cloud.garminMetrics;
        if (cloud.settings?.fitnessGoals) {
          setFitnessGoals(normalizeFitnessGoals(cloud.settings.fitnessGoals));
        }
        if (cloud.settings?.strava !== undefined) {
          setStravaConnection(cloud.settings.strava);
        }
        if (cloud.settings?.garmin !== undefined) {
          setGarminConnection(cloud.settings.garmin);
        }
        if (cloud.settings?.garminPinnedStats) {
          setGarminPinnedStats(
            normalizeGarminPinnedStats(cloud.settings.garminPinnedStats)
          );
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
  }, [userId, auth.user?.email, auth.user?.displayName]);

  // Persist per-user local cache
  useEffect(() => {
    if (!userId || hydratedUserId !== userId) return;
    const keys = storageKeysForUser(userId);
    try {
      window.localStorage.setItem(keys.sessions, JSON.stringify(sessions));
    } catch {
      // Ignore storage quota issues
    }
  }, [sessions, userId, hydratedUserId]);

  useEffect(() => {
    if (!userId || hydratedUserId !== userId) return;
    const keys = storageKeysForUser(userId);
    try {
      window.localStorage.setItem(
        keys.assessments,
        JSON.stringify(assessments)
      );
    } catch {
      // Ignore storage quota issues
    }
  }, [assessments, userId, hydratedUserId]);

  useEffect(() => {
    if (!userId || hydratedUserId !== userId) return;
    const keys = storageKeysForUser(userId);
    try {
      window.localStorage.setItem(
        keys.homeReminders,
        JSON.stringify(homeReminders)
      );
    } catch {
      // Ignore storage quota issues
    }
  }, [homeReminders, userId, hydratedUserId]);

  useEffect(() => {
    if (!userId || hydratedUserId !== userId) return;
    const keys = storageKeysForUser(userId);
    try {
      window.localStorage.setItem(
        keys.focusSessions,
        JSON.stringify(focusSessions)
      );
    } catch {
      // Ignore storage quota issues
    }
  }, [focusSessions, userId, hydratedUserId]);

  useEffect(() => {
    if (!userId || hydratedUserId !== userId) return;
    const keys = storageKeysForUser(userId);
    try {
      window.localStorage.setItem(
        keys.fitnessActivities,
        JSON.stringify(fitnessActivities)
      );
    } catch {
      // Ignore storage quota issues
    }
  }, [fitnessActivities, userId, hydratedUserId]);

  useEffect(() => {
    if (!userId || hydratedUserId !== userId) return;
    const keys = storageKeysForUser(userId);
    try {
      window.localStorage.setItem(
        keys.garminMetrics,
        JSON.stringify(garminMetrics)
      );
    } catch {
      // Ignore storage quota issues
    }
  }, [garminMetrics, userId, hydratedUserId]);

  useEffect(() => {
    if (!userId || hydratedUserId !== userId) return;
    const keys = storageKeysForUser(userId);
    try {
      window.localStorage.setItem(
        keys.garminPinnedStats,
        JSON.stringify(garminPinnedStats)
      );
    } catch {
      // Ignore storage quota issues
    }
  }, [garminPinnedStats, userId, hydratedUserId]);

  useEffect(() => {
    if (!userId || hydratedUserId !== userId) return;
    const keys = storageKeysForUser(userId);
    try {
      window.localStorage.setItem(
        keys.fitnessGoals,
        JSON.stringify(fitnessGoals)
      );
    } catch {
      // Ignore storage quota issues
    }
  }, [fitnessGoals, userId, hydratedUserId]);

  // Auto-complete matching Home fitness reminders due today when a workout is logged today
  useEffect(() => {
    if (
      !userId ||
      hydratedUserId !== userId ||
      !fitnessGoals.autoCompleteHomeReminders
    ) {
      return;
    }
    const todayIso = getRelativeDateISO(0);
    const workedOutToday = fitnessActivities.some((a) => a.date === todayIso);
    if (!workedOutToday) return;

    const toComplete = homeReminders.filter((r) => {
      if (r.completed) return false;
      if (r.dueDate && r.dueDate > todayIso) return false;
      if (!isFitnessReminder(r)) return false;
      const guardKey = `${todayIso}:${r.id}`;
      return !autoCompletedTodayRef.current.has(guardKey);
    });

    if (toComplete.length === 0) return;

    const nowIso = new Date().toISOString();
    const updates = new Map<string, HomeReminder>();
    for (const target of toComplete) {
      autoCompletedTodayRef.current.add(`${todayIso}:${target.id}`);
      const repeatDays = target.repeatIntervalDays ?? 0;
      if (repeatDays > 0) {
        const baseDate = target.dueDate || todayIso;
        updates.set(target.id, {
          ...target,
          dueDate: addDaysToIsoDate(baseDate, repeatDays),
          completed: false,
          completedAt: nowIso,
          updatedAt: nowIso,
        });
      } else {
        updates.set(target.id, {
          ...target,
          completed: true,
          completedAt: nowIso,
          updatedAt: nowIso,
        });
      }
    }

    setHomeReminders((prev) => prev.map((r) => updates.get(r.id) ?? r));
    for (const updated of updates.values()) {
      upsertHomeReminderInCloud(userId, updated).catch(() => {});
    }

    showToast(
      "success",
      `Auto-completed ${toComplete.length} fitness reminder${
        toComplete.length === 1 ? "" : "s"
      }`,
      toComplete.map((r) => r.title).join(", ")
    );
  }, [
    fitnessActivities,
    homeReminders,
    fitnessGoals.autoCompleteHomeReminders,
    userId,
    hydratedUserId,
    showToast,
  ]);

  // Trigger a once-per-day local notification when assessments are in their reminder window
  useEffect(() => {
    if (
      !userId ||
      hydratedUserId !== userId ||
      pwa.notificationPermission !== "granted"
    ) {
      return;
    }

    const todayIso = getRelativeDateISO(0);
    const keys = storageKeysForUser(userId);
    try {
      if (window.localStorage.getItem(keys.lastAssessmentNotified) === todayIso) {
        return;
      }
    } catch {
      return;
    }

    const reminder = formatAssessmentReminderNotification(assessments, todayIso);
    if (!reminder) return;

    try {
      window.localStorage.setItem(keys.lastAssessmentNotified, todayIso);
    } catch {
      // Ignore storage issues
    }

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.ready
        .then((registration) => {
          const target =
            registration.active ||
            registration.waiting ||
            navigator.serviceWorker.controller;
          if (target) {
            target.postMessage({
              type: "SHOW_LOCAL_NOTIFICATION",
              payload: {
                title: reminder.title,
                body: reminder.body,
                url: "/?module=university&tab=assessments",
                tag: `assessments-reminder-${todayIso}`,
              },
            });
          } else {
            registration.showNotification(reminder.title, {
              body: reminder.body,
              icon: "/icons/icon-192x192.png",
              badge: "/icons/icon-192x192.png",
              tag: `assessments-reminder-${todayIso}`,
              data: { url: "/?module=university&tab=assessments" },
            });
          }
        })
        .catch(() => {});
    }
  }, [assessments, userId, hydratedUserId, pwa.notificationPermission]);

  // Trigger a once-per-day local notification when Home reminders are due today or overdue
  useEffect(() => {
    if (
      !userId ||
      hydratedUserId !== userId ||
      pwa.notificationPermission !== "granted"
    ) {
      return;
    }

    const todayIso = getRelativeDateISO(0);
    const keys = storageKeysForUser(userId);
    try {
      if (window.localStorage.getItem(keys.lastHomeNotified) === todayIso) {
        return;
      }
    } catch {
      return;
    }

    const homeAlert = formatHomeReminderNotification(homeReminders, todayIso);
    if (!homeAlert) return;

    try {
      window.localStorage.setItem(keys.lastHomeNotified, todayIso);
    } catch {
      // Ignore storage issues
    }

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.ready
        .then((registration) => {
          const target =
            registration.active ||
            registration.waiting ||
            navigator.serviceWorker.controller;
          if (target) {
            target.postMessage({
              type: "SHOW_LOCAL_NOTIFICATION",
              payload: {
                title: homeAlert.title,
                body: homeAlert.body,
                url: "/?module=home",
                tag: `home-reminders-${todayIso}`,
              },
            });
          } else {
            registration.showNotification(homeAlert.title, {
              body: homeAlert.body,
              icon: "/icons/icon-192x192.png",
              badge: "/icons/icon-192x192.png",
              tag: `home-reminders-${todayIso}`,
              data: { url: "/?module=home" },
            });
          }
        })
        .catch(() => {});
    }
  }, [homeReminders, userId, hydratedUserId, pwa.notificationPermission]);

  // Auto-delete (archive from Catch-Up) completed or binned items older than 3 days
  useEffect(() => {
    if (!userId || hydratedUserId !== userId) return;
    const now = Date.now();
    const expired: TimetableSession[] = [];

    for (const s of sessions) {
      if (
        (s.status === "caught_up" || s.status === "binned") &&
        !s.archivedFromCatchUp &&
        s.statusUpdatedAt
      ) {
        const ts = Date.parse(s.statusUpdatedAt);
        if (!Number.isNaN(ts) && now - ts >= CATCH_UP_RETENTION_MS) {
          expired.push({ ...s, archivedFromCatchUp: true });
        }
      }
    }

    if (expired.length === 0) return;

    const expiredIds = new Set(expired.map((s) => s.id));
    setSessions((prev) =>
      prev.map((s) =>
        expiredIds.has(s.id) ? { ...s, archivedFromCatchUp: true } : s
      )
    );

    saveSessionsBatchToCloud(userId, expired).catch((err: unknown) => {
      setCloudStatus("error");
      setCloudError(err instanceof Error ? err.message : String(err));
    });
  }, [sessions, userId, hydratedUserId]);

  // Show Google Sign-In Gate until authenticated
  if (auth.loading || !auth.user || !userId) {
    return (
      <AuthGate
        loading={auth.loading}
        signingIn={auth.signingIn}
        error={auth.authError}
        onSignIn={auth.signInWithGoogle}
      />
    );
  }

  const handleSetStatus = (id: string, status: AttendanceStatus) => {
    const target = sessionsRef.current.find((s) => s.id === id);
    const nowIso = new Date().toISOString();
    const updatedTarget = target
      ? {
          ...target,
          status,
          statusUpdatedAt: nowIso,
          archivedFromCatchUp: false,
        }
      : null;

    setSessions((prev) =>
      prev.map((session) =>
        session.id === id
          ? {
              ...session,
              status,
              statusUpdatedAt: nowIso,
              archivedFromCatchUp: false,
            }
          : session
      )
    );

    if (updatedTarget) {
      upsertSessionStatusInCloud(userId, updatedTarget, status)
        .then((saved) => {
          if (saved) {
            setCloudStatus("connected");
            setCloudError(null);
          }
        })
        .catch((err: unknown) => {
          setCloudStatus("error");
          setCloudError(err instanceof Error ? err.message : String(err));
        });
    }
  };

  const handleClearCatchUpSection = (section: "caught_up" | "binned") => {
    const targets = sessionsRef.current
      .filter((s) => s.status === section && !s.archivedFromCatchUp)
      .map((s) => ({ ...s, archivedFromCatchUp: true }));

    if (targets.length === 0) return;

    const targetIds = new Set(targets.map((s) => s.id));
    setSessions((prev) =>
      prev.map((s) =>
        targetIds.has(s.id) ? { ...s, archivedFromCatchUp: true } : s
      )
    );

    saveSessionsBatchToCloud(userId, targets)
      .then((saved) => {
        if (saved) {
          setCloudStatus("connected");
          setCloudError(null);
        }
      })
      .catch((err: unknown) => {
        setCloudStatus("error");
        setCloudError(err instanceof Error ? err.message : String(err));
      });

    showToast(
      "success",
      section === "caught_up" ? "Caught-Up Cleared" : "Binned Cleared",
      `Removed ${targets.length} item${targets.length === 1 ? "" : "s"} from the list.`
    );
  };

  const handleUpdateNotes = (id: string, notes: string) => {
    const target = sessionsRef.current.find((s) => s.id === id);

    setSessions((prev) =>
      prev.map((session) =>
        session.id === id ? { ...session, notes } : session
      )
    );

    if (target) {
      upsertSessionNotesInCloud(userId, target, notes)
        .then((saved) => {
          if (saved) {
            setCloudStatus("connected");
            setCloudError(null);
          }
        })
        .catch((err: unknown) => {
          setCloudStatus("error");
          setCloudError(err instanceof Error ? err.message : String(err));
        });
    }
  };

  const handleSaveIcsUrl = (url: string) => {
    const keys = storageKeysForUser(userId);
    setIcsUrl(url);
    try {
      window.localStorage.setItem(keys.icsUrl, url);
    } catch {
      // Ignore
    }

    saveUserSettingsToCloud(userId, { icsUrl: url })
      .then((saved) => {
        if (saved) {
          setCloudStatus("connected");
          setCloudError(null);
        }
      })
      .catch((err: unknown) => {
        setCloudStatus("error");
        setCloudError(err instanceof Error ? err.message : String(err));
      });
  };

  const handleSyncNow = async (url: string): Promise<SyncActionResult> => {
    const keys = storageKeysForUser(userId);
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
        window.localStorage.setItem(keys.lastSynced, label);
      } catch {
        // Ignore
      }

      // Persist synced events & settings to this user's private Firestore path
      try {
        await Promise.all([
          saveUserSettingsToCloud(userId, { icsUrl: url, lastSyncedAt: label }),
          saveSessionsBatchToCloud(userId, merged, { removeIds: staleMockIds }),
        ]);
        setCloudStatus("connected");
        setCloudError(null);
      } catch (err: unknown) {
        setCloudStatus("error");
        setCloudError(err instanceof Error ? err.message : String(err));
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
        subtitleParts.length > 0
          ? subtitleParts.join(" · ")
          : "Saved to Firestore"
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

  const handleWipeTimetable = async () => {
    const keys = storageKeysForUser(userId);
    setSessions([]);
    sessionsRef.current = [];
    setIcsUrl("");
    setLastSyncedAt(null);

    try {
      window.localStorage.setItem(keys.sessions, JSON.stringify([]));
      window.localStorage.removeItem(keys.icsUrl);
      window.localStorage.removeItem(keys.lastSynced);
    } catch {
      // Ignore storage errors
    }

    try {
      const wiped = await wipeAccountTimetableInCloud(userId);
      if (wiped) {
        setCloudStatus("connected");
        setCloudError(null);
      }
      showToast(
        "success",
        "Timetable Wiped",
        "All sessions and your calendar URL have been cleared from this account."
      );
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      setCloudStatus("error");
      setCloudError(message);
      showToast(
        "error",
        "Cloud Wipe Failed",
        "Cleared locally, but could not finish clearing Firestore."
      );
    }
  };

  const handleChangeCountdownUnit = (unit: CountdownUnit) => {
    const keys = storageKeysForUser(userId);
    setCountdownUnit(unit);
    try {
      window.localStorage.setItem(keys.countdownUnit, unit);
    } catch {
      // Ignore
    }

    saveUserSettingsToCloud(userId, { assessmentCountdownUnit: unit })
      .then((saved) => {
        if (saved) {
          setCloudStatus("connected");
          setCloudError(null);
        }
      })
      .catch((err: unknown) => {
        setCloudStatus("error");
        setCloudError(err instanceof Error ? err.message : String(err));
      });
  };

  const handleSaveAssessment = (draft: AssessmentDraft) => {
    const nowIso = new Date().toISOString();
    const existing = draft.id
      ? assessmentsRef.current.find((a) => a.id === draft.id)
      : undefined;

    const savedAssessment: Assessment = existing
      ? {
          ...existing,
          title: draft.title,
          moduleCode: draft.moduleCode,
          dueDate: draft.dueDate,
          dueTime: draft.dueTime,
          isRecurring: draft.isRecurring,
          recurrenceIntervalDays: draft.recurrenceIntervalDays,
          notifyDaysBefore: draft.notifyDaysBefore,
          notificationsEnabled: draft.notificationsEnabled,
          notes: draft.notes,
          updatedAt: nowIso,
        }
      : {
          id: `assessment-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          title: draft.title,
          moduleCode: draft.moduleCode,
          dueDate: draft.dueDate,
          dueTime: draft.dueTime,
          isRecurring: draft.isRecurring,
          recurrenceIntervalDays: draft.recurrenceIntervalDays,
          notifyDaysBefore: draft.notifyDaysBefore,
          notificationsEnabled: draft.notificationsEnabled,
          completed: false,
          completedCount: 0,
          notes: draft.notes,
          createdAt: nowIso,
          updatedAt: nowIso,
        };

    setAssessments((prev) =>
      existing
        ? prev.map((a) => (a.id === savedAssessment.id ? savedAssessment : a))
        : [...prev, savedAssessment]
    );

    upsertAssessmentInCloud(userId, savedAssessment)
      .then((saved) => {
        if (saved) {
          setCloudStatus("connected");
          setCloudError(null);
        }
      })
      .catch((err: unknown) => {
        setCloudStatus("error");
        setCloudError(err instanceof Error ? err.message : String(err));
      });

    showToast(
      "success",
      existing ? "Assessment Updated" : "Assessment Added",
      `${savedAssessment.title} · due ${formatShortDate(savedAssessment.dueDate)}`
    );
  };

  const handleCompleteAssessment = (id: string) => {
    const target = assessmentsRef.current.find((a) => a.id === id);
    if (!target) return;

    const nowIso = new Date().toISOString();
    let updated: Assessment;

    if (target.isRecurring) {
      const interval = Math.max(1, target.recurrenceIntervalDays || 7);
      const nextDueDate = addDaysToIsoDate(target.dueDate, interval);
      updated = {
        ...target,
        dueDate: nextDueDate,
        completed: false,
        completedAt: nowIso,
        completedCount: (target.completedCount ?? 0) + 1,
        updatedAt: nowIso,
      };
      showToast(
        "success",
        "Cycle Completed",
        `${target.title} moved to ${formatShortDate(nextDueDate)} (+${interval}d)`
      );
    } else {
      updated = {
        ...target,
        completed: true,
        completedAt: nowIso,
        updatedAt: nowIso,
      };
      showToast(
        "success",
        "Assessment Done",
        `Daily reminders stopped for ${target.title}.`
      );
    }

    setAssessments((prev) => prev.map((a) => (a.id === id ? updated : a)));

    upsertAssessmentInCloud(userId, updated)
      .then((saved) => {
        if (saved) {
          setCloudStatus("connected");
          setCloudError(null);
        }
      })
      .catch((err: unknown) => {
        setCloudStatus("error");
        setCloudError(err instanceof Error ? err.message : String(err));
      });
  };

  const handleReopenAssessment = (id: string) => {
    const target = assessmentsRef.current.find((a) => a.id === id);
    if (!target) return;

    const updated: Assessment = {
      ...target,
      completed: false,
      updatedAt: new Date().toISOString(),
    };

    setAssessments((prev) => prev.map((a) => (a.id === id ? updated : a)));

    upsertAssessmentInCloud(userId, updated)
      .then((saved) => {
        if (saved) {
          setCloudStatus("connected");
          setCloudError(null);
        }
      })
      .catch((err: unknown) => {
        setCloudStatus("error");
        setCloudError(err instanceof Error ? err.message : String(err));
      });
  };

  const handleDeleteAssessment = (id: string) => {
    const target = assessmentsRef.current.find((a) => a.id === id);
    setAssessments((prev) => prev.filter((a) => a.id !== id));

    deleteAssessmentInCloud(userId, id)
      .then((saved) => {
        if (saved) {
          setCloudStatus("connected");
          setCloudError(null);
        }
      })
      .catch((err: unknown) => {
        setCloudStatus("error");
        setCloudError(err instanceof Error ? err.message : String(err));
      });

    if (target) {
      showToast("success", "Assessment Removed", target.title);
    }
  };

  const handleSaveHomeReminder = (draft: HomeReminderDraft) => {
    const nowIso = new Date().toISOString();
    const existing = draft.id
      ? homeRemindersRef.current.find((r) => r.id === draft.id)
      : undefined;

    const savedReminder: HomeReminder = existing
      ? {
          ...existing,
          title: draft.title,
          notes: draft.notes,
          dueDate: draft.dueDate || undefined,
          dueTime: draft.dueTime || undefined,
          category: draft.category,
          priority: draft.priority,
          repeatIntervalDays:
            draft.repeatIntervalDays > 0 ? draft.repeatIntervalDays : undefined,
          notificationsEnabled: draft.notificationsEnabled,
          autoCompleteOnWorkout: draft.autoCompleteOnWorkout,
          updatedAt: nowIso,
        }
      : {
          id: `home-rem-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          title: draft.title,
          notes: draft.notes,
          dueDate: draft.dueDate || undefined,
          dueTime: draft.dueTime || undefined,
          category: draft.category,
          priority: draft.priority,
          repeatIntervalDays:
            draft.repeatIntervalDays > 0 ? draft.repeatIntervalDays : undefined,
          notificationsEnabled: draft.notificationsEnabled,
          autoCompleteOnWorkout: draft.autoCompleteOnWorkout,
          completed: false,
          createdAt: nowIso,
          updatedAt: nowIso,
        };

    setHomeReminders((prev) =>
      existing
        ? prev.map((r) => (r.id === savedReminder.id ? savedReminder : r))
        : [savedReminder, ...prev]
    );

    upsertHomeReminderInCloud(userId, savedReminder)
      .then((saved) => {
        if (saved) {
          setCloudStatus("connected");
          setCloudError(null);
        }
      })
      .catch((err: unknown) => {
        setCloudStatus("error");
        setCloudError(err instanceof Error ? err.message : String(err));
      });

    showToast(
      "success",
      existing ? "Reminder Updated" : "Reminder Added",
      savedReminder.dueDate
        ? `${savedReminder.title} · ${formatShortDate(savedReminder.dueDate)}`
        : savedReminder.title
    );
  };

  const handleCompleteHomeReminder = (id: string) => {
    const target = homeRemindersRef.current.find((r) => r.id === id);
    if (!target) return;

    const nowIso = new Date().toISOString();
    const repeatDays = target.repeatIntervalDays ?? 0;
    let updated: HomeReminder;

    if (repeatDays > 0) {
      const baseDate = target.dueDate || getRelativeDateISO(0);
      const nextDueDate = addDaysToIsoDate(baseDate, repeatDays);
      updated = {
        ...target,
        dueDate: nextDueDate,
        completed: false,
        completedAt: nowIso,
        updatedAt: nowIso,
      };
      showToast(
        "success",
        "Reminder Completed",
        `Next up: ${target.title} on ${formatShortDate(nextDueDate)}`
      );
    } else {
      updated = {
        ...target,
        completed: true,
        completedAt: nowIso,
        updatedAt: nowIso,
      };
      showToast("success", "Reminder Done", target.title);
    }

    setHomeReminders((prev) => prev.map((r) => (r.id === id ? updated : r)));

    upsertHomeReminderInCloud(userId, updated)
      .then((saved) => {
        if (saved) {
          setCloudStatus("connected");
          setCloudError(null);
        }
      })
      .catch((err: unknown) => {
        setCloudStatus("error");
        setCloudError(err instanceof Error ? err.message : String(err));
      });
  };

  const handleReopenHomeReminder = (id: string) => {
    const target = homeRemindersRef.current.find((r) => r.id === id);
    if (!target) return;

    const updated: HomeReminder = {
      ...target,
      completed: false,
      updatedAt: new Date().toISOString(),
    };

    setHomeReminders((prev) => prev.map((r) => (r.id === id ? updated : r)));

    upsertHomeReminderInCloud(userId, updated)
      .then((saved) => {
        if (saved) {
          setCloudStatus("connected");
          setCloudError(null);
        }
      })
      .catch((err: unknown) => {
        setCloudStatus("error");
        setCloudError(err instanceof Error ? err.message : String(err));
      });
  };

  const handleDeleteHomeReminder = (id: string) => {
    const target = homeRemindersRef.current.find((r) => r.id === id);
    setHomeReminders((prev) => prev.filter((r) => r.id !== id));

    deleteHomeReminderInCloud(userId, id)
      .then((saved) => {
        if (saved) {
          setCloudStatus("connected");
          setCloudError(null);
        }
      })
      .catch((err: unknown) => {
        setCloudStatus("error");
        setCloudError(err instanceof Error ? err.message : String(err));
      });

    if (target) {
      showToast("success", "Reminder Removed", target.title);
    }
  };

  const handleClearCompletedHomeReminders = () => {
    const completedIds = homeRemindersRef.current
      .filter((r) => r.completed)
      .map((r) => r.id);
    if (completedIds.length === 0) return;

    const completedSet = new Set(completedIds);
    setHomeReminders((prev) => prev.filter((r) => !completedSet.has(r.id)));

    deleteHomeRemindersBatchInCloud(userId, completedIds)
      .then((saved) => {
        if (saved) {
          setCloudStatus("connected");
          setCloudError(null);
        }
      })
      .catch((err: unknown) => {
        setCloudStatus("error");
        setCloudError(err instanceof Error ? err.message : String(err));
      });

    showToast(
      "success",
      "Completed Cleared",
      `Removed ${completedIds.length} reminder${completedIds.length === 1 ? "" : "s"}.`
    );
  };

  const handleLogFocusSession = (draft: FocusSessionDraft) => {
    const nowIso = new Date().toISOString();
    const newSession: FocusSession = {
      id: `focus-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      date: draft.date,
      durationSeconds: Math.max(1, Math.round(draft.durationSeconds)),
      mode: draft.mode,
      label: draft.label,
      moduleCode: draft.moduleCode,
      assessmentId: draft.assessmentId,
      startedAt: draft.startedAt,
      completedAt: draft.completedAt,
      createdAt: nowIso,
    };

    setFocusSessions((prev) =>
      [newSession, ...prev].sort((a, b) =>
        (b.completedAt || b.date).localeCompare(a.completedAt || a.date)
      )
    );

    upsertFocusSessionInCloud(userId, newSession)
      .then((saved) => {
        if (saved) {
          setCloudStatus("connected");
          setCloudError(null);
        }
      })
      .catch((err: unknown) => {
        setCloudStatus("error");
        setCloudError(err instanceof Error ? err.message : String(err));
      });

    const durationLabel = formatStudyDuration(newSession.durationSeconds);
    const contextParts = [newSession.moduleCode, newSession.label].filter(
      Boolean
    );
    showToast(
      "success",
      `Logged ${durationLabel} Study`,
      contextParts.length > 0
        ? contextParts.join(" · ")
        : "Added to your monthly, yearly & all-time totals"
    );
  };

  const handleDeleteFocusSession = (id: string) => {
    const target = focusSessionsRef.current.find((s) => s.id === id);
    setFocusSessions((prev) => prev.filter((s) => s.id !== id));

    deleteFocusSessionInCloud(userId, id)
      .then((saved) => {
        if (saved) {
          setCloudStatus("connected");
          setCloudError(null);
        }
      })
      .catch((err: unknown) => {
        setCloudStatus("error");
        setCloudError(err instanceof Error ? err.message : String(err));
      });

    if (target) {
      showToast(
        "success",
        "Study Session Removed",
        `${formatStudyDuration(target.durationSeconds)} removed from totals`
      );
    }
  };

  const handleConnectStrava = async () => {
    setStravaConnecting(true);
    try {
      const idToken = await auth.getIdToken();
      if (!idToken) {
        showToast("error", "Sign in required", "Could not verify your session.");
        return;
      }
      const res = await fetch("/api/strava/auth", {
        method: "POST",
        headers: { Authorization: `Bearer ${idToken}` },
      });
      const rawText = await res.text();
      let data: { authorizeUrl?: string; error?: string } = {};
      try {
        data = JSON.parse(rawText) as { authorizeUrl?: string; error?: string };
      } catch {
        showToast(
          "error",
          `Strava Connect Error (${res.status})`,
          rawText.slice(0, 120) || "Unexpected server response."
        );
        return;
      }
      if (!res.ok || !data.authorizeUrl) {
        showToast(
          "error",
          "Strava Connect Failed",
          data.error || `Server returned status ${res.status}.`
        );
        return;
      }
      window.location.href = data.authorizeUrl;
    } catch (err) {
      showToast(
        "error",
        "Strava Connect Failed",
        err instanceof Error ? err.message : "Network error."
      );
    } finally {
      setStravaConnecting(false);
    }
  };

  const handleSyncStrava = async (options?: { fullBackfill?: boolean }) => {
    const fullBackfill = Boolean(options?.fullBackfill);
    setStravaSyncing(true);
    setStravaBackfillProgress(fullBackfill ? "Fetching page 1..." : null);

    try {
      const idToken = await auth.getIdToken();
      if (!idToken) {
        showToast("error", "Sign in required", "Could not verify your session.");
        return;
      }

      if (fullBackfill) {
        const mergedMap = new Map<string, StravaActivity>();
        for (const existing of fitnessActivitiesRef.current) {
          if (existing.source !== "demo") {
            mergedMap.set(existing.id, existing);
          }
        }

        let totalFetched = 0;
        let lastSyncedAt = new Date().toISOString();
        const MAX_PAGES = 20;

        for (let page = 1; page <= MAX_PAGES; page++) {
          setStravaBackfillProgress(
            `Backfilling page ${page} (${mergedMap.size} workouts)...`
          );

          const res = await fetch("/api/strava/sync", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${idToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ page, perPage: 100 }),
          });

          const rawText = await res.text();
          let data: {
            fetchedActivities?: StravaActivity[];
            fetchedCount?: number;
            hasMore?: boolean;
            lastSyncedAt?: string;
            error?: string;
          } = {};

          try {
            data = JSON.parse(rawText) as typeof data;
          } catch {
            showToast(
              "error",
              `Backfill Error (${res.status})`,
              rawText.slice(0, 120) || "Unexpected server response."
            );
            return;
          }

          if (!res.ok) {
            showToast(
              "error",
              "Strava Backfill Failed",
              data.error || `Server returned status ${res.status}.`
            );
            return;
          }

          const pageItems = Array.isArray(data.fetchedActivities)
            ? data.fetchedActivities
            : [];
          totalFetched += pageItems.length;
          if (data.lastSyncedAt) lastSyncedAt = data.lastSyncedAt;

          for (const act of pageItems) {
            mergedMap.set(act.id, act);
          }

          const sorted = Array.from(mergedMap.values()).sort((a, b) =>
            (b.startDateIso || `${b.date}T${b.startTime}`).localeCompare(
              a.startDateIso || `${a.date}T${a.startTime}`
            )
          );
          setFitnessActivities(sorted);
          fitnessActivitiesRef.current = sorted;

          if (!data.hasMore || pageItems.length === 0) {
            break;
          }
        }

        setStravaConnection((prev) =>
          prev
            ? { ...prev, lastSyncedAt }
            : { connected: true, lastSyncedAt }
        );

        const allSorted = fitnessActivitiesRef.current;
        const oldestDate =
          allSorted.length > 0 ? allSorted[allSorted.length - 1]?.date : null;

        showToast(
          "success",
          `Backfill Complete (${allSorted.length} workouts)`,
          oldestDate
            ? `Pulled ${totalFetched} from Strava · oldest ${formatShortDate(oldestDate)}`
            : "No older workouts returned by Strava."
        );
        return;
      }

      // Quick recent sync (last 60 days)
      const res = await fetch("/api/strava/sync", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${idToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ fullBackfill: false }),
      });
      const rawText = await res.text();
      let data: {
        activities?: StravaActivity[];
        syncedCount?: number;
        lastSyncedAt?: string;
        error?: string;
      } = {};
      try {
        data = JSON.parse(rawText) as typeof data;
      } catch {
        showToast(
          "error",
          `Strava Sync Error (${res.status})`,
          rawText.slice(0, 120) || "Unexpected server response."
        );
        return;
      }
      if (!res.ok || !Array.isArray(data.activities)) {
        showToast(
          "error",
          "Strava Sync Failed",
          data.error || `Could not fetch activities (${res.status}).`
        );
        return;
      }
      setFitnessActivities(data.activities);
      fitnessActivitiesRef.current = data.activities;
      setStravaConnection((prev) =>
        prev
          ? { ...prev, lastSyncedAt: data.lastSyncedAt ?? new Date().toISOString() }
          : { connected: true, lastSyncedAt: data.lastSyncedAt ?? new Date().toISOString() }
      );
      showToast(
        "success",
        `Synced ${data.syncedCount ?? data.activities.length} workouts`,
        "Updated from Strava"
      );
    } catch (err) {
      showToast(
        "error",
        "Strava Sync Failed",
        err instanceof Error ? err.message : "Network error."
      );
    } finally {
      setStravaSyncing(false);
      setStravaBackfillProgress(null);
    }
  };

  const handleDisconnectStrava = async () => {
    try {
      const idToken = await auth.getIdToken();
      if (idToken) {
        await fetch("/api/strava/disconnect", {
          method: "POST",
          headers: { Authorization: `Bearer ${idToken}` },
        });
      }
      setStravaConnection({ connected: false, lastSyncedAt: null });
      showToast("success", "Strava Disconnected", "Account unlinked.");
    } catch {
      showToast("error", "Disconnect Failed", "Could not unlink Strava.");
    }
  };

  const handleSaveFitnessGoals = (nextGoals: FitnessGoals) => {
    const normalized = normalizeFitnessGoals(nextGoals);
    setFitnessGoals(normalized);
    saveUserSettingsToCloud(userId, { fitnessGoals: normalized })
      .then((saved) => {
        if (saved) {
          setCloudStatus("connected");
          setCloudError(null);
        }
      })
      .catch((err: unknown) => {
        setCloudStatus("error");
        setCloudError(err instanceof Error ? err.message : String(err));
      });
    showToast(
      "success",
      "Fitness Goals Updated",
      `${normalized.weeklyWorkoutsTarget} workouts · ${normalized.weeklyMinutesTarget}m · ${normalized.weeklyDistanceKmTarget} km/wk`
    );
  };

  const handleLoadDemoActivities = () => {
    const demo = generateDemoActivities(getRelativeDateISO(0));
    setFitnessActivities(demo);
    fitnessActivitiesRef.current = demo;
    saveFitnessActivitiesBatchToCloud(userId, demo).catch(() => {});
    showToast(
      "success",
      "Sample Workouts Loaded",
      "Explore goals, heatmap, balance chart & calendar overlay."
    );
  };

  const handleClearDemoActivities = () => {
    const demoIds = fitnessActivitiesRef.current
      .filter((a) => a.source === "demo")
      .map((a) => a.id);
    const remaining = fitnessActivitiesRef.current.filter(
      (a) => a.source !== "demo"
    );
    setFitnessActivities(remaining);
    fitnessActivitiesRef.current = remaining;
    if (demoIds.length > 0) {
      saveFitnessActivitiesBatchToCloud(userId, [], {
        removeIds: demoIds,
      }).catch(() => {});
    }
    showToast("success", "Sample Data Cleared", "Removed demo workouts.");
  };

  const handleConnectGarmin = async (
    apiKey: string,
    region: GarminRegion = "global"
  ): Promise<boolean> => {
    setGarminConnecting(true);
    try {
      const idToken = await auth.getIdToken();
      if (!idToken) {
        showToast("error", "Not Signed In", "Please sign in to connect Garmin.");
        return false;
      }
      const res = await fetch("/api/garmin/connect", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ apiKey, region }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        connection?: GarminConnectionPublic;
        metrics?: GarminDailyMetrics[];
        warnings?: string[];
        error?: string;
      };
      if (!res.ok || !data.ok || !data.connection) {
        showToast(
          "error",
          "Garmin Connect Failed",
          data.error || "Check your Personal API Key and try again."
        );
        return false;
      }
      setGarminConnection(data.connection);
      if (Array.isArray(data.metrics)) {
        setGarminMetrics(data.metrics);
        garminMetricsRef.current = data.metrics;
      }
      showToast(
        "success",
        "Garmin Connected",
        data.metrics && data.metrics.length > 0
          ? `Synced ${data.metrics.length} days of recovery data.`
          : "Personal API key verified and saved."
      );
      return true;
    } catch (err) {
      showToast(
        "error",
        "Garmin Connect Failed",
        err instanceof Error ? err.message : "Network error."
      );
      return false;
    } finally {
      setGarminConnecting(false);
    }
  };

  const handleSyncGarmin = async () => {
    setGarminSyncing(true);
    try {
      const idToken = await auth.getIdToken();
      if (!idToken) {
        showToast("error", "Not Signed In", "Please sign in to sync Garmin.");
        return;
      }
      const res = await fetch("/api/garmin/sync", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ daysBack: 14 }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        metrics?: GarminDailyMetrics[];
        syncedCount?: number;
        lastSyncedAt?: string;
        error?: string;
      };
      if (!res.ok || !data.ok || !Array.isArray(data.metrics)) {
        showToast(
          "error",
          "Garmin Sync Failed",
          data.error || "Could not pull Garmin wellness data."
        );
        return;
      }
      setGarminMetrics(data.metrics);
      garminMetricsRef.current = data.metrics;
      setGarminConnection((prev) => ({
        ...(prev ?? { connected: true }),
        connected: true,
        lastSyncedAt: data.lastSyncedAt ?? new Date().toISOString(),
      }));
      showToast(
        "success",
        "Garmin Synced",
        `Updated ${data.syncedCount ?? data.metrics.length} days of recovery metrics.`
      );
    } catch (err) {
      showToast(
        "error",
        "Garmin Sync Failed",
        err instanceof Error ? err.message : "Network error."
      );
    } finally {
      setGarminSyncing(false);
    }
  };

  const handleDisconnectGarmin = async () => {
    try {
      const idToken = await auth.getIdToken();
      if (idToken) {
        await fetch("/api/garmin/disconnect", {
          method: "POST",
          headers: { Authorization: `Bearer ${idToken}` },
        });
      }
      setGarminConnection({ connected: false, lastSyncedAt: null });
      showToast("success", "Garmin Disconnected", "Personal API key removed.");
    } catch {
      showToast("error", "Disconnect Failed", "Could not unlink Garmin.");
    }
  };

  const handleLoadDemoGarmin = () => {
    const demo = generateDemoGarminMetrics(getRelativeDateISO(0));
    setGarminMetrics(demo);
    garminMetricsRef.current = demo;
    saveGarminMetricsBatchToCloud(userId, demo).catch(() => {});
    showToast(
      "success",
      "Sample Recovery Loaded",
      "Preview Sleep, Body Battery, HRV, Stress & Steps."
    );
  };

  const handleClearDemoGarmin = () => {
    const demoDates = garminMetricsRef.current
      .filter((m) => m.source === "demo")
      .map((m) => m.date);
    const remaining = garminMetricsRef.current.filter(
      (m) => m.source !== "demo"
    );
    setGarminMetrics(remaining);
    garminMetricsRef.current = remaining;
    if (demoDates.length > 0) {
      saveGarminMetricsBatchToCloud(userId, [], {
        removeDates: demoDates,
      }).catch(() => {});
    }
    showToast("success", "Sample Recovery Cleared", "Removed demo Garmin data.");
  };

  const handleSaveGarminPinnedStats = (nextStats: GarminStatKey[]) => {
    const normalized = normalizeGarminPinnedStats(nextStats);
    setGarminPinnedStats(normalized);
    if (userId) {
      saveUserSettingsToCloud(userId, { garminPinnedStats: normalized }).catch(
        () => {}
      );
    }
    showToast("success", "Recovery Stats Updated", "Saved your 4 pinned metrics.");
  };

  const handleOpenModule = (
    moduleKey: ActiveWorkspaceModule,
    uniTab?: TabKey
  ) => {
    setActiveModule(moduleKey);
    if (moduleKey === "university" && uniTab) {
      setActiveTab(uniTab);
    }
  };

  const todayIsoForBadge = getRelativeDateISO(0);
  const dueAssessmentCount = assessments.filter((a) =>
    isAssessmentInNotifyWindow(a, todayIsoForBadge)
  ).length;
  const missedCount = sessions.filter((s) => s.status === "missed").length;

  const navItems: {
    key: TabKey;
    label: string;
    icon: typeof CalendarCheck2;
    badge?: number;
  }[] = [
    { key: "today", label: "Today", icon: CalendarCheck2 },
    { key: "calendar", label: "Calendar", icon: CalendarDays },
    {
      key: "assessments",
      label: "Assessments",
      icon: ClipboardCheck,
      badge: dueAssessmentCount > 0 ? dueAssessmentCount : undefined,
    },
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
        className={`pointer-events-none fixed inset-x-0 top-0 mx-auto h-40 max-w-md bg-gradient-to-b to-transparent ${
          activeModule === "home"
            ? "from-emerald-500/10"
            : activeModule === "focus"
              ? "from-amber-500/10"
              : activeModule === "fitness"
                ? "from-orange-500/10"
                : "from-indigo-500/10"
        }`}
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
      <main
        className={`pt-safe relative z-10 flex-1 px-4 ${
          activeModule === "university" ? "pb-nav-safe" : "pb-safe"
        }`}
      >
        {/* Top Module Breadcrumb Bar when inside a workspace module */}
        {activeModule !== "hub" && (
          <div className="mb-4 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setActiveModule("hub")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-zinc-900/90 px-2.5 py-1.5 text-xs font-semibold text-zinc-300 transition active:scale-95 hover:bg-zinc-800 hover:text-zinc-50"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <LayoutGrid className="h-3.5 w-3.5 text-zinc-400" />
              Modules
            </button>

            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                activeModule === "university"
                  ? "border-indigo-400/30 bg-indigo-500/15 text-indigo-200"
                  : activeModule === "focus"
                    ? "border-amber-400/30 bg-amber-500/15 text-amber-200"
                    : activeModule === "fitness"
                      ? "border-orange-400/30 bg-orange-500/15 text-orange-200"
                      : "border-emerald-400/30 bg-emerald-500/15 text-emerald-200"
              }`}
            >
              {activeModule === "university" ? (
                <>
                  <GraduationCap className="h-3.5 w-3.5" />
                  University
                </>
              ) : activeModule === "focus" ? (
                <>
                  <Timer className="h-3.5 w-3.5" />
                  Study &amp; Focus
                </>
              ) : activeModule === "fitness" ? (
                <>
                  <Activity className="h-3.5 w-3.5" />
                  Fitness
                </>
              ) : (
                <>
                  <Home className="h-3.5 w-3.5" />
                  Home
                </>
              )}
            </span>
          </div>
        )}

        {devModeActive && (
          <div className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-1.5 text-[11px] font-medium text-amber-200">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
              Developer Mode Active
            </span>
            <button
              type="button"
              onClick={() => setDevMode(false)}
              className="rounded-md border border-amber-400/30 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-100 transition active:scale-95 hover:bg-amber-500/25"
            >
              Exit Dev
            </button>
          </div>
        )}

        {/* Main Screen (Module Hub) */}
        {activeModule === "hub" && (
          <ModuleHub
            account={{
              displayName: auth.user.displayName,
              email: auth.user.email,
              photoURL: auth.user.photoURL,
            }}
            sessions={sessions}
            assessments={assessments}
            homeReminders={homeReminders}
            focusSessions={focusSessions}
            fitnessActivities={fitnessActivities}
            fitnessGoals={fitnessGoals}
            cloudStatus={cloudStatus}
            onOpenModule={handleOpenModule}
            onSignOut={auth.signOut}
          />
        )}

        {/* Fitness Module */}
        {activeModule === "fitness" && (
          <FitnessModule
            activities={fitnessActivities}
            focusSessions={focusSessions}
            goals={fitnessGoals}
            strava={stravaConnection}
            syncing={stravaSyncing}
            backfillProgress={stravaBackfillProgress}
            connecting={stravaConnecting}
            onConnectStrava={handleConnectStrava}
            onSyncStrava={handleSyncStrava}
            onDisconnectStrava={handleDisconnectStrava}
            garmin={garminConnection}
            garminMetrics={garminMetrics}
            garminPinnedStats={garminPinnedStats}
            garminSyncing={garminSyncing}
            garminConnecting={garminConnecting}
            onConnectGarmin={handleConnectGarmin}
            onSyncGarmin={handleSyncGarmin}
            onDisconnectGarmin={handleDisconnectGarmin}
            onSaveGarminPinnedStats={handleSaveGarminPinnedStats}
            onLoadDemoGarmin={handleLoadDemoGarmin}
            onClearDemoGarmin={handleClearDemoGarmin}
            onSaveGoals={handleSaveFitnessGoals}
            onLoadDemoActivities={handleLoadDemoActivities}
            onClearDemoActivities={handleClearDemoActivities}
          />
        )}

        {/* Study & Focus Module */}
        {activeModule === "focus" && (
          <FocusModule
            focusSessions={focusSessions}
            timetableSessions={sessions}
            assessments={assessments}
            onLogSession={handleLogFocusSession}
            onDeleteSession={handleDeleteFocusSession}
          />
        )}

        {/* Home Module */}
        {activeModule === "home" && (
          <HomeModule
            reminders={homeReminders}
            onSaveReminder={handleSaveHomeReminder}
            onCompleteReminder={handleCompleteHomeReminder}
            onReopenReminder={handleReopenHomeReminder}
            onDeleteReminder={handleDeleteHomeReminder}
            onClearCompleted={handleClearCompletedHomeReminders}
            pwa={pwa}
          />
        )}

        {/* University Module */}
        {activeModule === "university" && (
          <>
            {activeTab === "today" && (
              <TodayTab
                sessions={sessions}
                fitnessActivities={fitnessActivities}
                onSetStatus={handleSetStatus}
                pwa={pwa}
                devMode={devModeActive}
              />
            )}
            {activeTab === "calendar" && (
              <CalendarTab
                sessions={sessions}
                fitnessActivities={fitnessActivities}
                onSetStatus={handleSetStatus}
              />
            )}
            {activeTab === "assessments" && (
              <AssessmentsTab
                assessments={assessments}
                countdownUnit={countdownUnit}
                onChangeCountdownUnit={handleChangeCountdownUnit}
                onSaveAssessment={handleSaveAssessment}
                onCompleteAssessment={handleCompleteAssessment}
                onReopenAssessment={handleReopenAssessment}
                onDeleteAssessment={handleDeleteAssessment}
                pwa={pwa}
              />
            )}
            {activeTab === "catch-up" && (
              <CatchUpTab
                sessions={sessions}
                onSetStatus={handleSetStatus}
                onUpdateNotes={handleUpdateNotes}
                onClearSection={handleClearCatchUpSection}
              />
            )}
            {activeTab === "stats" && <StatsTab sessions={sessions} />}
            {activeTab === "settings" && (
              <SettingsTab
                account={{
                  displayName: auth.user.displayName,
                  email: auth.user.email,
                  photoURL: auth.user.photoURL,
                }}
                onSignOut={auth.signOut}
                isDevAccount={isDevAccount}
                devMode={devModeActive}
                onToggleDevMode={() => setDevMode((prev) => !prev)}
                icsUrl={icsUrl}
                lastSyncedAt={lastSyncedAt}
                cloudStatus={cloudStatus}
                cloudError={cloudError}
                onSaveIcsUrl={handleSaveIcsUrl}
                onSyncNow={handleSyncNow}
                onWipeTimetable={handleWipeTimetable}
                pwa={pwa}
              />
            )}
          </>
        )}
      </main>

      {/* Bottom iOS-style frosted tab bar (University module) */}
      {activeModule === "university" && (
        <nav
          aria-label="University navigation"
          className="pb-safe fixed inset-x-0 bottom-0 z-30 mx-auto max-w-md border-t border-white/10 bg-zinc-950/85 backdrop-blur-xl"
        >
          <div className="grid grid-cols-6 px-1 pt-2">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.key;

              return (
                <button
                  key={item.key}
                  type="button"
                  aria-current={isActive ? "page" : undefined}
                  onClick={() => setActiveTab(item.key)}
                  className={`relative flex min-h-[50px] flex-col items-center justify-center gap-1 rounded-xl px-0.5 py-1 transition active:scale-95 ${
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
                    className={`truncate text-[10px] font-medium leading-none ${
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
      )}
    </div>
  );
}
