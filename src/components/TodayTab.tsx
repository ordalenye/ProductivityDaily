"use client";

import { useState } from "react";
import {
  Activity,
  Bell,
  BellRing,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  RotateCcw,
  Sparkles,
  User,
  X,
} from "lucide-react";
import type {
  AttendanceStatus,
  StravaActivity,
  TimetableSession,
} from "@/types/timetable";
import type { PWAState } from "@/hooks/usePWA";
import {
  formatLongDate,
  formatShortDate,
  getRelativeDateISO,
} from "@/lib/dateUtils";
import {
  formatDistanceKm,
  formatSportLabel,
  formatWorkoutDuration,
} from "@/lib/fitnessUtils";
import { SESSION_TYPE_STYLES } from "./sessionStyles";

interface TodayTabProps {
  sessions: TimetableSession[];
  fitnessActivities?: StravaActivity[];
  onSetStatus: (id: string, status: AttendanceStatus) => void;
  pwa: PWAState;
  devMode: boolean;
}

export function TodayTab({
  sessions,
  fitnessActivities = [],
  onSetStatus,
  pwa,
  devMode,
}: TodayTabProps) {
  const [dayOffset, setDayOffset] = useState(0);

  const todayISO = getRelativeDateISO(0);
  const selectedISO = getRelativeDateISO(dayOffset);
  const isToday = dayOffset === 0;

  const todaySessions = [...sessions]
    .filter((s) => s.date === todayISO)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  const daySessions = [...sessions]
    .filter((s) => s.date === selectedISO)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  const dayWorkouts = [...fitnessActivities]
    .filter((a) => a.date === selectedISO)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  const loggedCount = daySessions.filter(
    (s) => s.status === "attended" || s.status === "missed" || s.status === "caught_up"
  ).length;
  const attendedCount = daySessions.filter(
    (s) => s.status === "attended"
  ).length;

  const headingLabel =
    dayOffset === 0
      ? "Today's Timetable"
      : dayOffset === -1
        ? "Yesterday's Timetable"
        : dayOffset === 1
          ? "Tomorrow's Timetable"
          : formatShortDate(selectedISO);

  return (
    <div className="space-y-5">
      {/* Header & Day Switcher */}
      <header className="space-y-3">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
              {formatLongDate(selectedISO)}
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-zinc-50">
              {headingLabel}
            </h1>
          </div>
          <div className="rounded-full border border-white/10 bg-zinc-900/90 px-3 py-1.5 text-xs font-medium text-zinc-300">
            <span className="text-emerald-400">{attendedCount}</span>
            <span className="text-zinc-500"> / {daySessions.length}</span>{" "}
            <span className="text-zinc-400">attended</span>
          </div>
        </div>

        {/* Previous / Return to Today / Next day controls */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setDayOffset((prev) => prev - 1)}
              aria-label="Previous day"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-zinc-900 text-zinc-300 transition active:scale-95 hover:bg-zinc-800 hover:text-zinc-100"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setDayOffset((prev) => prev + 1)}
              aria-label="Next day"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-zinc-900 text-zinc-300 transition active:scale-95 hover:bg-zinc-800 hover:text-zinc-100"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {!isToday && (
            <button
              type="button"
              onClick={() => setDayOffset(0)}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-indigo-500 px-3.5 text-xs font-semibold text-white shadow-sm shadow-indigo-500/25 transition active:scale-95 hover:bg-indigo-400"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Back to Today
            </button>
          )}
        </div>
      </header>

      {/* Morning Notifications Banner */}
      <section className="rounded-2xl border border-indigo-500/25 bg-gradient-to-br from-indigo-500/15 via-zinc-900/90 to-zinc-900/90 p-4 shadow-lg shadow-black/20">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-500/20 text-indigo-300 ring-1 ring-indigo-400/30">
              {pwa.morningEnabled ? (
                <BellRing className="h-5 w-5" />
              ) : (
                <Bell className="h-5 w-5" />
              )}
            </div>
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">
                {pwa.morningEnabled
                  ? "Morning Briefing Active"
                  : "Morning Briefing"}
              </h2>
              <p className="mt-0.5 text-xs leading-relaxed text-zinc-400">
                {pwa.morningEnabled
                  ? "Daily 08:00 push summary of your lectures, rooms, and catch-up count."
                  : "Get a 08:00 push notification with today's sessions before your first lecture."}
              </p>
            </div>
          </div>
        </div>

        {(!pwa.morningEnabled || devMode) && (
          <div className="mt-3.5 flex flex-wrap items-center gap-2">
            {pwa.morningEnabled ? (
              <button
                type="button"
                onClick={() =>
                  pwa.sendTestNotification(
                    `You have ${todaySessions.length} sessions today starting at ${
                      todaySessions[0]?.startTime ?? "09:00"
                    }.`
                  )
                }
                className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-2 rounded-xl border border-amber-400/35 bg-amber-500/15 px-4 py-2 text-xs font-semibold text-amber-200 transition active:scale-[0.98] hover:bg-amber-500/25"
              >
                <Sparkles className="h-4 w-4" />
                Send Test Morning Notification
              </button>
            ) : (
              <button
                type="button"
                onClick={pwa.enableMorningNotifications}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-indigo-500 px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-indigo-500/25 transition active:scale-[0.98] hover:bg-indigo-400"
              >
                <Bell className="h-4 w-4" />
                Enable Morning Notifications
              </button>
            )}
          </div>
        )}

        {pwa.feedbackMessage && (
          <p className="mt-2.5 rounded-lg border border-white/10 bg-zinc-950/70 px-3 py-2 text-xs leading-relaxed text-zinc-300">
            {pwa.feedbackMessage}
          </p>
        )}
      </section>

      {/* Progress bar */}
      <div className="flex items-center gap-3 px-0.5">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-900">
          <div
            className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-emerald-400 transition-all duration-300"
            style={{
              width:
                daySessions.length > 0
                  ? `${Math.round((loggedCount / daySessions.length) * 100)}%`
                  : "0%",
            }}
          />
        </div>
        <span className="text-[11px] font-medium text-zinc-400">
          {loggedCount}/{daySessions.length} logged
        </span>
      </div>

      {/* Sessions List */}
      <section className="space-y-3" aria-label="Day's sessions">
        {daySessions.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-zinc-900/60 p-8 text-center">
            <p className="text-sm font-medium text-zinc-200">
              {isToday
                ? "No sessions scheduled today"
                : "No sessions scheduled for this day"}
            </p>
            <p className="mt-1 text-xs text-zinc-400">
              {isToday
                ? "Enjoy the free day or clear items in your Catch-Up queue."
                : "Use the arrows above to browse other days or jump back to today."}
            </p>
          </div>
        ) : (
          daySessions.map((session) => {
            const typeStyle = SESSION_TYPE_STYLES[session.type];
            const isAttended = session.status === "attended";
            const isMissed = session.status === "missed";
            const isCaughtUp = session.status === "caught_up";

            return (
              <article
                key={session.id}
                className={`rounded-2xl border p-4 transition-colors ${
                  isAttended
                    ? "border-emerald-500/30 bg-emerald-950/15"
                    : isMissed
                      ? "border-rose-500/30 bg-rose-950/15"
                      : "border-white/[0.08] bg-zinc-900/75"
                }`}
              >
                {/* Top row: time + type badge */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold tabular-nums text-zinc-200">
                    <Clock className="h-3.5 w-3.5 text-zinc-400" />
                    <span>
                      {session.startTime} – {session.endTime}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="rounded-md bg-zinc-800/90 px-2 py-0.5 text-[11px] font-semibold tracking-wide text-zinc-300">
                      {session.moduleCode}
                    </span>
                    <span
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${typeStyle.badge}`}
                    >
                      {session.type}
                    </span>
                  </div>
                </div>

                {/* Title & Module */}
                <div className="mt-2.5">
                  <h3 className="text-[15px] font-semibold leading-snug text-zinc-50">
                    {session.title}
                  </h3>
                  <p className="mt-0.5 text-xs text-zinc-400">
                    {session.moduleName}
                  </p>
                </div>

                {/* Location & Lecturer */}
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-400">
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-zinc-500" />
                    {session.location}
                  </span>
                  {session.lecturer && (
                    <span className="inline-flex items-center gap-1.5">
                      <User className="h-3.5 w-3.5 text-zinc-500" />
                      {session.lecturer}
                    </span>
                  )}
                </div>

                {/* Quick Attended / Missed toggle buttons */}
                <div className="mt-3.5 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    aria-pressed={isAttended}
                    onClick={() =>
                      onSetStatus(
                        session.id,
                        isAttended ? "unmarked" : "attended"
                      )
                    }
                    className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold transition active:scale-[0.98] ${
                      isAttended
                        ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-200 shadow-sm shadow-emerald-500/10"
                        : "border-white/10 bg-zinc-950/60 text-zinc-300 hover:border-emerald-500/30 hover:text-emerald-200"
                    }`}
                  >
                    <Check className="h-4 w-4" />
                    Attended
                  </button>

                  <button
                    type="button"
                    aria-pressed={isMissed}
                    onClick={() =>
                      onSetStatus(
                        session.id,
                        isMissed ? "unmarked" : "missed"
                      )
                    }
                    className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold transition active:scale-[0.98] ${
                      isMissed
                        ? "border-rose-400/50 bg-rose-500/20 text-rose-200 shadow-sm shadow-rose-500/10"
                        : "border-white/10 bg-zinc-950/60 text-zinc-300 hover:border-rose-500/30 hover:text-rose-200"
                    }`}
                  >
                    <X className="h-4 w-4" />
                    Missed
                  </button>
                </div>

                {isCaughtUp && (
                  <p className="mt-2 text-center text-[11px] font-medium text-sky-300">
                    Marked as caught up
                  </p>
                )}
              </article>
            );
          })
        )}
      </section>

      {/* Strava Workouts Completed on Selected Day */}
      {dayWorkouts.length > 0 && (
        <section className="space-y-2.5">
          <h2 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-orange-400">
            <Activity className="h-3.5 w-3.5" />
            Workouts Logged ({dayWorkouts.length})
          </h2>
          {dayWorkouts.map((act) => {
            const dist = formatDistanceKm(act.distanceMeters);
            return (
              <article
                key={act.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-orange-400/25 bg-gradient-to-r from-orange-500/[0.11] via-zinc-900/90 to-zinc-900/90 p-3.5"
              >
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-orange-300 tabular-nums">
                    {act.startTime}–{act.endTime} ·{" "}
                    {formatSportLabel(act.sportType)}
                  </p>
                  <h3 className="mt-0.5 truncate text-sm font-semibold text-zinc-100">
                    {act.name}
                  </h3>
                </div>
                <div className="shrink-0 text-right text-xs font-semibold text-zinc-200 tabular-nums">
                  <p>{formatWorkoutDuration(act.movingTimeSeconds)}</p>
                  {dist && (
                    <p className="text-[11px] font-medium text-zinc-400">
                      {dist}
                    </p>
                  )}
                </div>
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}
