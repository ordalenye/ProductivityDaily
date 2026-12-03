import type { FocusSession } from "@/types/timetable";

export interface FocusTotals {
  todaySeconds: number;
  todayCount: number;
  monthSeconds: number;
  monthCount: number;
  yearSeconds: number;
  yearCount: number;
  allTimeSeconds: number;
  allTimeCount: number;
  streakDays: number;
}

export interface ModuleStudySummary {
  moduleCode: string;
  seconds: number;
  count: number;
  percent: number;
}

export type StudyRangeFilter = "month" | "year" | "all";

/**
 * Formats seconds into a compact human-readable duration (e.g. "0m", "25m", "2h 15m", "14h").
 */
export function formatStudyDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  if (safe === 0) return "0m";
  if (safe < 60) return `${safe}s`;

  const totalMinutes = Math.floor(safe / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours === 0) return `${minutes}m`;
  if (minutes === 0) return `${hours}h`;
  return `${hours}h ${minutes}m`;
}

/**
 * Formats seconds into a digital timer readout ("MM:SS" or "H:MM:SS").
 */
export function formatTimerClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;

  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");

  if (hours > 0) {
    return `${hours}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const date = new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
  date.setDate(date.getDate() + deltaDays);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Computes study totals for Today, This Month, This Year, All Time, plus active daily streak.
 */
export function getFocusTotals(
  sessions: FocusSession[],
  todayIso: string
): FocusTotals {
  const monthPrefix = todayIso.slice(0, 7); // YYYY-MM
  const yearPrefix = todayIso.slice(0, 4); // YYYY

  let todaySeconds = 0;
  let todayCount = 0;
  let monthSeconds = 0;
  let monthCount = 0;
  let yearSeconds = 0;
  let yearCount = 0;
  let allTimeSeconds = 0;
  let allTimeCount = 0;

  const studiedDates = new Set<string>();

  for (const s of sessions) {
    const dur = Math.max(0, Math.round(s.durationSeconds || 0));
    if (dur <= 0) continue;

    allTimeSeconds += dur;
    allTimeCount += 1;

    if (s.date) {
      studiedDates.add(s.date);
      if (s.date.startsWith(yearPrefix)) {
        yearSeconds += dur;
        yearCount += 1;
      }
      if (s.date.startsWith(monthPrefix)) {
        monthSeconds += dur;
        monthCount += 1;
      }
      if (s.date === todayIso) {
        todaySeconds += dur;
        todayCount += 1;
      }
    }
  }

  // Consecutive days studied ending today (or yesterday if user hasn't studied yet today)
  let streakDays = 0;
  let cursor = studiedDates.has(todayIso)
    ? todayIso
    : shiftIsoDate(todayIso, -1);

  while (studiedDates.has(cursor)) {
    streakDays += 1;
    cursor = shiftIsoDate(cursor, -1);
  }

  return {
    todaySeconds,
    todayCount,
    monthSeconds,
    monthCount,
    yearSeconds,
    yearCount,
    allTimeSeconds,
    allTimeCount,
    streakDays,
  };
}

/**
 * Filters focus sessions to the requested range ("month" | "year" | "all").
 */
export function filterFocusSessionsByRange(
  sessions: FocusSession[],
  range: StudyRangeFilter,
  todayIso: string
): FocusSession[] {
  if (range === "all") return sessions;
  const prefix = range === "month" ? todayIso.slice(0, 7) : todayIso.slice(0, 4);
  return sessions.filter((s) => s.date.startsWith(prefix));
}

/**
 * Aggregates study time by moduleCode (falling back to "General").
 */
export function getModuleStudyBreakdown(
  sessions: FocusSession[]
): ModuleStudySummary[] {
  const map = new Map<string, { seconds: number; count: number }>();
  let totalSeconds = 0;

  for (const s of sessions) {
    const dur = Math.max(0, Math.round(s.durationSeconds || 0));
    if (dur <= 0) continue;
    totalSeconds += dur;
    const key = s.moduleCode?.trim().toUpperCase() || "GENERAL";
    const current = map.get(key) ?? { seconds: 0, count: 0 };
    current.seconds += dur;
    current.count += 1;
    map.set(key, current);
  }

  return Array.from(map.entries())
    .map(([moduleCode, data]) => ({
      moduleCode,
      seconds: data.seconds,
      count: data.count,
      percent:
        totalSeconds > 0 ? Math.round((data.seconds / totalSeconds) * 100) : 0,
    }))
    .sort((a, b) => b.seconds - a.seconds || a.moduleCode.localeCompare(b.moduleCode));
}

/**
 * Returns the readable label for the current month and year (e.g. "December", "2026").
 */
export function getCurrentPeriodLabels(todayIso: string): {
  monthName: string;
  yearLabel: string;
} {
  const [y, m, d] = todayIso.split("-").map(Number);
  const date = new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
  const monthName = new Intl.DateTimeFormat("en-GB", { month: "long" }).format(
    date
  );
  return {
    monthName,
    yearLabel: String(y),
  };
}
