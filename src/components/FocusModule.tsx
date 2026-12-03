"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  CalendarDays,
  Check,
  Clock,
  Coffee,
  Flame,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Square,
  Timer,
  Trash2,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type {
  Assessment,
  FocusSession,
  FocusTimerMode,
  TimetableSession,
} from "@/types/timetable";
import { formatShortDate, getRelativeDateISO } from "@/lib/dateUtils";
import {
  filterFocusSessionsByRange,
  formatStudyDuration,
  formatTimerClock,
  getCurrentPeriodLabels,
  getFocusTotals,
  getModuleStudyBreakdown,
  type StudyRangeFilter,
} from "@/lib/focusUtils";

export interface FocusSessionDraft {
  date: string;
  durationSeconds: number;
  mode: FocusTimerMode;
  label?: string;
  moduleCode?: string;
  assessmentId?: string;
  startedAt: string;
  completedAt: string;
}

interface FocusModuleProps {
  focusSessions: FocusSession[];
  timetableSessions: TimetableSession[];
  assessments: Assessment[];
  onLogSession: (draft: FocusSessionDraft) => void;
  onDeleteSession: (id: string) => void;
}

type ActiveTimerTab = "pomodoro" | "break" | "stopwatch";

const FOCUS_PRESETS_MIN = [15, 25, 45, 60];
const BREAK_PRESETS_MIN = [5, 10, 15];

function playCompletionChime() {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [523.25, 659.25, 783.99]; // C5 -> E5 -> G5
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      const start = ctx.currentTime + idx * 0.14;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.14, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.38);
    });
  } catch {
    // Ignore audio errors when autoplay is restricted
  }
}

export function FocusModule({
  focusSessions,
  timetableSessions,
  assessments,
  onLogSession,
  onDeleteSession,
}: FocusModuleProps) {
  const todayIso = getRelativeDateISO(0);
  const { monthName, yearLabel } = useMemo(
    () => getCurrentPeriodLabels(todayIso),
    [todayIso]
  );

  // Timer configuration & state
  const [timerTab, setTimerTab] = useState<ActiveTimerTab>("pomodoro");
  const [focusMinutes, setFocusMinutes] = useState<number>(25);
  const [breakMinutes, setBreakMinutes] = useState<number>(5);
  const [customMinutesInput, setCustomMinutesInput] = useState<string>("");
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [completionBanner, setCompletionBanner] = useState<string | null>(null);

  // Wall-clock refs so backgrounding the tab never drifts
  const accumulatedMsRef = useRef<number>(0);
  const startedRunMsRef = useRef<number | null>(null);
  const sessionStartedIsoRef = useRef<string | null>(null);
  const completedRef = useRef<boolean>(false);

  // Session tagging state
  const [selectedModule, setSelectedModule] = useState<string>("");
  const [customModuleInput, setCustomModuleInput] = useState<string>("");
  const [sessionLabel, setSessionLabel] = useState<string>("");
  const [linkedAssessmentId, setLinkedAssessmentId] = useState<string>("");

  // History & manual log state
  const [rangeFilter, setRangeFilter] = useState<StudyRangeFilter>("month");
  const [manualOpen, setManualOpen] = useState<boolean>(false);
  const [manualDate, setManualDate] = useState<string>(todayIso);
  const [manualHours, setManualHours] = useState<string>("0");
  const [manualMinutes, setManualMinutes] = useState<string>("30");
  const [manualModule, setManualModule] = useState<string>("");
  const [manualLabel, setManualLabel] = useState<string>("");
  const [manualError, setManualError] = useState<string | null>(null);

  // Derived totals (Today, This Month, This Year, All Time)
  const totals = useMemo(
    () => getFocusTotals(focusSessions, todayIso),
    [focusSessions, todayIso]
  );

  // Available University module codes from timetable + assessments + previous focus logs
  const availableModules = useMemo(() => {
    const set = new Set<string>();
    for (const s of timetableSessions) {
      if (s.moduleCode?.trim()) set.add(s.moduleCode.trim().toUpperCase());
    }
    for (const a of assessments) {
      if (a.moduleCode?.trim()) set.add(a.moduleCode.trim().toUpperCase());
    }
    for (const f of focusSessions) {
      if (f.moduleCode?.trim()) set.add(f.moduleCode.trim().toUpperCase());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [timetableSessions, assessments, focusSessions]);

  const upcomingAssessments = useMemo(
    () => assessments.filter((a) => !a.completed).slice(0, 4),
    [assessments]
  );

  const filteredSessions = useMemo(
    () => filterFocusSessionsByRange(focusSessions, rangeFilter, todayIso),
    [focusSessions, rangeFilter, todayIso]
  );

  const moduleBreakdown = useMemo(
    () => getModuleStudyBreakdown(filteredSessions),
    [filteredSessions]
  );

  const targetSeconds =
    timerTab === "pomodoro"
      ? focusMinutes * 60
      : timerTab === "break"
        ? breakMinutes * 60
        : 0;

  const displaySeconds =
    timerTab === "stopwatch"
      ? elapsedSeconds
      : Math.max(0, targetSeconds - elapsedSeconds);

  const effectiveModuleCode = (
    selectedModule === "__custom__" ? customModuleInput : selectedModule
  )
    .trim()
    .toUpperCase();

  const finalizeAndLog = useCallback(
    (durationSec: number, mode: FocusTimerMode) => {
      const rounded = Math.max(1, Math.round(durationSec));
      const nowIso = new Date().toISOString();
      onLogSession({
        date: getRelativeDateISO(0),
        durationSeconds: rounded,
        mode,
        label: sessionLabel.trim() || undefined,
        moduleCode: effectiveModuleCode || undefined,
        assessmentId: linkedAssessmentId || undefined,
        startedAt: sessionStartedIsoRef.current ?? nowIso,
        completedAt: nowIso,
      });
    },
    [effectiveModuleCode, linkedAssessmentId, onLogSession, sessionLabel]
  );

  const resetTimerState = useCallback(() => {
    setIsRunning(false);
    setElapsedSeconds(0);
    accumulatedMsRef.current = 0;
    startedRunMsRef.current = null;
    sessionStartedIsoRef.current = null;
    completedRef.current = false;
  }, []);

  // Wall-clock tick loop
  useEffect(() => {
    if (!isRunning) return;

    const tick = () => {
      const now = Date.now();
      const delta = startedRunMsRef.current ? now - startedRunMsRef.current : 0;
      const totalMs = accumulatedMsRef.current + delta;
      const totalSec = Math.floor(totalMs / 1000);

      if (timerTab !== "stopwatch" && totalSec >= targetSeconds) {
        setElapsedSeconds(targetSeconds);
        setIsRunning(false);
        accumulatedMsRef.current = 0;
        startedRunMsRef.current = null;

        if (!completedRef.current) {
          completedRef.current = true;
          if (soundEnabled) playCompletionChime();

          if (timerTab === "pomodoro") {
            finalizeAndLog(targetSeconds, "pomodoro");
            setCompletionBanner(
              `Logged ${formatStudyDuration(targetSeconds)} focus session! Take a short break.`
            );
          } else {
            setCompletionBanner("Break complete! Ready for your next focus block.");
          }
        }
        return;
      }

      setElapsedSeconds(totalSec);
    };

    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [isRunning, timerTab, targetSeconds, soundEnabled, finalizeAndLog]);

  const handleToggleRun = () => {
    setCompletionBanner(null);
    if (isRunning) {
      if (startedRunMsRef.current) {
        accumulatedMsRef.current += Date.now() - startedRunMsRef.current;
      }
      startedRunMsRef.current = null;
      setIsRunning(false);
    } else {
      if (!sessionStartedIsoRef.current) {
        sessionStartedIsoRef.current = new Date().toISOString();
      }
      completedRef.current = false;
      startedRunMsRef.current = Date.now();
      setIsRunning(true);
    }
  };

  const handleFinishEarly = () => {
    let totalMs = accumulatedMsRef.current;
    if (isRunning && startedRunMsRef.current) {
      totalMs += Date.now() - startedRunMsRef.current;
    }
    const studiedSec = Math.floor(totalMs / 1000);
    if (studiedSec < 10) return;

    if (timerTab !== "break") {
      finalizeAndLog(
        studiedSec,
        timerTab === "stopwatch" ? "stopwatch" : "pomodoro"
      );
      setCompletionBanner(
        `Logged ${formatStudyDuration(studiedSec)} to your study totals.`
      );
    }
    resetTimerState();
  };

  const handleSwitchTab = (next: ActiveTimerTab) => {
    if (next === timerTab) return;
    resetTimerState();
    setCompletionBanner(null);
    setTimerTab(next);
  };

  const handleApplyCustomMinutes = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Math.round(Number(customMinutesInput));
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 240) return;
    resetTimerState();
    setFocusMinutes(parsed);
    setCustomMinutesInput("");
  };

  const handleSelectAssessmentQuickFill = (assessment: Assessment) => {
    setSessionLabel(assessment.title);
    setLinkedAssessmentId(assessment.id);
    if (assessment.moduleCode) {
      setSelectedModule(assessment.moduleCode.toUpperCase());
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const h = Math.max(0, Math.floor(Number(manualHours) || 0));
    const m = Math.max(0, Math.floor(Number(manualMinutes) || 0));
    const totalSec = (h * 60 + m) * 60;

    if (totalSec <= 0) {
      setManualError("Enter at least 1 minute of study time.");
      return;
    }
    if (!manualDate) {
      setManualError("Select a date for this session.");
      return;
    }

    const nowIso = new Date().toISOString();
    onLogSession({
      date: manualDate,
      durationSeconds: totalSec,
      mode: "manual",
      label: manualLabel.trim() || undefined,
      moduleCode: manualModule.trim().toUpperCase() || undefined,
      startedAt: nowIso,
      completedAt: nowIso,
    });

    setManualOpen(false);
    setManualError(null);
    setManualHours("0");
    setManualMinutes("30");
    setManualLabel("");
    setManualModule("");
  };

  // SVG Ring math
  const radius = 84;
  const circumference = 2 * Math.PI * radius;
  const progressRatio =
    timerTab === "stopwatch"
      ? (elapsedSeconds % 3600) / 3600
      : targetSeconds > 0
        ? Math.min(1, elapsedSeconds / targetSeconds)
        : 0;
  const strokeOffset = circumference * (1 - progressRatio);

  const canFinishAndLog = timerTab !== "break" && elapsedSeconds >= 10;

  return (
    <div className="space-y-5 pb-10">
      {/* Header */}
      <header className="flex items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
            Deep Work &amp; Study Log
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-zinc-50">
            Study &amp; Focus
          </h1>
        </div>

        <div className="flex items-center gap-1.5">
          {totals.streakDays > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-200">
              <Flame className="h-3.5 w-3.5 text-amber-400" />
              {totals.streakDays}d
            </span>
          )}
          <span className="rounded-full border border-white/10 bg-zinc-900/90 px-2.5 py-1 text-xs font-medium text-zinc-300 tabular-nums">
            Today: {formatStudyDuration(totals.todaySeconds)}
          </span>
        </div>
      </header>

      {/* Study Totals Dashboard: This Month / This Year / All Time */}
      <section className="grid grid-cols-3 gap-2">
        <div className="rounded-2xl border border-amber-400/25 bg-gradient-to-b from-amber-500/[0.12] to-zinc-900/90 p-3">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-300/90">
              This Month
            </span>
            <CalendarDays className="h-3.5 w-3.5 text-amber-400" />
          </div>
          <p className="mt-2 text-lg font-bold leading-none text-zinc-50 tabular-nums">
            {formatStudyDuration(totals.monthSeconds)}
          </p>
          <p className="mt-1.5 truncate text-[10px] text-zinc-400">
            {monthName} · {totals.monthCount}{" "}
            {totals.monthCount === 1 ? "session" : "sessions"}
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-zinc-900/85 p-3">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              This Year
            </span>
            <Clock className="h-3.5 w-3.5 text-indigo-400" />
          </div>
          <p className="mt-2 text-lg font-bold leading-none text-zinc-50 tabular-nums">
            {formatStudyDuration(totals.yearSeconds)}
          </p>
          <p className="mt-1.5 truncate text-[10px] text-zinc-400">
            {yearLabel} · {totals.yearCount}{" "}
            {totals.yearCount === 1 ? "session" : "sessions"}
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-zinc-900/85 p-3">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              All Time
            </span>
            <Trophy className="h-3.5 w-3.5 text-emerald-400" />
          </div>
          <p className="mt-2 text-lg font-bold leading-none text-zinc-50 tabular-nums">
            {formatStudyDuration(totals.allTimeSeconds)}
          </p>
          <p className="mt-1.5 truncate text-[10px] text-zinc-400">
            {totals.allTimeCount}{" "}
            {totals.allTimeCount === 1 ? "session" : "sessions"} total
          </p>
        </div>
      </section>

      {/* Main Focus Timer Card */}
      <section className="rounded-2xl border border-white/10 bg-zinc-900/85 p-4 shadow-xl shadow-black/25">
        {/* Mode Switcher + Sound Toggle */}
        <div className="flex items-center justify-between gap-2">
          <div className="grid flex-1 grid-cols-3 rounded-xl border border-white/10 bg-zinc-950/75 p-1">
            {(
              [
                { key: "pomodoro", label: "Focus", icon: Timer },
                { key: "break", label: "Break", icon: Coffee },
                { key: "stopwatch", label: "Stopwatch", icon: Clock },
              ] as const
            ).map(({ key, label, icon: Icon }) => {
              const active = timerTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleSwitchTab(key)}
                  className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold transition ${
                    active
                      ? key === "break"
                        ? "bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/35"
                        : "bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/35"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setSoundEnabled((prev) => !prev)}
            aria-label={soundEnabled ? "Mute timer chime" : "Enable timer chime"}
            title={soundEnabled ? "Chime on" : "Chime muted"}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-zinc-950/75 text-zinc-400 transition hover:text-zinc-100"
          >
            {soundEnabled ? (
              <Volume2 className="h-4 w-4 text-amber-300" />
            ) : (
              <VolumeX className="h-4 w-4" />
            )}
          </button>
        </div>

        {/* Duration Presets (Pomodoro / Break) */}
        {timerTab !== "stopwatch" && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            {(timerTab === "pomodoro"
              ? FOCUS_PRESETS_MIN
              : BREAK_PRESETS_MIN
            ).map((mins) => {
              const isSelected =
                (timerTab === "pomodoro" ? focusMinutes : breakMinutes) === mins;
              return (
                <button
                  key={mins}
                  type="button"
                  disabled={isRunning}
                  onClick={() => {
                    resetTimerState();
                    if (timerTab === "pomodoro") {
                      setFocusMinutes(mins);
                    } else {
                      setBreakMinutes(mins);
                    }
                  }}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition disabled:opacity-45 ${
                    isSelected
                      ? timerTab === "break"
                        ? "border-emerald-400/40 bg-emerald-500/20 text-emerald-200"
                        : "border-amber-400/40 bg-amber-500/20 text-amber-200"
                      : "border-white/10 bg-zinc-950/60 text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {mins}m
                </button>
              );
            })}

            {timerTab === "pomodoro" && (
              <form
                onSubmit={handleApplyCustomMinutes}
                className="ml-auto flex items-center gap-1"
              >
                <input
                  type="number"
                  min={1}
                  max={240}
                  disabled={isRunning}
                  value={customMinutesInput}
                  onChange={(e) => setCustomMinutesInput(e.target.value)}
                  placeholder="Custom"
                  aria-label="Custom focus minutes"
                  className="w-20 rounded-lg border border-white/10 bg-zinc-950/75 px-2 py-1 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-amber-400/50 focus:outline-none disabled:opacity-45"
                />
                {customMinutesInput.trim() !== "" && (
                  <button
                    type="submit"
                    className="rounded-lg bg-amber-500/20 px-2 py-1 text-xs font-semibold text-amber-200 ring-1 ring-amber-400/35 hover:bg-amber-500/30"
                  >
                    Set
                  </button>
                )}
              </form>
            )}
          </div>
        )}

        {/* Circular Timer Ring */}
        <div className="my-5 flex flex-col items-center justify-center">
          <div className="relative flex h-52 w-52 items-center justify-center">
            <svg
              className="h-full w-full -rotate-90"
              viewBox="0 0 200 200"
              aria-hidden="true"
            >
              <circle
                cx="100"
                cy="100"
                r={radius}
                fill="none"
                stroke="rgba(255,255,255,0.07)"
                strokeWidth="10"
              />
              <circle
                cx="100"
                cy="100"
                r={radius}
                fill="none"
                stroke={
                  timerTab === "break"
                    ? "url(#breakTimerGrad)"
                    : "url(#focusTimerGrad)"
                }
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeOffset}
                className="transition-all duration-300"
              />
              <defs>
                <linearGradient
                  id="focusTimerGrad"
                  x1="0%"
                  y1="0%"
                  x2="100%"
                  y2="100%"
                >
                  <stop offset="0%" stopColor="#fbbf24" />
                  <stop offset="100%" stopColor="#f97316" />
                </linearGradient>
                <linearGradient
                  id="breakTimerGrad"
                  x1="0%"
                  y1="0%"
                  x2="100%"
                  y2="100%"
                >
                  <stop offset="0%" stopColor="#34d399" />
                  <stop offset="100%" stopColor="#14b8a6" />
                </linearGradient>
              </defs>
            </svg>

            <div className="absolute inset-0 flex flex-col items-center justify-center px-5 text-center">
              <span
                className={`text-[10px] font-semibold uppercase tracking-widest ${
                  timerTab === "break" ? "text-emerald-300" : "text-amber-300"
                }`}
              >
                {isRunning
                  ? timerTab === "break"
                    ? "Recharging"
                    : "Focusing"
                  : elapsedSeconds > 0
                    ? "Paused"
                    : timerTab === "stopwatch"
                      ? "Open Study"
                      : timerTab === "break"
                        ? "Short Break"
                        : "Ready"}
              </span>
              <span className="mt-1 text-4xl font-bold tracking-tight text-zinc-50 tabular-nums">
                {formatTimerClock(displaySeconds)}
              </span>
              {(effectiveModuleCode || sessionLabel.trim()) && (
                <span className="mt-1.5 max-w-[140px] truncate rounded-full border border-white/10 bg-zinc-950/75 px-2.5 py-0.5 text-[10px] font-medium text-zinc-300">
                  {effectiveModuleCode
                    ? `${effectiveModuleCode}${sessionLabel.trim() ? ` · ${sessionLabel.trim()}` : ""}`
                    : sessionLabel.trim()}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Completion Banner */}
        {completionBanner && (
          <div className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-emerald-400/30 bg-emerald-500/15 px-3 py-2 text-xs text-emerald-100">
            <span className="inline-flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
              {completionBanner}
            </span>
            <button
              type="button"
              onClick={() => setCompletionBanner(null)}
              aria-label="Dismiss banner"
              className="text-emerald-300 hover:text-emerald-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Primary Timer Controls */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleToggleRun}
            className={`inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-zinc-950 shadow-lg transition active:scale-[0.98] ${
              timerTab === "break"
                ? "bg-emerald-400 shadow-emerald-500/20 hover:bg-emerald-300"
                : "bg-amber-400 shadow-amber-500/20 hover:bg-amber-300"
            }`}
          >
            {isRunning ? (
              <>
                <Pause className="h-4 w-4 fill-current" />
                Pause
              </>
            ) : (
              <>
                <Play className="h-4 w-4 fill-current" />
                {elapsedSeconds > 0 ? "Resume" : "Start"}
              </>
            )}
          </button>

          {canFinishAndLog && (
            <button
              type="button"
              onClick={handleFinishEarly}
              className="inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3.5 text-xs font-semibold text-emerald-200 transition active:scale-95 hover:bg-emerald-500/25"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              Finish &amp; Log
            </button>
          )}

          {elapsedSeconds > 0 && (
            <button
              type="button"
              onClick={resetTimerState}
              aria-label="Reset timer"
              title="Reset timer"
              className="flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-xl border border-white/10 bg-zinc-950/75 text-zinc-400 transition active:scale-95 hover:text-zinc-100"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Optional Study Context Tagging */}
        {timerTab !== "break" && (
          <div className="mt-4 space-y-2.5 border-t border-white/[0.06] pt-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                <BookOpen className="h-3.5 w-3.5 text-amber-400" />
                What are you studying?
              </span>
              {(selectedModule || sessionLabel) && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedModule("");
                    setCustomModuleInput("");
                    setSessionLabel("");
                    setLinkedAssessmentId("");
                  }}
                  className="text-[11px] text-zinc-500 hover:text-zinc-300"
                >
                  Clear
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <select
                value={selectedModule}
                onChange={(e) => setSelectedModule(e.target.value)}
                aria-label="Select module"
                className="rounded-xl border border-white/10 bg-zinc-950/80 px-3 py-2 text-xs text-zinc-200 focus:border-amber-400/50 focus:outline-none"
              >
                <option value="">General Study (no module)</option>
                {availableModules.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
                <option value="__custom__">+ Custom module code...</option>
              </select>

              <input
                type="text"
                value={sessionLabel}
                onChange={(e) => {
                  setSessionLabel(e.target.value);
                  setLinkedAssessmentId("");
                }}
                placeholder="Topic (e.g. Week 5 slides)"
                className="rounded-xl border border-white/10 bg-zinc-950/80 px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-amber-400/50 focus:outline-none"
              />
            </div>

            {selectedModule === "__custom__" && (
              <input
                type="text"
                value={customModuleInput}
                onChange={(e) => setCustomModuleInput(e.target.value)}
                placeholder="Enter module code (e.g. CS204)"
                className="w-full rounded-xl border border-amber-400/30 bg-zinc-950/80 px-3 py-2 text-xs uppercase text-zinc-100 placeholder:normal-case placeholder:text-zinc-500 focus:border-amber-400/60 focus:outline-none"
              />
            )}

            {upcomingAssessments.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="text-[10px] font-medium text-zinc-500">
                  Quick link:
                </span>
                {upcomingAssessments.map((assessment) => {
                  const active = linkedAssessmentId === assessment.id;
                  return (
                    <button
                      key={assessment.id}
                      type="button"
                      onClick={() => handleSelectAssessmentQuickFill(assessment)}
                      className={`max-w-[180px] truncate rounded-lg border px-2 py-1 text-[10px] font-medium transition ${
                        active
                          ? "border-amber-400/40 bg-amber-500/20 text-amber-200"
                          : "border-white/10 bg-zinc-950/60 text-zinc-400 hover:border-white/20 hover:text-zinc-200"
                      }`}
                    >
                      {assessment.moduleCode
                        ? `${assessment.moduleCode}: ${assessment.title}`
                        : assessment.title}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Manual Study Log Collapsible */}
      <section className="rounded-2xl border border-white/10 bg-zinc-900/70 p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-xs font-semibold text-zinc-200">
              Studied offline?
            </h2>
            <p className="text-[11px] text-zinc-500">
              Log past study time so your monthly &amp; yearly totals stay exact.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setManualOpen((prev) => !prev);
              setManualError(null);
            }}
            className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-white/10 bg-zinc-950/80 px-3 py-1.5 text-xs font-semibold text-zinc-200 transition active:scale-95 hover:border-amber-400/40 hover:text-amber-200"
          >
            {manualOpen ? (
              <>
                <X className="h-3.5 w-3.5" />
                Close
              </>
            ) : (
              <>
                <Plus className="h-3.5 w-3.5" />
                Log Time
              </>
            )}
          </button>
        </div>

        {manualOpen && (
          <form
            onSubmit={handleManualSubmit}
            className="mt-3.5 space-y-3 border-t border-white/[0.06] pt-3.5"
          >
            <div className="grid grid-cols-3 gap-2">
              <label className="block">
                <span className="text-[10px] font-medium uppercase tracking-wider text-zinc-400">
                  Date
                </span>
                <input
                  type="date"
                  value={manualDate}
                  max={todayIso}
                  onChange={(e) => setManualDate(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-950/80 px-2.5 py-2 text-xs text-zinc-100 focus:border-amber-400/50 focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="text-[10px] font-medium uppercase tracking-wider text-zinc-400">
                  Hours
                </span>
                <input
                  type="number"
                  min={0}
                  max={16}
                  value={manualHours}
                  onChange={(e) => setManualHours(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-950/80 px-2.5 py-2 text-xs text-zinc-100 focus:border-amber-400/50 focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="text-[10px] font-medium uppercase tracking-wider text-zinc-400">
                  Minutes
                </span>
                <input
                  type="number"
                  min={0}
                  max={59}
                  value={manualMinutes}
                  onChange={(e) => setManualMinutes(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-950/80 px-2.5 py-2 text-xs text-zinc-100 focus:border-amber-400/50 focus:outline-none"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={manualModule}
                onChange={(e) => setManualModule(e.target.value)}
                placeholder="Module (optional)"
                list="focus-module-options"
                className="rounded-xl border border-white/10 bg-zinc-950/80 px-3 py-2 text-xs uppercase text-zinc-100 placeholder:normal-case placeholder:text-zinc-500 focus:border-amber-400/50 focus:outline-none"
              />
              <datalist id="focus-module-options">
                {availableModules.map((code) => (
                  <option key={code} value={code} />
                ))}
              </datalist>

              <input
                type="text"
                value={manualLabel}
                onChange={(e) => setManualLabel(e.target.value)}
                placeholder="Notes / topic"
                className="rounded-xl border border-white/10 bg-zinc-950/80 px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-amber-400/50 focus:outline-none"
              />
            </div>

            {manualError && (
              <p className="text-xs text-rose-300">{manualError}</p>
            )}

            <button
              type="submit"
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-semibold text-zinc-950 transition active:scale-[0.98] hover:bg-amber-300"
            >
              <Check className="h-3.5 w-3.5" />
              Save Study Session
            </button>
          </form>
        )}
      </section>

      {/* Study Breakdown & History */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Study History
          </h2>

          <div className="inline-flex rounded-xl border border-white/10 bg-zinc-900/90 p-0.5">
            {(
              [
                { key: "month", label: "Month" },
                { key: "year", label: "Year" },
                { key: "all", label: "All Time" },
              ] as const
            ).map(({ key, label }) => (
              <button
                key={key}
                type="button"
                onClick={() => setRangeFilter(key)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                  rangeFilter === key
                    ? "bg-amber-500/20 text-amber-200"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Per-Module Breakdown */}
        {moduleBreakdown.length > 0 && (
          <div className="rounded-2xl border border-white/[0.08] bg-zinc-900/80 p-4 space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Time by Subject
            </p>
            <div className="space-y-2.5">
              {moduleBreakdown.map((item) => (
                <div key={item.moduleCode} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-zinc-200">
                      {item.moduleCode === "GENERAL"
                        ? "General Study"
                        : item.moduleCode}
                    </span>
                    <span className="text-zinc-400 tabular-nums">
                      <strong className="font-semibold text-zinc-100">
                        {formatStudyDuration(item.seconds)}
                      </strong>{" "}
                      ({item.percent}%)
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-950">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-amber-400 to-orange-400 transition-all duration-300"
                      style={{ width: `${Math.max(4, item.percent)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Recent Sessions List */}
        {filteredSessions.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/10 bg-zinc-900/40 px-4 py-8 text-center">
            <Timer className="mx-auto h-7 w-7 text-zinc-600" />
            <p className="mt-2 text-sm font-medium text-zinc-300">
              No study sessions logged{" "}
              {rangeFilter === "month"
                ? `in ${monthName}`
                : rangeFilter === "year"
                  ? `in ${yearLabel}`
                  : "yet"}
            </p>
            <p className="mt-1 text-xs text-zinc-500">
              Start a focus timer above or use &ldquo;Log Time&rdquo; to record
              your study hours.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {filteredSessions.slice(0, 30).map((session) => (
              <div
                key={session.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-zinc-900/80 px-3.5 py-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-bold text-amber-300 tabular-nums">
                      {formatStudyDuration(session.durationSeconds)}
                    </span>
                    {session.moduleCode && (
                      <span className="rounded-md border border-indigo-400/30 bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-200">
                        {session.moduleCode}
                      </span>
                    )}
                    <span className="rounded-md border border-white/10 bg-zinc-950/70 px-1.5 py-0.5 text-[10px] font-medium capitalize text-zinc-400">
                      {session.mode}
                    </span>
                  </div>
                  <p className="mt-1 truncate text-xs text-zinc-300">
                    {session.label?.trim() || "Focused study session"}
                  </p>
                  <p className="mt-0.5 text-[10px] text-zinc-500">
                    {formatShortDate(session.date)}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onDeleteSession(session.id)}
                  aria-label="Delete study session"
                  title="Delete study session"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/[0.07] bg-zinc-950/60 text-zinc-500 transition active:scale-95 hover:border-rose-400/30 hover:bg-rose-500/10 hover:text-rose-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
