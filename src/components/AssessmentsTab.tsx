"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Bell,
  BellOff,
  BellRing,
  CalendarClock,
  Check,
  CheckCircle2,
  Pencil,
  Plus,
  Repeat,
  RotateCcw,
  Timer,
  Trash2,
  X,
} from "lucide-react";
import type { Assessment, CountdownUnit } from "@/types/timetable";
import type { PWAState } from "@/hooks/usePWA";
import { formatShortDate, getRelativeDateISO } from "@/lib/dateUtils";
import {
  addDaysToIsoDate,
  formatCountdown,
  getAssessmentDueTimestamp,
  getDaysUntilIsoDate,
  isAssessmentInNotifyWindow,
} from "@/lib/assessmentUtils";

export interface AssessmentDraft {
  id?: string;
  title: string;
  moduleCode: string;
  dueDate: string;
  dueTime: string;
  isRecurring: boolean;
  recurrenceIntervalDays: number;
  notifyDaysBefore: number;
  notificationsEnabled: boolean;
  notes: string;
}

interface AssessmentsTabProps {
  assessments: Assessment[];
  countdownUnit: CountdownUnit;
  onChangeCountdownUnit: (unit: CountdownUnit) => void;
  onSaveAssessment: (draft: AssessmentDraft) => void;
  onCompleteAssessment: (id: string) => void;
  onReopenAssessment: (id: string) => void;
  onDeleteAssessment: (id: string) => void;
  pwa: PWAState;
}

const COUNTDOWN_UNITS: { key: CountdownUnit; label: string }[] = [
  { key: "days-hours", label: "Days + Hrs" },
  { key: "hours", label: "Hours" },
  { key: "minutes", label: "Minutes" },
  { key: "seconds", label: "Seconds" },
];

const RECURRENCE_PRESETS = [7, 14, 21, 30];
const NOTIFY_PRESETS = [1, 3, 5, 7, 14];

function createEmptyDraft(): AssessmentDraft {
  return {
    title: "",
    moduleCode: "",
    dueDate: getRelativeDateISO(7),
    dueTime: "09:00",
    isRecurring: false,
    recurrenceIntervalDays: 7,
    notifyDaysBefore: 3,
    notificationsEnabled: true,
    notes: "",
  };
}

export function AssessmentsTab({
  assessments,
  countdownUnit,
  onChangeCountdownUnit,
  onSaveAssessment,
  onCompleteAssessment,
  onReopenAssessment,
  onDeleteAssessment,
  pwa,
}: AssessmentsTabProps) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [formOpen, setFormOpen] = useState(false);
  const [draft, setDraft] = useState<AssessmentDraft>(createEmptyDraft);
  const [formError, setFormError] = useState<string | null>(null);
  const [showCompleted, setShowCompleted] = useState(false);

  // Live 1-second tick for real-time countdowns
  useEffect(() => {
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(interval);
  }, []);

  const todayIso = getRelativeDateISO(0);

  const activeAssessments = useMemo(
    () =>
      assessments
        .filter((a) => !a.completed)
        .sort(
          (a, b) =>
            getAssessmentDueTimestamp(a.dueDate, a.dueTime) -
            getAssessmentDueTimestamp(b.dueDate, b.dueTime)
        ),
    [assessments]
  );

  const completedAssessments = useMemo(
    () =>
      assessments
        .filter((a) => a.completed)
        .sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? "")),
    [assessments]
  );

  const notifyingNowCount = useMemo(
    () =>
      activeAssessments.filter((a) => isAssessmentInNotifyWindow(a, todayIso))
        .length,
    [activeAssessments, todayIso]
  );

  const anyNotificationsConfigured = activeAssessments.some(
    (a) => a.notificationsEnabled
  );

  const openCreateForm = () => {
    setDraft(createEmptyDraft());
    setFormError(null);
    setFormOpen(true);
  };

  const openEditForm = (assessment: Assessment) => {
    setDraft({
      id: assessment.id,
      title: assessment.title,
      moduleCode: assessment.moduleCode ?? "",
      dueDate: assessment.dueDate,
      dueTime: assessment.dueTime || "09:00",
      isRecurring: assessment.isRecurring,
      recurrenceIntervalDays: assessment.recurrenceIntervalDays || 7,
      notifyDaysBefore: assessment.notifyDaysBefore ?? 3,
      notificationsEnabled: assessment.notificationsEnabled ?? true,
      notes: assessment.notes ?? "",
    });
    setFormError(null);
    setFormOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = draft.title.trim();
    if (!trimmedTitle) {
      setFormError("Please enter an assessment or test name.");
      return;
    }
    if (!draft.dueDate) {
      setFormError("Please select a due date.");
      return;
    }

    const intervalDays = Math.max(
      1,
      Math.round(Number(draft.recurrenceIntervalDays) || 7)
    );
    const notifyDays = Math.max(
      0,
      Math.round(Number(draft.notifyDaysBefore) || 0)
    );

    onSaveAssessment({
      ...draft,
      title: trimmedTitle,
      moduleCode: draft.moduleCode.trim().toUpperCase(),
      dueTime: draft.dueTime || "09:00",
      recurrenceIntervalDays: intervalDays,
      notifyDaysBefore: notifyDays,
      notes: draft.notes.trim(),
    });

    setFormOpen(false);
    setFormError(null);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <header className="flex items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
            Tests &amp; Deadlines
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-zinc-50">
            Assessments
          </h1>
        </div>
        <button
          type="button"
          onClick={() => (formOpen ? setFormOpen(false) : openCreateForm())}
          className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-indigo-500 px-3.5 text-xs font-semibold text-white shadow-sm shadow-indigo-500/25 transition active:scale-95 hover:bg-indigo-400"
        >
          {formOpen ? (
            <>
              <X className="h-4 w-4" />
              Close
            </>
          ) : (
            <>
              <Plus className="h-4 w-4" />
              Add Test
            </>
          )}
        </button>
      </header>

      {/* Countdown Unit Switcher */}
      <section className="rounded-2xl border border-white/10 bg-zinc-900/80 p-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            <Timer className="h-3.5 w-3.5 text-indigo-400" />
            Countdown Format
          </span>
          <span className="text-[11px] text-zinc-500">
            {activeAssessments.length} active
            {notifyingNowCount > 0 ? ` · ${notifyingNowCount} notifying` : ""}
          </span>
        </div>
        <div className="grid grid-cols-4 gap-1 rounded-xl bg-zinc-950/80 p-1">
          {COUNTDOWN_UNITS.map((unit) => {
            const selected = countdownUnit === unit.key;
            return (
              <button
                key={unit.key}
                type="button"
                onClick={() => onChangeCountdownUnit(unit.key)}
                className={`rounded-lg px-2 py-2 text-[11px] font-semibold transition active:scale-95 ${
                  selected
                    ? "bg-indigo-500 text-white shadow-sm shadow-indigo-500/30"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {unit.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Push Notification Prompt if reminders are configured but push isn't enabled */}
      {anyNotificationsConfigured && !pwa.morningEnabled && (
        <section className="flex items-center justify-between gap-3 rounded-2xl border border-amber-400/25 bg-amber-500/10 p-3.5">
          <div className="flex min-w-0 items-start gap-2.5">
            <BellRing className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-amber-100">
                Enable daily reminder alerts
              </p>
              <p className="mt-0.5 text-[11px] leading-snug text-amber-200/80">
                Turn on push notifications to receive daily reminders until your
                assessments are marked done.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => pwa.enableMorningNotifications()}
            className="shrink-0 rounded-xl bg-amber-400 px-3 py-1.5 text-[11px] font-semibold text-zinc-950 transition active:scale-95 hover:bg-amber-300"
          >
            Enable
          </button>
        </section>
      )}

      {/* Add / Edit Form */}
      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-2xl border border-indigo-400/30 bg-zinc-900/95 p-4 shadow-xl shadow-black/30"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-100">
              {draft.id ? "Edit Assessment" : "New Assessment"}
            </h2>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              aria-label="Close form"
              className="rounded-lg p-1 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {formError && (
            <p className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {formError}
            </p>
          )}

          {/* Title & Module */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="col-span-2">
              <label className="mb-1 block text-[11px] font-medium text-zinc-400">
                Assessment / Test Name
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Midterm Exam, Weekly Quiz"
                value={draft.title}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, title: e.target.value }))
                }
                className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-indigo-400 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-zinc-400">
                Module
              </label>
              <input
                type="text"
                placeholder="COMP301"
                value={draft.moduleCode}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, moduleCode: e.target.value }))
                }
                className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2.5 text-sm uppercase text-zinc-100 placeholder:normal-case placeholder:text-zinc-600 focus:border-indigo-400 focus:outline-none"
              />
            </div>
          </div>

          {/* Due Date & Time */}
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-zinc-400">
                Due Date
              </label>
              <input
                type="date"
                required
                value={draft.dueDate}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, dueDate: e.target.value }))
                }
                className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2.5 text-sm text-zinc-100 [color-scheme:dark] focus:border-indigo-400 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-zinc-400">
                Due Time
              </label>
              <input
                type="time"
                value={draft.dueTime}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, dueTime: e.target.value }))
                }
                className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2.5 text-sm text-zinc-100 [color-scheme:dark] focus:border-indigo-400 focus:outline-none"
              />
            </div>
          </div>

          {/* Recurring Settings */}
          <div className="space-y-2.5 rounded-xl border border-white/10 bg-zinc-950/70 p-3">
            <label className="flex cursor-pointer items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-200">
                <Repeat className="h-4 w-4 text-indigo-400" />
                Recurring assessment
              </span>
              <input
                type="checkbox"
                checked={draft.isRecurring}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    isRecurring: e.target.checked,
                  }))
                }
                className="h-4 w-4 rounded border-white/20 bg-zinc-900 accent-indigo-500"
              />
            </label>

            {draft.isRecurring && (
              <div className="space-y-2 border-t border-white/10 pt-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-medium text-zinc-400">
                    Repeat every (days)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={365}
                    value={draft.recurrenceIntervalDays}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        recurrenceIntervalDays: Math.max(
                          1,
                          Number(e.target.value) || 1
                        ),
                      }))
                    }
                    className="w-20 rounded-lg border border-white/10 bg-zinc-900 px-2.5 py-1.5 text-right text-xs font-semibold text-zinc-100 focus:border-indigo-400 focus:outline-none"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {RECURRENCE_PRESETS.map((days) => (
                    <button
                      key={days}
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          recurrenceIntervalDays: days,
                        }))
                      }
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                        draft.recurrenceIntervalDays === days
                          ? "border-indigo-400/50 bg-indigo-500/20 text-indigo-200"
                          : "border-white/10 bg-zinc-900 text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      Every {days}d
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-zinc-500">
                  When marked done, the next due date shifts forward by{" "}
                  {draft.recurrenceIntervalDays} day
                  {draft.recurrenceIntervalDays === 1 ? "" : "s"} (to{" "}
                  {formatShortDate(
                    addDaysToIsoDate(
                      draft.dueDate || todayIso,
                      draft.recurrenceIntervalDays
                    )
                  )}
                  ).
                </p>
              </div>
            )}
          </div>

          {/* Daily Notification Settings */}
          <div className="space-y-2.5 rounded-xl border border-white/10 bg-zinc-950/70 p-3">
            <label className="flex cursor-pointer items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-200">
                <Bell className="h-4 w-4 text-amber-400" />
                Daily reminder until done
              </span>
              <input
                type="checkbox"
                checked={draft.notificationsEnabled}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    notificationsEnabled: e.target.checked,
                  }))
                }
                className="h-4 w-4 rounded border-white/20 bg-zinc-900 accent-indigo-500"
              />
            </label>

            {draft.notificationsEnabled && (
              <div className="space-y-2 border-t border-white/10 pt-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-medium text-zinc-400">
                    Start notifying (days before due)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={90}
                    value={draft.notifyDaysBefore}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        notifyDaysBefore: Math.max(
                          0,
                          Number(e.target.value) || 0
                        ),
                      }))
                    }
                    className="w-20 rounded-lg border border-white/10 bg-zinc-900 px-2.5 py-1.5 text-right text-xs font-semibold text-zinc-100 focus:border-indigo-400 focus:outline-none"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {NOTIFY_PRESETS.map((days) => (
                    <button
                      key={days}
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          notifyDaysBefore: days,
                        }))
                      }
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                        draft.notifyDaysBefore === days
                          ? "border-amber-400/50 bg-amber-500/20 text-amber-200"
                          : "border-white/10 bg-zinc-900 text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {days}d before
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-zinc-500">
                  {draft.notifyDaysBefore === 0
                    ? "Notifies on the due date and every day after until marked done."
                    : `Sends a daily notification starting ${draft.notifyDaysBefore} day${
                        draft.notifyDaysBefore === 1 ? "" : "s"
                      } before the due date until marked done.`}
                </p>
              </div>
            )}
          </div>

          {/* Optional Notes */}
          <div>
            <label className="mb-1 block text-[11px] font-medium text-zinc-400">
              Notes (optional)
            </label>
            <input
              type="text"
              placeholder="Chapters 1-4, open book, room B12..."
              value={draft.notes}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, notes: e.target.value }))
              }
              className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-indigo-400 focus:outline-none"
            />
          </div>

          {/* Submit */}
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-xl border border-white/10 bg-zinc-800 px-3.5 py-2 text-xs font-semibold text-zinc-300 transition active:scale-95 hover:bg-zinc-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-indigo-500 px-4 py-2 text-xs font-semibold text-white shadow-sm shadow-indigo-500/25 transition active:scale-95 hover:bg-indigo-400"
            >
              {draft.id ? "Save Changes" : "Add Assessment"}
            </button>
          </div>
        </form>
      )}

      {/* Active Assessments List */}
      {activeAssessments.length === 0 ? (
        <section className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-zinc-900/40 px-6 py-12 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-indigo-400/25 bg-indigo-500/10 text-indigo-300">
            <CalendarClock className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-sm font-semibold text-zinc-100">
            No upcoming assessments
          </h2>
          <p className="mt-1 max-w-[260px] text-xs leading-relaxed text-zinc-400">
            Add test dates or recurring weekly quizzes to track live countdowns
            and get daily reminders until they&apos;re done.
          </p>
          <button
            type="button"
            onClick={openCreateForm}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 px-4 py-2 text-xs font-semibold text-white shadow-sm shadow-indigo-500/25 transition active:scale-95 hover:bg-indigo-400"
          >
            <Plus className="h-4 w-4" />
            Add First Assessment
          </button>
        </section>
      ) : (
        <section className="space-y-3">
          {activeAssessments.map((assessment) => {
            const dueTs = getAssessmentDueTimestamp(
              assessment.dueDate,
              assessment.dueTime
            );
            const diffMs = dueTs - nowMs;
            const countdown = formatCountdown(diffMs, countdownUnit);
            const inNotifyWindow = isAssessmentInNotifyWindow(
              assessment,
              todayIso
            );
            const daysUntil = getDaysUntilIsoDate(assessment.dueDate, todayIso);

            const countdownTone = countdown.isOverdue
              ? "border-rose-500/35 bg-rose-500/10 text-rose-300"
              : inNotifyWindow
                ? "border-amber-400/30 bg-amber-500/10 text-amber-200"
                : "border-indigo-400/25 bg-indigo-500/10 text-indigo-200";

            return (
              <article
                key={assessment.id}
                className="rounded-2xl border border-white/10 bg-zinc-900/90 p-4 shadow-lg shadow-black/20"
              >
                {/* Top row: badges & actions */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {assessment.moduleCode && (
                        <span className="rounded-md border border-indigo-400/30 bg-indigo-500/15 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-indigo-200">
                          {assessment.moduleCode}
                        </span>
                      )}
                      {assessment.isRecurring && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                          <Repeat className="h-3 w-3" />
                          Every {assessment.recurrenceIntervalDays}d
                          {(assessment.completedCount ?? 0) > 0 && (
                            <span className="text-emerald-200/80">
                              · {assessment.completedCount}× done
                            </span>
                          )}
                        </span>
                      )}
                    </div>
                    <h3 className="mt-1.5 text-base font-semibold leading-snug text-zinc-50">
                      {assessment.title}
                    </h3>
                    <p className="mt-0.5 text-xs text-zinc-400">
                      Due {formatShortDate(assessment.dueDate)} at{" "}
                      {assessment.dueTime}
                      {daysUntil === 0 && !countdown.isOverdue
                        ? " · Today"
                        : daysUntil === 1
                          ? " · Tomorrow"
                          : ""}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditForm(assessment)}
                      aria-label={`Edit ${assessment.title}`}
                      className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-200"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteAssessment(assessment.id)}
                      aria-label={`Delete ${assessment.title}`}
                      className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-rose-500/15 hover:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Live Countdown Display */}
                <div
                  className={`mt-3 flex items-baseline justify-between gap-2 rounded-xl border px-3.5 py-2.5 ${countdownTone}`}
                >
                  <span className="font-mono text-xl font-bold tracking-tight tabular-nums">
                    {countdown.primary}
                  </span>
                  <span className="font-mono text-xs font-medium opacity-80 tabular-nums">
                    {countdown.secondary}
                  </span>
                </div>

                {assessment.notes && (
                  <p className="mt-2.5 text-xs leading-relaxed text-zinc-400">
                    {assessment.notes}
                  </p>
                )}

                {/* Footer: Notification indicator + Mark Done button */}
                <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/[0.06] pt-3">
                  {assessment.notificationsEnabled ? (
                    inNotifyWindow ? (
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-amber-300">
                        <BellRing className="h-3.5 w-3.5 shrink-0" />
                        Notifying daily until done
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-[11px] text-zinc-400">
                        <Bell className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                        Daily alerts {assessment.notifyDaysBefore}d before
                      </span>
                    )
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-[11px] text-zinc-500">
                      <BellOff className="h-3.5 w-3.5 shrink-0" />
                      Alerts off
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => onCompleteAssessment(assessment.id)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/30 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-200 transition active:scale-95 hover:bg-emerald-500/25"
                  >
                    <Check className="h-3.5 w-3.5" />
                    {assessment.isRecurring
                      ? `Done (+${assessment.recurrenceIntervalDays}d)`
                      : "Mark Done"}
                  </button>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Completed Assessments */}
      {completedAssessments.length > 0 && (
        <section className="space-y-2.5 pt-1">
          <button
            type="button"
            onClick={() => setShowCompleted((prev) => !prev)}
            className="flex w-full items-center justify-between rounded-xl border border-white/10 bg-zinc-900/60 px-3.5 py-2.5 text-xs font-semibold text-zinc-300 transition hover:bg-zinc-900"
          >
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              Completed ({completedAssessments.length})
            </span>
            <span className="text-[11px] font-normal text-zinc-500">
              {showCompleted ? "Hide" : "Show"}
            </span>
          </button>

          {showCompleted && (
            <div className="space-y-2">
              {completedAssessments.map((assessment) => (
                <div
                  key={assessment.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.07] bg-zinc-900/50 px-3.5 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-zinc-300 line-through decoration-zinc-600">
                      {assessment.moduleCode
                        ? `${assessment.moduleCode} · ${assessment.title}`
                        : assessment.title}
                    </p>
                    <p className="mt-0.5 text-[11px] text-zinc-500">
                      Was due {formatShortDate(assessment.dueDate)} at{" "}
                      {assessment.dueTime}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onReopenAssessment(assessment.id)}
                      aria-label={`Reopen ${assessment.title}`}
                      title="Reopen"
                      className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-200"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteAssessment(assessment.id)}
                      aria-label={`Delete ${assessment.title}`}
                      title="Delete"
                      className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-rose-500/15 hover:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
