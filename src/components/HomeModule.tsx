"use client";

import { useMemo, useState } from "react";
import {
  Activity,
  Bell,
  BellOff,
  BellRing,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Flag,
  Pencil,
  Plus,
  Repeat,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import type { HomeReminder, ReminderPriority } from "@/types/timetable";
import type { PWAState } from "@/hooks/usePWA";
import { formatShortDate, getRelativeDateISO } from "@/lib/dateUtils";
import { addDaysToIsoDate, getDaysUntilIsoDate } from "@/lib/assessmentUtils";
import {
  getReminderBucket,
  sortActiveReminders,
} from "@/lib/homeReminderUtils";

export interface HomeReminderDraft {
  id?: string;
  title: string;
  notes: string;
  dueDate: string;
  dueTime: string;
  category: string;
  priority: ReminderPriority;
  repeatIntervalDays: number;
  notificationsEnabled: boolean;
  autoCompleteOnWorkout: boolean;
}

interface HomeModuleProps {
  reminders: HomeReminder[];
  onSaveReminder: (draft: HomeReminderDraft) => void;
  onCompleteReminder: (id: string) => void;
  onReopenReminder: (id: string) => void;
  onDeleteReminder: (id: string) => void;
  onClearCompleted: () => void;
  pwa: PWAState;
}

type FilterTab = "all" | "due" | "upcoming" | "done";

const CATEGORIES = ["Personal", "Chores", "Bills", "Errands", "Health"];
const REPEAT_PRESETS: { label: string; days: number }[] = [
  { label: "Once", days: 0 },
  { label: "Daily", days: 1 },
  { label: "Weekly", days: 7 },
  { label: "Every 14d", days: 14 },
  { label: "Monthly", days: 30 },
];

function createEmptyDraft(): HomeReminderDraft {
  return {
    title: "",
    notes: "",
    dueDate: getRelativeDateISO(0),
    dueTime: "",
    category: "",
    priority: "normal",
    repeatIntervalDays: 0,
    notificationsEnabled: true,
    autoCompleteOnWorkout: false,
  };
}

export function HomeModule({
  reminders,
  onSaveReminder,
  onCompleteReminder,
  onReopenReminder,
  onDeleteReminder,
  onClearCompleted,
  pwa,
}: HomeModuleProps) {
  const [quickTitle, setQuickTitle] = useState("");
  const [filter, setFilter] = useState<FilterTab>("all");
  const [formOpen, setFormOpen] = useState(false);
  const [draft, setDraft] = useState<HomeReminderDraft>(createEmptyDraft);
  const [formError, setFormError] = useState<string | null>(null);

  const todayIso = getRelativeDateISO(0);

  const activeReminders = useMemo(
    () => sortActiveReminders(reminders.filter((r) => !r.completed)),
    [reminders]
  );

  const completedReminders = useMemo(
    () =>
      reminders
        .filter((r) => r.completed)
        .sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? "")),
    [reminders]
  );

  const dueCount = useMemo(
    () =>
      activeReminders.filter((r) => {
        const b = getReminderBucket(r, todayIso);
        return b === "overdue" || b === "today";
      }).length,
    [activeReminders, todayIso]
  );

  const upcomingCount = useMemo(
    () =>
      activeReminders.filter(
        (r) => getReminderBucket(r, todayIso) === "upcoming"
      ).length,
    [activeReminders, todayIso]
  );

  const visibleReminders = useMemo(() => {
    if (filter === "done") return completedReminders;
    if (filter === "due") {
      return activeReminders.filter((r) => {
        const b = getReminderBucket(r, todayIso);
        return b === "overdue" || b === "today";
      });
    }
    if (filter === "upcoming") {
      return activeReminders.filter(
        (r) => getReminderBucket(r, todayIso) === "upcoming"
      );
    }
    return activeReminders;
  }, [filter, activeReminders, completedReminders, todayIso]);

  const anyDatedNotificationsEnabled = activeReminders.some(
    (r) => r.dueDate && r.notificationsEnabled
  );

  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickTitle.trim();
    if (!trimmed) return;
    onSaveReminder({
      title: trimmed,
      notes: "",
      dueDate: todayIso,
      dueTime: "",
      category: "",
      priority: "normal",
      repeatIntervalDays: 0,
      notificationsEnabled: true,
      autoCompleteOnWorkout: false,
    });
    setQuickTitle("");
    if (filter === "done" || filter === "upcoming") {
      setFilter("all");
    }
  };

  const openCreateForm = () => {
    setDraft({
      ...createEmptyDraft(),
      title: quickTitle.trim(),
    });
    setFormError(null);
    setFormOpen(true);
  };

  const openEditForm = (reminder: HomeReminder) => {
    setDraft({
      id: reminder.id,
      title: reminder.title,
      notes: reminder.notes ?? "",
      dueDate: reminder.dueDate ?? "",
      dueTime: reminder.dueTime ?? "",
      category: reminder.category ?? "",
      priority: reminder.priority,
      repeatIntervalDays: reminder.repeatIntervalDays ?? 0,
      notificationsEnabled: reminder.notificationsEnabled ?? true,
      autoCompleteOnWorkout: Boolean(reminder.autoCompleteOnWorkout),
    });
    setFormError(null);
    setFormOpen(true);
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = draft.title.trim();
    if (!trimmedTitle) {
      setFormError("Please enter a reminder title.");
      return;
    }

    const repeatDays = Math.max(0, Math.round(Number(draft.repeatIntervalDays) || 0));
    const effectiveDueDate =
      repeatDays > 0 && !draft.dueDate ? todayIso : draft.dueDate;

    onSaveReminder({
      ...draft,
      title: trimmedTitle,
      notes: draft.notes.trim(),
      dueDate: effectiveDueDate,
      category: draft.category.trim(),
      repeatIntervalDays: repeatDays,
    });

    setQuickTitle("");
    setFormOpen(false);
    setFormError(null);
  };

  const formatDueLabel = (reminder: HomeReminder): { text: string; tone: string } | null => {
    if (!reminder.dueDate) return null;
    const days = getDaysUntilIsoDate(reminder.dueDate, todayIso);
    const timeSuffix = reminder.dueTime ? ` · ${reminder.dueTime}` : "";

    if (days < 0) {
      const overdue = Math.abs(days);
      return {
        text: `Overdue ${overdue}d${timeSuffix}`,
        tone: "border-rose-400/35 bg-rose-500/15 text-rose-200",
      };
    }
    if (days === 0) {
      return {
        text: `Today${timeSuffix}`,
        tone: "border-emerald-400/35 bg-emerald-500/15 text-emerald-200",
      };
    }
    if (days === 1) {
      return {
        text: `Tomorrow${timeSuffix}`,
        tone: "border-amber-400/30 bg-amber-500/10 text-amber-200",
      };
    }
    return {
      text: `${formatShortDate(reminder.dueDate)}${timeSuffix}`,
      tone: "border-white/10 bg-zinc-950/70 text-zinc-300",
    };
  };

  return (
    <div className="space-y-5 pb-8">
      {/* Header */}
      <header className="flex items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-emerald-400/90">
            Home
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-zinc-50">
            Reminders
          </h1>
        </div>
        <button
          type="button"
          onClick={() => (formOpen ? setFormOpen(false) : openCreateForm())}
          className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 text-xs font-semibold text-zinc-950 shadow-sm shadow-emerald-500/25 transition active:scale-95 hover:bg-emerald-400"
        >
          {formOpen ? (
            <>
              <X className="h-4 w-4" />
              Close
            </>
          ) : (
            <>
              <SlidersHorizontal className="h-3.5 w-3.5" />
              New Detailed
            </>
          )}
        </button>
      </header>

      {/* Instant Quick-Add Bar */}
      {!formOpen && (
        <form
          onSubmit={handleQuickAdd}
          className="flex items-center gap-2 rounded-2xl border border-white/10 bg-zinc-900/90 p-2 shadow-lg shadow-black/20 focus-within:border-emerald-400/40"
        >
          <input
            type="text"
            placeholder="Quick reminder for today (e.g. Take bins out)..."
            value={quickTitle}
            onChange={(e) => setQuickTitle(e.target.value)}
            className="min-w-0 flex-1 bg-transparent px-2.5 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!quickTitle.trim()}
            aria-label="Add quick reminder"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-zinc-950 transition active:scale-95 hover:bg-emerald-400 disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-600"
          >
            <Plus className="h-4 w-4" />
          </button>
        </form>
      )}

      {/* Push Notification Prompt */}
      {anyDatedNotificationsEnabled && !pwa.morningEnabled && (
        <section className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-400/25 bg-emerald-500/10 p-3.5">
          <div className="flex min-w-0 items-start gap-2.5">
            <BellRing className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-emerald-100">
                Enable daily reminder alerts
              </p>
              <p className="mt-0.5 text-[11px] leading-snug text-emerald-200/80">
                Get notified when your Home reminders are due today or overdue.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => pwa.enableMorningNotifications()}
            className="shrink-0 rounded-xl bg-emerald-400 px-3 py-1.5 text-[11px] font-semibold text-zinc-950 transition active:scale-95 hover:bg-emerald-300"
          >
            Enable
          </button>
        </section>
      )}

      {/* Detailed Add / Edit Form */}
      {formOpen && (
        <form
          onSubmit={handleFormSubmit}
          className="space-y-4 rounded-2xl border border-emerald-400/30 bg-zinc-900/95 p-4 shadow-xl shadow-black/30"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-100">
              {draft.id ? "Edit Reminder" : "New Reminder"}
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

          {/* Title */}
          <div>
            <label className="mb-1 block text-[11px] font-medium text-zinc-400">
              Reminder
            </label>
            <input
              type="text"
              required
              placeholder="e.g. Pay rent, Buy groceries, Call dentist"
              value={draft.title}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, title: e.target.value }))
              }
              className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-emerald-400 focus:outline-none"
            />
          </div>

          {/* Due Date & Time */}
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-zinc-400">
                  Due Date (optional)
                </label>
                <input
                  type="date"
                  value={draft.dueDate}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, dueDate: e.target.value }))
                  }
                  className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 [color-scheme:dark] focus:border-emerald-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-zinc-400">
                  Time (optional)
                </label>
                <input
                  type="time"
                  value={draft.dueTime}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, dueTime: e.target.value }))
                  }
                  className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 [color-scheme:dark] focus:border-emerald-400 focus:outline-none"
                />
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[
                { label: "Today", value: todayIso },
                { label: "Tomorrow", value: getRelativeDateISO(1) },
                { label: "+7 days", value: getRelativeDateISO(7) },
                { label: "No date", value: "" },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() =>
                    setDraft((prev) => ({ ...prev, dueDate: preset.value }))
                  }
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                    draft.dueDate === preset.value
                      ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-200"
                      : "border-white/10 bg-zinc-950 text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Category & Priority */}
          <div className="space-y-2.5">
            <div>
              <label className="mb-1.5 block text-[11px] font-medium text-zinc-400">
                Category (optional)
              </label>
              <div className="flex flex-wrap gap-1.5">
                {CATEGORIES.map((cat) => {
                  const selected = draft.category === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          category: selected ? "" : cat,
                        }))
                      }
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                        selected
                          ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-200"
                          : "border-white/10 bg-zinc-950 text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-[11px] font-medium text-zinc-400">
                Priority
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {(["low", "normal", "high"] as ReminderPriority[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({ ...prev, priority: p }))
                    }
                    className={`rounded-xl border px-3 py-1.5 text-xs font-semibold capitalize transition ${
                      draft.priority === p
                        ? p === "high"
                          ? "border-rose-400/50 bg-rose-500/20 text-rose-200"
                          : p === "normal"
                            ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-200"
                            : "border-zinc-500/50 bg-zinc-800 text-zinc-100"
                        : "border-white/10 bg-zinc-950 text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Repeat Schedule */}
          <div className="space-y-2 rounded-xl border border-white/10 bg-zinc-950/70 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
                <Repeat className="h-3.5 w-3.5 text-emerald-400" />
                Repeat interval
              </span>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={0}
                  max={365}
                  value={draft.repeatIntervalDays}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      repeatIntervalDays: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  className="w-16 rounded-lg border border-white/10 bg-zinc-900 px-2 py-1 text-right text-xs font-semibold text-zinc-100 focus:border-emerald-400 focus:outline-none"
                />
                <span className="text-[11px] text-zinc-500">days</span>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {REPEAT_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() =>
                    setDraft((prev) => ({
                      ...prev,
                      repeatIntervalDays: preset.days,
                    }))
                  }
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                    draft.repeatIntervalDays === preset.days
                      ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-200"
                      : "border-white/10 bg-zinc-900 text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
            {draft.repeatIntervalDays > 0 && (
              <p className="text-[11px] text-zinc-500">
                When completed, next reminder moves to{" "}
                {formatShortDate(
                  addDaysToIsoDate(
                    draft.dueDate || todayIso,
                    draft.repeatIntervalDays
                  )
                )}
                .
              </p>
            )}
          </div>

          {/* Daily Push Notification Toggle */}
          <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-white/10 bg-zinc-950/70 p-3">
            <span className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-200">
              <Bell className="h-4 w-4 text-emerald-400" />
              Daily alert when due or overdue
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
              className="h-4 w-4 rounded border-white/20 bg-zinc-900 accent-emerald-500"
            />
          </label>

          {/* Auto-complete on Strava workout toggle */}
          <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-white/10 bg-zinc-950/70 p-3">
            <span className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-200">
              <Activity className="h-4 w-4 text-orange-400" />
              Auto-complete on Strava workout
            </span>
            <input
              type="checkbox"
              checked={draft.autoCompleteOnWorkout}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  autoCompleteOnWorkout: e.target.checked,
                }))
              }
              className="h-4 w-4 rounded border-white/20 bg-zinc-900 accent-orange-500"
            />
          </label>

          {/* Notes */}
          <div>
            <label className="mb-1 block text-[11px] font-medium text-zinc-400">
              Notes (optional)
            </label>
            <input
              type="text"
              placeholder="Extra details..."
              value={draft.notes}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, notes: e.target.value }))
              }
              className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-emerald-400 focus:outline-none"
            />
          </div>

          {/* Actions */}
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
              className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 shadow-sm shadow-emerald-500/25 transition active:scale-95 hover:bg-emerald-400"
            >
              {draft.id ? "Save Changes" : "Add Reminder"}
            </button>
          </div>
        </form>
      )}

      {/* Filter Pills */}
      <div className="grid grid-cols-4 gap-1 rounded-2xl border border-white/10 bg-zinc-900/80 p-1">
        {(
          [
            { key: "all", label: "All", count: activeReminders.length },
            { key: "due", label: "Due", count: dueCount },
            { key: "upcoming", label: "Later", count: upcomingCount },
            { key: "done", label: "Done", count: completedReminders.length },
          ] as { key: FilterTab; label: string; count: number }[]
        ).map((tab) => {
          const active = filter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilter(tab.key)}
              className={`flex items-center justify-center gap-1 rounded-xl px-2 py-2 text-[11px] font-semibold transition active:scale-95 ${
                active
                  ? "bg-emerald-500 text-zinc-950 shadow-sm shadow-emerald-500/25"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`text-[10px] tabular-nums ${
                  active ? "text-zinc-900/80" : "text-zinc-500"
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Clear Done bar when viewing completed */}
      {filter === "done" && completedReminders.length > 0 && (
        <div className="flex items-center justify-between rounded-xl border border-white/10 bg-zinc-900/60 px-3.5 py-2">
          <span className="inline-flex items-center gap-1.5 text-xs text-zinc-400">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
            {completedReminders.length} completed reminder
            {completedReminders.length === 1 ? "" : "s"}
          </span>
          <button
            type="button"
            onClick={onClearCompleted}
            className="rounded-lg border border-rose-400/25 bg-rose-500/10 px-2.5 py-1 text-[11px] font-semibold text-rose-200 transition active:scale-95 hover:bg-rose-500/20"
          >
            Clear Done
          </button>
        </div>
      )}

      {/* Reminders List */}
      {visibleReminders.length === 0 ? (
        <section className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-zinc-900/40 px-6 py-12 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-400/25 bg-emerald-500/10 text-emerald-300">
            <BellRing className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-sm font-semibold text-zinc-100">
            {filter === "done"
              ? "No completed reminders yet"
              : filter === "due"
                ? "Nothing due today"
                : filter === "upcoming"
                  ? "No upcoming reminders"
                  : "All clear at home"}
          </h2>
          <p className="mt-1 max-w-[260px] text-xs leading-relaxed text-zinc-400">
            {filter === "done"
              ? "Completed reminders will show up here so you can review or reopen them."
              : "Use the quick-add box above or tap New Detailed to set a date, repeat interval, or daily alert."}
          </p>
        </section>
      ) : (
        <section className="space-y-2.5">
          {visibleReminders.map((reminder) => {
            const dueBadge = formatDueLabel(reminder);
            const isRepeating = Boolean(
              reminder.repeatIntervalDays && reminder.repeatIntervalDays > 0
            );

            return (
              <article
                key={reminder.id}
                className={`rounded-2xl border p-3.5 transition ${
                  reminder.completed
                    ? "border-white/[0.06] bg-zinc-900/50"
                    : "border-white/10 bg-zinc-900/90 shadow-md shadow-black/20"
                }`}
              >
                <div className="flex items-start gap-3">
                  {/* Complete / Reopen circle button */}
                  <button
                    type="button"
                    onClick={() =>
                      reminder.completed
                        ? onReopenReminder(reminder.id)
                        : onCompleteReminder(reminder.id)
                    }
                    aria-label={
                      reminder.completed
                        ? `Reopen ${reminder.title}`
                        : `Complete ${reminder.title}`
                    }
                    className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition active:scale-90 ${
                      reminder.completed
                        ? "border-emerald-400 bg-emerald-500 text-zinc-950"
                        : "border-zinc-600 bg-zinc-950 text-transparent hover:border-emerald-400 hover:text-emerald-400"
                    }`}
                  >
                    <Check className="h-3.5 w-3.5" strokeWidth={2.75} />
                  </button>

                  {/* Body */}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <h3
                        className={`text-sm font-semibold leading-snug ${
                          reminder.completed
                            ? "text-zinc-400 line-through decoration-zinc-600"
                            : "text-zinc-50"
                        }`}
                      >
                        {reminder.title}
                      </h3>
                      <div className="flex shrink-0 items-center gap-0.5">
                        {reminder.completed ? (
                          <button
                            type="button"
                            onClick={() => onReopenReminder(reminder.id)}
                            aria-label={`Reopen ${reminder.title}`}
                            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-200"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openEditForm(reminder)}
                            aria-label={`Edit ${reminder.title}`}
                            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-200"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onDeleteReminder(reminder.id)}
                          aria-label={`Delete ${reminder.title}`}
                          className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-rose-500/15 hover:text-rose-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {reminder.notes && (
                      <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                        {reminder.notes}
                      </p>
                    )}

                    {/* Meta pills */}
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      {dueBadge && !reminder.completed && (
                        <span
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold ${dueBadge.tone}`}
                        >
                          {reminder.dueTime ? (
                            <Clock className="h-2.5 w-2.5" />
                          ) : (
                            <Calendar className="h-2.5 w-2.5" />
                          )}
                          {dueBadge.text}
                        </span>
                      )}

                      {reminder.priority === "high" && !reminder.completed && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-rose-400/35 bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold text-rose-200">
                          <Flag className="h-2.5 w-2.5" />
                          High
                        </span>
                      )}

                      {reminder.category && (
                        <span className="rounded-md border border-white/10 bg-zinc-950/80 px-2 py-0.5 text-[10px] font-medium text-zinc-300">
                          {reminder.category}
                        </span>
                      )}

                      {isRepeating && !reminder.completed && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                          <Repeat className="h-2.5 w-2.5" />
                          Every {reminder.repeatIntervalDays}d
                        </span>
                      )}

                      {!reminder.completed && reminder.dueDate && (
                        <span className="inline-flex items-center gap-1 text-[10px] text-zinc-500">
                          {reminder.notificationsEnabled ? (
                            <Bell className="h-2.5 w-2.5 text-emerald-400/80" />
                          ) : (
                            <BellOff className="h-2.5 w-2.5 text-zinc-600" />
                          )}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}
