"use client";

import {
  Activity,
  BellRing,
  CalendarCheck2,
  ChevronRight,
  ClipboardCheck,
  Flame,
  GraduationCap,
  Home,
  LayoutGrid,
  LogOut,
  Plus,
  Settings,
  Timer,
} from "lucide-react";
import type {
  Assessment,
  FitnessGoals,
  FocusSession,
  HomeReminder,
  StravaActivity,
  TabKey,
  TimetableSession,
} from "@/types/timetable";
import { APP_MODULES, type ActiveWorkspaceModule } from "@/lib/modules";
import { formatLongDate, getRelativeDateISO } from "@/lib/dateUtils";
import { isAssessmentInNotifyWindow } from "@/lib/assessmentUtils";
import { getReminderBucket } from "@/lib/homeReminderUtils";
import { formatStudyDuration, getFocusTotals } from "@/lib/focusUtils";
import {
  getWeeklyFitnessStats,
  getWeeklyGoalStreak,
} from "@/lib/fitnessUtils";

interface ModuleHubProps {
  account: {
    displayName: string | null;
    email: string | null;
    photoURL: string | null;
  };
  sessions: TimetableSession[];
  assessments: Assessment[];
  homeReminders: HomeReminder[];
  focusSessions: FocusSession[];
  fitnessActivities: StravaActivity[];
  fitnessGoals: FitnessGoals;
  cloudStatus: "connecting" | "connected" | "local" | "error";
  onOpenModule: (moduleKey: ActiveWorkspaceModule, uniTab?: TabKey) => void;
  onSignOut: () => Promise<void>;
}

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

export function ModuleHub({
  account,
  sessions,
  assessments,
  homeReminders,
  focusSessions,
  fitnessActivities,
  fitnessGoals,
  cloudStatus,
  onOpenModule,
  onSignOut,
}: ModuleHubProps) {
  const todayIso = getRelativeDateISO(0);
  const firstName = account.displayName?.trim().split(/\s+/)[0] || null;

  // University live metrics
  const todaySessionsCount = sessions.filter((s) => s.date === todayIso).length;
  const missedCount = sessions.filter((s) => s.status === "missed").length;
  const activeAssessmentsCount = assessments.filter((a) => !a.completed).length;
  const dueAssessmentsCount = assessments.filter((a) =>
    isAssessmentInNotifyWindow(a, todayIso)
  ).length;
  const uniUrgentCount = missedCount + dueAssessmentsCount;

  // Home live metrics
  const activeReminders = homeReminders.filter((r) => !r.completed);
  const overdueRemindersCount = activeReminders.filter(
    (r) => getReminderBucket(r, todayIso) === "overdue"
  ).length;
  const dueTodayRemindersCount = activeReminders.filter(
    (r) => getReminderBucket(r, todayIso) === "today"
  ).length;
  const homeDueCount = overdueRemindersCount + dueTodayRemindersCount;

  // Focus live metrics
  const focusTotals = getFocusTotals(focusSessions, todayIso);

  // Fitness live metrics
  const fitnessStats = getWeeklyFitnessStats(
    fitnessActivities,
    todayIso,
    fitnessGoals
  );
  const fitnessStreak = getWeeklyGoalStreak(
    fitnessActivities,
    fitnessGoals.weeklyWorkoutsTarget,
    todayIso
  );

  return (
    <div className="space-y-6 pb-8">
      {/* Top Bar / Greeting */}
      <header className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
            {formatLongDate(todayIso)}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-zinc-50">
            {firstName ? `${getGreeting()}, ${firstName}` : getGreeting()}
          </h1>
          <p className="mt-1 text-xs text-zinc-400">
            Choose a module to jump into your day.
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => onOpenModule("university", "settings")}
            aria-label="Open app settings"
            title="Settings & Push Alerts"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-zinc-900/90 text-zinc-400 transition active:scale-95 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <Settings className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onSignOut()}
            aria-label="Sign out"
            title="Sign out"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-zinc-900/90 text-zinc-400 transition active:scale-95 hover:bg-rose-500/15 hover:text-rose-300"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* At-a-Glance Pulse Strip */}
      <section className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => onOpenModule("university", "today")}
          className="rounded-2xl border border-white/10 bg-zinc-900/80 p-3 text-left transition active:scale-[0.98] hover:border-indigo-400/30 hover:bg-zinc-900"
        >
          <CalendarCheck2 className="h-4 w-4 text-indigo-400" />
          <p className="mt-2 text-lg font-bold leading-none text-zinc-50 tabular-nums">
            {todaySessionsCount}
          </p>
          <p className="mt-1 text-[11px] font-medium text-zinc-400">
            Classes today
          </p>
        </button>

        <button
          type="button"
          onClick={() => onOpenModule("university", "assessments")}
          className="rounded-2xl border border-white/10 bg-zinc-900/80 p-3 text-left transition active:scale-[0.98] hover:border-amber-400/30 hover:bg-zinc-900"
        >
          <ClipboardCheck
            className={`h-4 w-4 ${
              dueAssessmentsCount > 0 ? "text-amber-400" : "text-indigo-400"
            }`}
          />
          <p className="mt-2 text-lg font-bold leading-none text-zinc-50 tabular-nums">
            {activeAssessmentsCount}
          </p>
          <p className="mt-1 text-[11px] font-medium text-zinc-400">
            {dueAssessmentsCount > 0
              ? `${dueAssessmentsCount} due soon`
              : "Assessments"}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onOpenModule("focus")}
          className="rounded-2xl border border-white/10 bg-zinc-900/80 p-3 text-left transition active:scale-[0.98] hover:border-amber-400/30 hover:bg-zinc-900"
        >
          <Timer className="h-4 w-4 text-amber-400" />
          <p className="mt-2 text-lg font-bold leading-none text-zinc-50 tabular-nums">
            {formatStudyDuration(focusTotals.monthSeconds)}
          </p>
          <p className="mt-1 text-[11px] font-medium text-zinc-400">
            Studied this month
          </p>
        </button>

        <button
          type="button"
          onClick={() => onOpenModule("home")}
          className="rounded-2xl border border-white/10 bg-zinc-900/80 p-3 text-left transition active:scale-[0.98] hover:border-emerald-400/30 hover:bg-zinc-900"
        >
          <BellRing
            className={`h-4 w-4 ${
              homeDueCount > 0 ? "text-emerald-400" : "text-zinc-400"
            }`}
          />
          <p className="mt-2 text-lg font-bold leading-none text-zinc-50 tabular-nums">
            {activeReminders.length}
          </p>
          <p className="mt-1 text-[11px] font-medium text-zinc-400">
            {homeDueCount > 0 ? `${homeDueCount} due today` : "Reminders"}
          </p>
        </button>
      </section>

      {/* Module Launcher Cards */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
            <LayoutGrid className="h-3.5 w-3.5 text-indigo-400" />
            Modules
          </h2>
          <span className="text-[11px] text-zinc-500">
            {cloudStatus === "connected"
              ? "Cloud synced"
              : cloudStatus === "connecting"
                ? "Syncing..."
                : "Local mode"}
          </span>
        </div>

        <div className="space-y-3">
          {APP_MODULES.map((mod) => {
            const isUniversity = mod.key === "university";
            const isFocus = mod.key === "focus";
            const isFitness = mod.key === "fitness";
            const Icon = isUniversity
              ? GraduationCap
              : isFocus
                ? Timer
                : isFitness
                  ? Activity
                  : Home;
            const badgeCount = isUniversity
              ? uniUrgentCount
              : isFocus || isFitness
                ? 0
                : homeDueCount;

            const cardBorder = isUniversity
              ? "border-indigo-400/25 hover:border-indigo-400/45 bg-gradient-to-br from-indigo-500/[0.11] via-zinc-900/95 to-zinc-900/95"
              : isFocus
                ? "border-amber-400/25 hover:border-amber-400/45 bg-gradient-to-br from-amber-500/[0.11] via-zinc-900/95 to-zinc-900/95"
                : isFitness
                  ? "border-orange-400/25 hover:border-orange-400/45 bg-gradient-to-br from-orange-500/[0.11] via-zinc-900/95 to-zinc-900/95"
                  : "border-emerald-400/25 hover:border-emerald-400/45 bg-gradient-to-br from-emerald-500/[0.11] via-zinc-900/95 to-zinc-900/95";

            const iconBox = isUniversity
              ? "border-indigo-400/30 bg-indigo-500/20 text-indigo-300"
              : isFocus
                ? "border-amber-400/30 bg-amber-500/20 text-amber-300"
                : isFitness
                  ? "border-orange-400/30 bg-orange-500/20 text-orange-300"
                  : "border-emerald-400/30 bg-emerald-500/20 text-emerald-300";

            return (
              <button
                key={mod.key}
                type="button"
                onClick={() => onOpenModule(mod.key)}
                className={`group relative w-full rounded-2xl border p-4 text-left shadow-lg shadow-black/25 transition active:scale-[0.985] ${cardBorder}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3.5">
                    <div
                      className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border ${iconBox}`}
                    >
                      <Icon className="h-6 w-6" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-semibold text-zinc-50">
                          {mod.name}
                        </h3>
                        {badgeCount > 0 && (
                          <span
                            className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[10px] font-bold text-white ${
                              isUniversity ? "bg-rose-500" : "bg-emerald-500"
                            }`}
                          >
                            {badgeCount}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] font-medium text-zinc-400">
                        {mod.tagline}
                      </p>
                    </div>
                  </div>

                  <ChevronRight className="mt-1 h-5 w-5 shrink-0 text-zinc-500 transition group-hover:translate-x-0.5 group-hover:text-zinc-200" />
                </div>

                <p className="mt-3 text-xs leading-relaxed text-zinc-400">
                  {mod.description}
                </p>

                {/* Live status pills */}
                <div className="mt-3.5 flex flex-wrap gap-1.5 border-t border-white/[0.06] pt-3">
                  {isUniversity ? (
                    <>
                      <span className="rounded-lg border border-white/10 bg-zinc-950/70 px-2 py-1 text-[11px] font-medium text-zinc-300">
                        {todaySessionsCount} session
                        {todaySessionsCount === 1 ? "" : "s"} today
                      </span>
                      {dueAssessmentsCount > 0 && (
                        <span className="rounded-lg border border-amber-400/30 bg-amber-500/15 px-2 py-1 text-[11px] font-medium text-amber-200">
                          {dueAssessmentsCount} assessment
                          {dueAssessmentsCount === 1 ? "" : "s"} alerting
                        </span>
                      )}
                      {missedCount > 0 && (
                        <span className="rounded-lg border border-rose-400/30 bg-rose-500/15 px-2 py-1 text-[11px] font-medium text-rose-200">
                          {missedCount} catch-up
                        </span>
                      )}
                    </>
                  ) : isFocus ? (
                    <>
                      <span className="rounded-lg border border-amber-400/30 bg-amber-500/15 px-2 py-1 text-[11px] font-medium text-amber-200 tabular-nums">
                        {formatStudyDuration(focusTotals.monthSeconds)} this
                        month
                      </span>
                      <span className="rounded-lg border border-white/10 bg-zinc-950/70 px-2 py-1 text-[11px] font-medium text-zinc-300 tabular-nums">
                        {formatStudyDuration(focusTotals.yearSeconds)} this year
                      </span>
                      <span className="rounded-lg border border-white/10 bg-zinc-950/70 px-2 py-1 text-[11px] font-medium text-zinc-300 tabular-nums">
                        {formatStudyDuration(focusTotals.allTimeSeconds)} all
                        time
                      </span>
                    </>
                  ) : isFitness ? (
                    <>
                      <span className="rounded-lg border border-orange-400/30 bg-orange-500/15 px-2 py-1 text-[11px] font-medium text-orange-200 tabular-nums">
                        {fitnessStats.workoutsCount} /{" "}
                        {fitnessGoals.weeklyWorkoutsTarget} workouts this wk
                      </span>
                      {fitnessStats.movedToday && (
                        <span className="rounded-lg border border-emerald-400/30 bg-emerald-500/15 px-2 py-1 text-[11px] font-medium text-emerald-200">
                          Moved today
                        </span>
                      )}
                      {fitnessStreak > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-zinc-950/70 px-2 py-1 text-[11px] font-medium text-zinc-300 tabular-nums">
                          <Flame className="h-3 w-3 text-orange-400" />
                          {fitnessStreak} wk streak
                        </span>
                      )}
                    </>
                  ) : (
                    <>
                      {overdueRemindersCount > 0 && (
                        <span className="rounded-lg border border-rose-400/30 bg-rose-500/15 px-2 py-1 text-[11px] font-medium text-rose-200">
                          {overdueRemindersCount} overdue
                        </span>
                      )}
                      {dueTodayRemindersCount > 0 && (
                        <span className="rounded-lg border border-emerald-400/30 bg-emerald-500/15 px-2 py-1 text-[11px] font-medium text-emerald-200">
                          {dueTodayRemindersCount} due today
                        </span>
                      )}
                      <span className="rounded-lg border border-white/10 bg-zinc-950/70 px-2 py-1 text-[11px] font-medium text-zinc-300">
                        {activeReminders.length} active reminder
                        {activeReminders.length === 1 ? "" : "s"}
                      </span>
                    </>
                  )}
                </div>
              </button>
            );
          })}

          {/* Extensible Future Module Slot */}
          <div className="flex items-center gap-3.5 rounded-2xl border border-dashed border-white/10 bg-zinc-900/35 p-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-zinc-900 text-zinc-500">
              <Plus className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-zinc-300">
                Room for more modules
              </p>
              <p className="mt-0.5 text-[11px] leading-snug text-zinc-500">
                Add new workspaces like Finance, Habits, or Work anytime to grow
                ProdDaily.
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
