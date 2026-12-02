"use client";

import { useState } from "react";
import {
  CalendarDays,
  CheckCircle2,
  Clock,
  NotebookPen,
  PlayCircle,
  RotateCcw,
  Trash2,
} from "lucide-react";
import type {
  AttendanceStatus,
  SessionType,
  TimetableSession,
} from "@/types/timetable";
import { formatShortDate } from "@/lib/dateUtils";
import { SESSION_TYPE_STYLES } from "./sessionStyles";

interface CatchUpTabProps {
  sessions: TimetableSession[];
  onSetStatus: (id: string, status: AttendanceStatus) => void;
  onUpdateNotes: (id: string, notes: string) => void;
  onClearSection: (section: "caught_up" | "binned") => void;
}

type FilterOption = "All" | SessionType;

const RETENTION_DAYS = 3;
const DAY_MS = 24 * 60 * 60 * 1000;
const RETENTION_MS = RETENTION_DAYS * DAY_MS;

function getDaysUntilDeletion(statusUpdatedAt?: string): number {
  if (!statusUpdatedAt) return RETENTION_DAYS;
  const ts = Date.parse(statusUpdatedAt);
  if (Number.isNaN(ts)) return RETENTION_DAYS;
  const remaining = RETENTION_MS - (Date.now() - ts);
  return Math.max(1, Math.ceil(remaining / DAY_MS));
}

function isExpiredFromCatchUp(statusUpdatedAt?: string): boolean {
  if (!statusUpdatedAt) return false;
  const ts = Date.parse(statusUpdatedAt);
  if (Number.isNaN(ts)) return false;
  return Date.now() - ts >= RETENTION_MS;
}

export function CatchUpTab({
  sessions,
  onSetStatus,
  onUpdateNotes,
  onClearSection,
}: CatchUpTabProps) {
  const [filter, setFilter] = useState<FilterOption>("All");
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState<string>("");

  const allMissed = sessions
    .filter((s) => s.status === "missed")
    .sort((a, b) =>
      `${b.date}T${b.startTime}`.localeCompare(`${a.date}T${a.startTime}`)
    );

  const filteredMissed =
    filter === "All"
      ? allMissed
      : allMissed.filter((s) => s.type === filter);

  const recentlyCaughtUp = sessions
    .filter(
      (s) =>
        s.status === "caught_up" &&
        !s.archivedFromCatchUp &&
        !isExpiredFromCatchUp(s.statusUpdatedAt)
    )
    .sort((a, b) =>
      `${b.date}T${b.startTime}`.localeCompare(`${a.date}T${a.startTime}`)
    );

  const binnedSessions = sessions
    .filter(
      (s) =>
        s.status === "binned" &&
        !s.archivedFromCatchUp &&
        !isExpiredFromCatchUp(s.statusUpdatedAt)
    )
    .sort((a, b) =>
      `${b.date}T${b.startTime}`.localeCompare(`${a.date}T${a.startTime}`)
    );

  const filters: FilterOption[] = [
    "All",
    "Lecture",
    "Tutorial",
    "Workshop",
    "Lab",
    "Other",
  ];

  return (
    <div className="space-y-5">
      {/* Header */}
      <header className="flex items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
            Revision Queue
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-zinc-50">
            Catch-Up
          </h1>
        </div>
        <div className="rounded-full border border-rose-500/25 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-300">
          {allMissed.length} pending
        </div>
      </header>

      {/* Filter pills */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {filters.map((option) => {
          const count =
            option === "All"
              ? allMissed.length
              : allMissed.filter((s) => s.type === option).length;
          const active = filter === option;

          return (
            <button
              key={option}
              type="button"
              onClick={() => setFilter(option)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                active
                  ? "border-indigo-400/50 bg-indigo-500/20 text-indigo-200"
                  : "border-white/10 bg-zinc-900/70 text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <span>{option}</span>
              <span
                className={`rounded-full px-1.5 py-0.2 text-[10px] ${
                  active
                    ? "bg-indigo-400/25 text-indigo-100"
                    : "bg-zinc-800 text-zinc-400"
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Missed Queue */}
      <section className="space-y-3" aria-label="Missed sessions queue">
        {filteredMissed.length === 0 ? (
          <div className="rounded-2xl border border-emerald-500/20 bg-emerald-950/15 p-8 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-300">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <h2 className="mt-3 text-base font-semibold text-zinc-100">
              {filter === "All"
                ? "All caught up!"
                : `No missed ${filter.toLowerCase()}s`}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-zinc-400">
              {filter === "All"
                ? "You have zero missed lectures or tutorials in your queue."
                : "Switch back to All to view other missed session types."}
            </p>
          </div>
        ) : (
          filteredMissed.map((session) => {
            const typeStyle = SESSION_TYPE_STYLES[session.type];

            return (
              <article
                key={session.id}
                className="rounded-2xl border border-white/[0.08] bg-zinc-900/80 p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="rounded-md bg-zinc-800 px-2 py-0.5 text-[11px] font-semibold tracking-wide text-zinc-200">
                      {session.moduleCode}
                    </span>
                    <span
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${typeStyle.badge}`}
                    >
                      {session.type}
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-400">
                    <CalendarDays className="h-3 w-3 text-zinc-500" />
                    {formatShortDate(session.date)}
                  </span>
                </div>

                <h3 className="mt-2.5 text-[15px] font-semibold leading-snug text-zinc-50">
                  {session.title}
                </h3>
                <p className="mt-0.5 text-xs text-zinc-400">
                  {session.moduleName}
                  {session.lecturer ? ` · ${session.lecturer}` : ""}
                </p>

                <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400">
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Clock className="h-3.5 w-3.5 text-zinc-500" />
                    {session.startTime} – {session.endTime}
                  </span>
                  {session.resourceHint && (
                    <span className="inline-flex items-center gap-1 text-indigo-300/90">
                      <PlayCircle className="h-3.5 w-3.5" />
                      {session.resourceHint}
                    </span>
                  )}
                </div>

                {/* Notes editor / preview */}
                {editingNoteId === session.id ? (
                  <div className="mt-3 space-y-2">
                    <textarea
                      rows={2}
                      value={noteDraft}
                      onChange={(e) => setNoteDraft(e.target.value)}
                      placeholder="Add catch-up notes (e.g., watched to 35:00, review slide 14)..."
                      className="w-full rounded-xl border border-white/10 bg-zinc-950/90 px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-indigo-400/60 focus:outline-none"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingNoteId(null)}
                        className="rounded-lg border border-white/10 px-2.5 py-1 text-[11px] font-medium text-zinc-400 hover:text-zinc-200"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateNotes(session.id, noteDraft.trim());
                          setEditingNoteId(null);
                        }}
                        className="rounded-lg bg-indigo-500 px-3 py-1 text-[11px] font-semibold text-white hover:bg-indigo-400"
                      >
                        Save Note
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-3 flex items-center justify-between gap-2">
                    {session.notes ? (
                      <p className="min-w-0 flex-1 truncate rounded-lg border border-white/[0.06] bg-zinc-950/60 px-2.5 py-1.5 text-[11px] text-zinc-300">
                        {session.notes}
                      </p>
                    ) : (
                      <span className="text-[11px] text-zinc-500">
                        No notes yet
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setEditingNoteId(session.id);
                        setNoteDraft(session.notes ?? "");
                      }}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-white/10 bg-zinc-950/70 px-2.5 py-1.5 text-[11px] font-medium text-zinc-300 hover:text-zinc-100"
                    >
                      <NotebookPen className="h-3 w-3" />
                      {session.notes ? "Edit note" : "Add note"}
                    </button>
                  </div>
                )}

                <div className="mt-3.5 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onSetStatus(session.id, "caught_up")}
                    className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-4 py-2.5 text-xs font-semibold text-emerald-200 transition active:scale-[0.98] hover:bg-emerald-500/25"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Mark Caught Up
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetStatus(session.id, "binned")}
                    aria-label={`Bin ${session.title}`}
                    title="Bin non-mandatory session"
                    className="flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-zinc-950/70 px-3.5 py-2.5 text-xs font-semibold text-zinc-400 transition active:scale-[0.98] hover:border-rose-500/35 hover:bg-rose-500/10 hover:text-rose-200"
                  >
                    <Trash2 className="h-4 w-4" />
                    Bin
                  </button>
                </div>
              </article>
            );
          })
        )}
      </section>

      {/* Recently Caught Up */}
      {recentlyCaughtUp.length > 0 && (
        <section className="space-y-2.5 pt-2">
          <div className="flex items-center justify-between px-0.5">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Caught Up ({recentlyCaughtUp.length})
            </h2>
            <button
              type="button"
              onClick={() => onClearSection("caught_up")}
              className="rounded-lg border border-white/10 bg-zinc-900/80 px-2.5 py-1 text-[11px] font-medium text-zinc-400 transition active:scale-95 hover:border-rose-500/30 hover:text-rose-200"
            >
              Clear
            </button>
          </div>

          <div className="space-y-2">
            {recentlyCaughtUp.map((session) => {
              const daysLeft = getDaysUntilDeletion(session.statusUpdatedAt);

              return (
                <div
                  key={session.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-zinc-900/45 px-3.5 py-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                      <span className="font-semibold text-zinc-300">
                        {session.moduleCode}
                      </span>
                      <span>·</span>
                      <span>{session.type}</span>
                      <span>·</span>
                      <span>{formatShortDate(session.date)}</span>
                    </div>
                    <p className="mt-0.5 truncate text-xs font-medium text-zinc-300 line-through decoration-zinc-600">
                      {session.title}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <span
                      title={`Auto-deletes in ${daysLeft} day${daysLeft === 1 ? "" : "s"}`}
                      className="text-[10px] font-medium tabular-nums text-zinc-500"
                    >
                      {daysLeft}d left
                    </span>
                    <button
                      type="button"
                      onClick={() => onSetStatus(session.id, "missed")}
                      aria-label={`Return ${session.title} to Catch-Up queue`}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-white/10 bg-zinc-950/70 px-2.5 py-1.5 text-[11px] font-medium text-zinc-400 transition hover:text-zinc-200"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Undo
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Binned (Non-mandatory) */}
      {binnedSessions.length > 0 && (
        <section className="space-y-2.5 pt-2">
          <div className="flex items-center justify-between px-0.5">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Binned ({binnedSessions.length})
            </h2>
            <button
              type="button"
              onClick={() => onClearSection("binned")}
              className="rounded-lg border border-white/10 bg-zinc-900/80 px-2.5 py-1 text-[11px] font-medium text-zinc-400 transition active:scale-95 hover:border-rose-500/30 hover:text-rose-200"
            >
              Clear
            </button>
          </div>

          <div className="space-y-2">
            {binnedSessions.map((session) => {
              const daysLeft = getDaysUntilDeletion(session.statusUpdatedAt);

              return (
                <div
                  key={session.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.05] bg-zinc-900/35 px-3.5 py-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-[11px] text-zinc-500">
                      <span className="font-semibold text-zinc-400">
                        {session.moduleCode}
                      </span>
                      <span>·</span>
                      <span>{session.type}</span>
                      <span>·</span>
                      <span>{formatShortDate(session.date)}</span>
                    </div>
                    <p className="mt-0.5 truncate text-xs font-medium text-zinc-400 line-through decoration-zinc-600">
                      {session.title}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <span
                      title={`Auto-deletes in ${daysLeft} day${daysLeft === 1 ? "" : "s"}`}
                      className="text-[10px] font-medium tabular-nums text-zinc-500"
                    >
                      {daysLeft}d left
                    </span>
                    <button
                      type="button"
                      onClick={() => onSetStatus(session.id, "missed")}
                      aria-label={`Restore ${session.title} to Catch-Up queue`}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-white/10 bg-zinc-950/70 px-2.5 py-1.5 text-[11px] font-medium text-zinc-400 transition hover:text-zinc-200"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Restore
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
