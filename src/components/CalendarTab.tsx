"use client";

import { useMemo, useRef, useState } from "react";
import {
  Activity,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  User,
  X,
} from "lucide-react";
import type {
  AttendanceStatus,
  StravaActivity,
  TimetableSession,
} from "@/types/timetable";
import {
  formatDistanceKm,
  formatSportLabel,
  formatWorkoutDuration,
} from "@/lib/fitnessUtils";
import { SESSION_TYPE_STYLES } from "./sessionStyles";

type CalendarViewMode = "day" | "3day" | "week";

interface CalendarTabProps {
  sessions: TimetableSession[];
  fitnessActivities?: StravaActivity[];
  onSetStatus: (id: string, status: AttendanceStatus) => void;
}

const STATUS_BLOCK_STYLES: Record<
  AttendanceStatus,
  {
    card: string;
    accent: string;
    dot: string;
    label: string;
  }
> = {
  attended: {
    card: "border-emerald-400/50 bg-emerald-500/20 text-emerald-50 hover:bg-emerald-500/30",
    accent: "bg-emerald-400",
    dot: "bg-emerald-400",
    label: "Attended",
  },
  missed: {
    card: "border-rose-400/50 bg-rose-500/20 text-rose-50 hover:bg-rose-500/30",
    accent: "bg-rose-400",
    dot: "bg-rose-400",
    label: "Missed",
  },
  unmarked: {
    card: "border-sky-400/50 bg-sky-500/20 text-sky-50 hover:bg-sky-500/30",
    accent: "bg-sky-400",
    dot: "bg-sky-400",
    label: "Unmarked",
  },
  caught_up: {
    card: "border-purple-400/50 bg-purple-500/20 text-purple-50 hover:bg-purple-500/30",
    accent: "bg-purple-400",
    dot: "bg-purple-400",
    label: "Caught Up",
  },
  binned: {
    card: "border-zinc-500/40 bg-zinc-800/40 text-zinc-400 hover:bg-zinc-800/60",
    accent: "bg-zinc-500",
    dot: "bg-zinc-500",
    label: "Binned",
  },
};

function toLocalISO(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function startOfWeekMonday(date: Date): Date {
  const d = new Date(date);
  d.setHours(12, 0, 0, 0);
  const day = d.getDay(); // 0 = Sun, 1 = Mon ...
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d;
}

function parseMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(":");
  const h = Number(hStr) || 0;
  const m = Number(mStr) || 0;
  return h * 60 + m;
}

interface PositionedEvent {
  session: TimetableSession;
  startMin: number;
  endMin: number;
  col: number;
  totalCols: number;
}

/**
 * Computes side-by-side columns for overlapping events within a single day.
 */
function layoutDayEvents(daySessions: TimetableSession[]): PositionedEvent[] {
  const items = daySessions
    .map((session) => {
      const startMin = parseMinutes(session.startTime);
      const rawEnd = parseMinutes(session.endTime);
      const endMin = rawEnd > startMin ? rawEnd : startMin + 45;
      return { session, startMin, endMin };
    })
    .sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);

  const result: PositionedEvent[] = [];
  let cluster: Array<{
    session: TimetableSession;
    startMin: number;
    endMin: number;
    col: number;
  }> = [];
  let clusterEnd = -1;

  const flushCluster = () => {
    if (cluster.length === 0) return;
    const totalCols = Math.max(...cluster.map((c) => c.col)) + 1;
    for (const c of cluster) {
      result.push({ ...c, totalCols });
    }
    cluster = [];
    clusterEnd = -1;
  };

  for (const item of items) {
    if (cluster.length > 0 && item.startMin >= clusterEnd) {
      flushCluster();
    }

    const usedCols = new Set<number>();
    for (const existing of cluster) {
      if (existing.endMin > item.startMin) {
        usedCols.add(existing.col);
      }
    }

    let col = 0;
    while (usedCols.has(col)) col += 1;

    cluster.push({ ...item, col });
    clusterEnd = Math.max(clusterEnd, item.endMin);
  }
  flushCluster();

  return result;
}

export function CalendarTab({
  sessions,
  fitnessActivities = [],
  onSetStatus,
}: CalendarTabProps) {
  const [viewMode, setViewMode] = useState<CalendarViewMode>("3day");
  const [anchorDate, setAnchorDate] = useState<Date>(() => {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    return d;
  });
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(
    null
  );
  const [selectedWorkoutId, setSelectedWorkoutId] = useState<string | null>(
    null
  );
  const [swipeOffset, setSwipeOffset] = useState(0);
  const [isSwiping, setIsSwiping] = useState(false);

  const swipeRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    lastX: number;
    startTime: number;
    axis: "x" | "y" | null;
  }>({
    active: false,
    startX: 0,
    startY: 0,
    lastX: 0,
    startTime: 0,
    axis: null,
  });
  const suppressClickRef = useRef(false);

  const todayISO = toLocalISO(new Date());
  const nowMinutes = new Date().getHours() * 60 + new Date().getMinutes();

  const visibleDays = useMemo(() => {
    if (viewMode === "day") {
      return [anchorDate];
    }
    if (viewMode === "3day") {
      return [anchorDate, addDays(anchorDate, 1), addDays(anchorDate, 2)];
    }
    const monday = startOfWeekMonday(anchorDate);
    return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  }, [anchorDate, viewMode]);

  const visibleIsoSet = useMemo(
    () => new Set(visibleDays.map(toLocalISO)),
    [visibleDays]
  );

  const sessionsByDay = useMemo(() => {
    const map = new Map<string, TimetableSession[]>();
    for (const s of sessions) {
      if (!visibleIsoSet.has(s.date)) continue;
      const list = map.get(s.date) ?? [];
      list.push(s);
      map.set(s.date, list);
    }
    return map;
  }, [sessions, visibleIsoSet]);

  const workoutsByDay = useMemo(() => {
    const map = new Map<string, StravaActivity[]>();
    for (const act of fitnessActivities) {
      if (!visibleIsoSet.has(act.date)) continue;
      const list = map.get(act.date) ?? [];
      list.push(act);
      map.set(act.date, list);
    }
    return map;
  }, [fitnessActivities, visibleIsoSet]);

  // Dynamic time range (defaults to 08:00–20:00, expands if events occur earlier/later)
  const { startHour, endHour } = useMemo(() => {
    let minH = 8;
    let maxH = 20;
    for (const list of sessionsByDay.values()) {
      for (const s of list) {
        const sh = Math.floor(parseMinutes(s.startTime) / 60);
        const eh = Math.ceil(parseMinutes(s.endTime) / 60);
        if (sh < minH) minH = Math.max(0, sh);
        if (eh > maxH) maxH = Math.min(24, eh);
      }
    }
    for (const list of workoutsByDay.values()) {
      for (const act of list) {
        const sh = Math.floor(parseMinutes(act.startTime) / 60);
        const eh = Math.ceil(parseMinutes(act.endTime) / 60);
        if (sh < minH) minH = Math.max(0, sh);
        if (eh > maxH) maxH = Math.min(24, eh);
      }
    }
    return { startHour: minH, endHour: maxH };
  }, [sessionsByDay, workoutsByDay]);

  const hours = useMemo(
    () =>
      Array.from({ length: endHour - startHour }, (_, i) => startHour + i),
    [startHour, endHour]
  );

  const selectedSession = useMemo(
    () => sessions.find((s) => s.id === selectedSessionId) ?? null,
    [sessions, selectedSessionId]
  );

  const selectedWorkout = useMemo(
    () => fitnessActivities.find((w) => w.id === selectedWorkoutId) ?? null,
    [fitnessActivities, selectedWorkoutId]
  );

  const stepDays = (direction: -1 | 1) => {
    const delta =
      viewMode === "day" ? 1 : viewMode === "3day" ? 3 : 7;
    setAnchorDate((prev) => addDays(prev, direction * delta));
  };

  const jumpToToday = () => {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    setAnchorDate(d);
  };

  const beginSwipe = (clientX: number, clientY: number) => {
    swipeRef.current = {
      active: true,
      startX: clientX,
      startY: clientY,
      lastX: clientX,
      startTime: Date.now(),
      axis: null,
    };
  };

  const moveSwipe = (clientX: number, clientY: number) => {
    const s = swipeRef.current;
    if (!s.active) return;

    const dx = clientX - s.startX;
    const dy = clientY - s.startY;
    s.lastX = clientX;

    if (s.axis === null) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      s.axis = Math.abs(dx) > Math.abs(dy) * 1.15 ? "x" : "y";
      if (s.axis === "x") {
        setIsSwiping(true);
      }
    }

    if (s.axis === "x") {
      const clamped = Math.max(-88, Math.min(88, dx * 0.45));
      setSwipeOffset(clamped);
    }
  };

  const endSwipe = () => {
    const s = swipeRef.current;
    if (!s.active) return;

    const dx = s.lastX - s.startX;
    const elapsed = Date.now() - s.startTime;
    const wasHorizontal = s.axis === "x";

    swipeRef.current.active = false;
    swipeRef.current.axis = null;
    setIsSwiping(false);
    setSwipeOffset(0);

    if (wasHorizontal) {
      const triggered =
        Math.abs(dx) >= 48 || (Math.abs(dx) >= 28 && elapsed < 260);
      if (triggered) {
        suppressClickRef.current = true;
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 140);
        stepDays(dx < 0 ? 1 : -1);
      }
    }
  };

  const headerRangeLabel = useMemo(() => {
    const first = visibleDays[0];
    const last = visibleDays[visibleDays.length - 1];
    if (viewMode === "day") {
      return first.toLocaleDateString("en-GB", {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
      });
    }
    const sameMonth = first.getMonth() === last.getMonth();
    const firstStr = first.toLocaleDateString("en-GB", {
      day: "numeric",
      month: sameMonth ? undefined : "short",
    });
    const lastStr = last.toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
    });
    return `${firstStr} – ${lastStr}`;
  }, [visibleDays, viewMode]);

  const hourRowHeight = viewMode === "week" ? 48 : 56;
  const totalGridHeight = hours.length * hourRowHeight;

  const calendarControls = (
    <div className="space-y-3">
      {/* Top row: Title + View switcher */}
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-semibold tracking-tight text-zinc-50">
          {headerRangeLabel}
        </h1>

        {/* Day / 3-Day / Week segmented control */}
        <div
          role="tablist"
          aria-label="Calendar view mode"
          className="inline-flex rounded-xl border border-white/10 bg-zinc-900/90 p-0.5 text-[11px] font-semibold"
        >
          {(
            [
              { key: "day", label: "Day" },
              { key: "3day", label: "3 Day" },
              { key: "week", label: "Week" },
            ] as const
          ).map((mode) => {
            const active = viewMode === mode.key;
            return (
              <button
                key={mode.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setViewMode(mode.key)}
                className={`rounded-lg px-2.5 py-1.5 transition ${
                  active
                    ? "bg-indigo-500 text-white shadow-sm"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {mode.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Second row: Navigation + Color Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => stepDays(-1)}
            aria-label="Previous"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-zinc-900 text-zinc-300 transition active:scale-95 hover:text-zinc-100"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={jumpToToday}
            className="h-8 rounded-lg border border-white/10 bg-zinc-900 px-2.5 text-xs font-medium text-zinc-200 transition active:scale-95 hover:bg-zinc-800"
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => stepDays(1)}
            aria-label="Next"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-zinc-900 text-zinc-300 transition active:scale-95 hover:text-zinc-100"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        {/* Status Color Legend */}
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10px] font-medium text-zinc-400">
          {(["attended", "missed", "unmarked", "caught_up"] as const).map(
            (st) => (
              <span key={st} className="inline-flex items-center gap-1">
                <span
                  className={`h-2 w-2 rounded-full ${STATUS_BLOCK_STYLES[st].dot}`}
                />
                {STATUS_BLOCK_STYLES[st].label}
              </span>
            )
          )}
        </div>
      </div>
    </div>
  );

  const swipeTransformStyle = {
    transform: swipeOffset !== 0 ? `translateX(${swipeOffset}px)` : undefined,
    transition: isSwiping ? "none" : "transform 180ms ease-out",
  };

  const timeGrid = (
    <div
      onTouchStart={(e) => {
        if (e.touches.length !== 1) return;
        const t = e.touches[0];
        beginSwipe(t.clientX, t.clientY);
      }}
      onTouchMove={(e) => {
        if (e.touches.length !== 1) return;
        const t = e.touches[0];
        moveSwipe(t.clientX, t.clientY);
      }}
      onTouchEnd={endSwipe}
      onTouchCancel={endSwipe}
      onMouseDown={(e) => {
        if (e.button !== 0) return;
        beginSwipe(e.clientX, e.clientY);
      }}
      onMouseMove={(e) => {
        if (!swipeRef.current.active) return;
        moveSwipe(e.clientX, e.clientY);
      }}
      onMouseUp={endSwipe}
      onMouseLeave={endSwipe}
      className="flex min-h-0 flex-1 touch-pan-y select-none flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-zinc-900/60"
    >
      {/* Sticky Day Columns Header */}
      <div className="flex shrink-0 border-b border-white/[0.08] bg-zinc-950/80">
        <div className="w-11 shrink-0 border-r border-white/[0.06]" />
        <div
          className="grid flex-1"
          style={{
            gridTemplateColumns: `repeat(${visibleDays.length}, minmax(0, 1fr))`,
            ...swipeTransformStyle,
          }}
        >
          {visibleDays.map((day) => {
            const iso = toLocalISO(day);
            const isToday = iso === todayISO;
            const weekday = day.toLocaleDateString("en-GB", {
              weekday: "short",
            });
            return (
              <div
                key={iso}
                className="flex flex-col items-center justify-center border-r border-white/[0.05] py-2 last:border-r-0"
              >
                <span
                  className={`text-[10px] font-semibold uppercase tracking-wider ${
                    isToday ? "text-indigo-300" : "text-zinc-400"
                  }`}
                >
                  {weekday}
                </span>
                <span
                  className={`mt-0.5 flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold tabular-nums ${
                    isToday
                      ? "bg-indigo-500 text-white"
                      : "text-zinc-200"
                  }`}
                >
                  {day.getDate()}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Scrollable Hourly Grid */}
      <div className="flex-1 overflow-y-auto">
        <div className="relative flex" style={{ height: `${totalGridHeight}px` }}>
          {/* Time Labels Gutter */}
          <div className="relative w-11 shrink-0 border-r border-white/[0.06] bg-zinc-950/40">
            {hours.map((hour, idx) => (
              <div
                key={hour}
                className="absolute inset-x-0 pr-1.5 text-right text-[10px] font-medium tabular-nums text-zinc-500"
                style={{ top: `${idx * hourRowHeight - 6}px` }}
              >
                {idx > 0 ? `${String(hour).padStart(2, "0")}:00` : ""}
              </div>
            ))}
          </div>

          {/* Day Columns */}
          <div
            className="relative grid flex-1"
            style={{
              gridTemplateColumns: `repeat(${visibleDays.length}, minmax(0, 1fr))`,
              ...swipeTransformStyle,
            }}
          >
            {/* Horizontal hour guide lines */}
            {hours.map((hour, idx) => (
              <div
                key={`line-${hour}`}
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 border-t border-white/[0.05]"
                style={{ top: `${idx * hourRowHeight}px` }}
              />
            ))}

            {visibleDays.map((day) => {
              const iso = toLocalISO(day);
              const isToday = iso === todayISO;
              const positioned = layoutDayEvents(sessionsByDay.get(iso) ?? []);
              const nowTopPx =
                ((nowMinutes - startHour * 60) / 60) * hourRowHeight;

              return (
                <div
                  key={iso}
                  className={`relative border-r border-white/[0.05] last:border-r-0 ${
                    isToday ? "bg-indigo-500/[0.03]" : ""
                  }`}
                >
                  {/* Current-time indicator line */}
                  {isToday &&
                    nowMinutes >= startHour * 60 &&
                    nowMinutes <= endHour * 60 && (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-0 z-20 flex items-center"
                        style={{ top: `${nowTopPx}px` }}
                      >
                        <span className="-ml-1 h-2 w-2 rounded-full bg-indigo-400" />
                        <div className="h-[1.5px] flex-1 bg-indigo-400/80" />
                      </div>
                    )}

                  {/* Event blocks */}
                  {positioned.map((ev) => {
                    const topPx =
                      ((ev.startMin - startHour * 60) / 60) * hourRowHeight;
                    const heightPx = Math.max(
                      26,
                      ((ev.endMin - ev.startMin) / 60) * hourRowHeight - 2
                    );
                    const widthPct = 100 / ev.totalCols;
                    const leftPct = ev.col * widthPct;
                    const st = STATUS_BLOCK_STYLES[ev.session.status];

                    return (
                      <button
                        key={ev.session.id}
                        type="button"
                        onClick={() => {
                          if (suppressClickRef.current) return;
                          setSelectedSessionId(ev.session.id);
                        }}
                        style={{
                          top: `${topPx + 1}px`,
                          height: `${heightPx}px`,
                          left: `calc(${leftPct}% + 2px)`,
                          width: `calc(${widthPct}% - 4px)`,
                        }}
                        className={`absolute z-10 flex overflow-hidden rounded-lg border text-left transition active:scale-[0.98] ${st.card}`}
                      >
                        <span
                          className={`w-1 shrink-0 ${st.accent}`}
                          aria-hidden="true"
                        />
                        <div className="min-w-0 flex-1 px-1.5 py-1">
                          <p className="truncate text-[10px] font-bold leading-tight">
                            {ev.session.moduleCode !== "GEN"
                              ? ev.session.moduleCode
                              : ev.session.title}
                          </p>
                          {heightPx >= 36 && (
                            <p className="mt-0.5 truncate text-[9px] leading-tight opacity-85">
                              {ev.session.title}
                            </p>
                          )}
                          {heightPx >= 52 && (
                            <p className="mt-0.5 truncate text-[9px] tabular-nums opacity-70">
                              {ev.session.startTime}–{ev.session.endTime}
                            </p>
                          )}
                        </div>
                      </button>
                    );
                  })}

                  {/* Strava Workout overlay blocks */}
                  {(workoutsByDay.get(iso) ?? []).map((act) => {
                    const startMin = parseMinutes(act.startTime);
                    const rawEnd = parseMinutes(act.endTime);
                    const endMin = rawEnd > startMin ? rawEnd : startMin + 35;
                    const topPx =
                      ((startMin - startHour * 60) / 60) * hourRowHeight;
                    const heightPx = Math.max(
                      24,
                      ((endMin - startMin) / 60) * hourRowHeight - 2
                    );

                    return (
                      <button
                        key={act.id}
                        type="button"
                        onClick={() => {
                          if (suppressClickRef.current) return;
                          setSelectedWorkoutId(act.id);
                        }}
                        style={{
                          top: `${topPx + 1}px`,
                          height: `${heightPx}px`,
                          left: "2px",
                          width: "calc(100% - 4px)",
                        }}
                        className="absolute z-10 flex overflow-hidden rounded-lg border border-orange-400/50 bg-orange-500/20 text-left text-orange-50 transition active:scale-[0.98] hover:bg-orange-500/30"
                      >
                        <span
                          className="w-1 shrink-0 bg-orange-400"
                          aria-hidden="true"
                        />
                        <div className="min-w-0 flex-1 px-1.5 py-1">
                          <p className="flex items-center gap-1 truncate text-[10px] font-bold leading-tight">
                            <Activity className="h-2.5 w-2.5 shrink-0 text-orange-300" />
                            <span className="truncate">{act.name}</span>
                          </p>
                          {heightPx >= 36 && (
                            <p className="mt-0.5 truncate text-[9px] tabular-nums opacity-80">
                              {formatWorkoutDuration(act.movingTimeSeconds)}
                              {act.distanceMeters > 0
                                ? ` · ${formatDistanceKm(act.distanceMeters)}`
                                : ""}
                            </p>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );

  // Event Detail & Quick Status Modal
  const detailModal = selectedSession && (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={() => setSelectedSessionId(null)}
    >
      <div
        className="max-h-[85dvh] w-full max-w-sm overflow-y-auto rounded-2xl border border-white/15 bg-zinc-900 p-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-md bg-zinc-800 px-2 py-0.5 text-[11px] font-semibold text-zinc-200">
              {selectedSession.moduleCode}
            </span>
            <span
              className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                SESSION_TYPE_STYLES[selectedSession.type].badge
              }`}
            >
              {selectedSession.type}
            </span>
            <span className="inline-flex items-center gap-1 rounded-md bg-zinc-950/80 px-2 py-0.5 text-[10px] font-semibold text-zinc-300">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  STATUS_BLOCK_STYLES[selectedSession.status].dot
                }`}
              />
              {STATUS_BLOCK_STYLES[selectedSession.status].label}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setSelectedSessionId(null)}
            aria-label="Close session details"
            className="rounded-lg p-1 text-zinc-400 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <h3 className="mt-2.5 text-base font-semibold text-zinc-50">
          {selectedSession.title}
        </h3>
        <p className="mt-0.5 text-xs text-zinc-400">
          {selectedSession.moduleName}
        </p>

        <div className="mt-3 space-y-1.5 text-xs text-zinc-300">
          <div className="flex items-center gap-2">
            <Clock className="h-3.5 w-3.5 text-zinc-500" />
            <span className="tabular-nums">
              {selectedSession.date} · {selectedSession.startTime} –{" "}
              {selectedSession.endTime}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <MapPin className="h-3.5 w-3.5 text-zinc-500" />
            <span>{selectedSession.location}</span>
          </div>
          {selectedSession.lecturer && (
            <div className="flex items-center gap-2">
              <User className="h-3.5 w-3.5 text-zinc-500" />
              <span>{selectedSession.lecturer}</span>
            </div>
          )}
        </div>

        {/* Status Quick Actions */}
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onSetStatus(selectedSession.id, "attended")}
            className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold transition ${
              selectedSession.status === "attended"
                ? "border-emerald-400 bg-emerald-500/25 text-emerald-100"
                : "border-white/10 bg-zinc-950/70 text-zinc-300 hover:border-emerald-500/40"
            }`}
          >
            <Check className="h-3.5 w-3.5" />
            Attended
          </button>
          <button
            type="button"
            onClick={() => onSetStatus(selectedSession.id, "missed")}
            className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold transition ${
              selectedSession.status === "missed"
                ? "border-rose-400 bg-rose-500/25 text-rose-100"
                : "border-white/10 bg-zinc-950/70 text-zinc-300 hover:border-rose-500/40"
            }`}
          >
            <X className="h-3.5 w-3.5" />
            Missed
          </button>
          <button
            type="button"
            onClick={() => onSetStatus(selectedSession.id, "caught_up")}
            className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold transition ${
              selectedSession.status === "caught_up"
                ? "border-purple-400 bg-purple-500/25 text-purple-100"
                : "border-white/10 bg-zinc-950/70 text-zinc-300 hover:border-purple-500/40"
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            Caught Up
          </button>
          <button
            type="button"
            onClick={() => onSetStatus(selectedSession.id, "unmarked")}
            className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold transition ${
              selectedSession.status === "unmarked"
                ? "border-sky-400 bg-sky-500/25 text-sky-100"
                : "border-white/10 bg-zinc-950/70 text-zinc-300 hover:border-sky-500/40"
            }`}
          >
            Unmarked
          </button>
        </div>
      </div>
    </div>
  );

  const workoutModal = selectedWorkout && (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 backdrop-blur-sm sm:items-center"
      onClick={() => setSelectedWorkoutId(null)}
    >
      <div
        className="w-full max-w-sm rounded-3xl border border-orange-400/30 bg-zinc-900 p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1 rounded-full border border-orange-400/30 bg-orange-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-orange-200">
              <Activity className="h-3 w-3" />
              {formatSportLabel(selectedWorkout.sportType)}
            </span>
            <h3 className="mt-2 text-base font-semibold text-zinc-50">
              {selectedWorkout.name}
            </h3>
            <p className="mt-0.5 text-xs text-zinc-400 tabular-nums">
              {selectedWorkout.date} · {selectedWorkout.startTime}–
              {selectedWorkout.endTime}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSelectedWorkoutId(null)}
            aria-label="Close workout details"
            className="rounded-xl p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2">
          <div className="rounded-xl border border-white/10 bg-zinc-950/70 p-3">
            <p className="text-[10px] uppercase tracking-wider text-zinc-500">
              Duration
            </p>
            <p className="mt-1 text-sm font-bold text-zinc-100 tabular-nums">
              {formatWorkoutDuration(selectedWorkout.movingTimeSeconds)}
            </p>
          </div>
          {selectedWorkout.distanceMeters > 0 && (
            <div className="rounded-xl border border-white/10 bg-zinc-950/70 p-3">
              <p className="text-[10px] uppercase tracking-wider text-zinc-500">
                Distance
              </p>
              <p className="mt-1 text-sm font-bold text-zinc-100 tabular-nums">
                {formatDistanceKm(selectedWorkout.distanceMeters)}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex h-[calc(100dvh-7.5rem)] flex-col gap-3">
      {calendarControls}
      {timeGrid}
      {detailModal}
      {workoutModal}
    </div>
  );
}
