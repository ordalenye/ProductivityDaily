import type {
  FitnessGoals,
  FocusSession,
  GarminDailyMetrics,
  GarminStatKey,
  HomeReminder,
  StravaActivity,
} from "@/types/timetable";

export const DEFAULT_FITNESS_GOALS: FitnessGoals = {
  weeklyWorkoutsTarget: 4,
  weeklyMinutesTarget: 150,
  weeklyDistanceKmTarget: 15,
  autoCompleteHomeReminders: true,
};

export function normalizeFitnessGoals(
  raw?: Partial<FitnessGoals> | null
): FitnessGoals {
  return {
    weeklyWorkoutsTarget:
      typeof raw?.weeklyWorkoutsTarget === "number" &&
      raw.weeklyWorkoutsTarget >= 1
        ? Math.min(21, Math.round(raw.weeklyWorkoutsTarget))
        : DEFAULT_FITNESS_GOALS.weeklyWorkoutsTarget,
    weeklyMinutesTarget:
      typeof raw?.weeklyMinutesTarget === "number" &&
      raw.weeklyMinutesTarget >= 15
        ? Math.min(2000, Math.round(raw.weeklyMinutesTarget))
        : DEFAULT_FITNESS_GOALS.weeklyMinutesTarget,
    weeklyDistanceKmTarget:
      typeof raw?.weeklyDistanceKmTarget === "number" &&
      raw.weeklyDistanceKmTarget >= 1
        ? Math.min(500, Math.round(raw.weeklyDistanceKmTarget))
        : DEFAULT_FITNESS_GOALS.weeklyDistanceKmTarget,
    autoCompleteHomeReminders:
      raw?.autoCompleteHomeReminders ??
      DEFAULT_FITNESS_GOALS.autoCompleteHomeReminders,
  };
}

export function parseIsoDate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

export function toIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function shiftIsoDate(iso: string, deltaDays: number): string {
  const d = parseIsoDate(iso);
  d.setDate(d.getDate() + deltaDays);
  return toIsoDate(d);
}

/**
 * Returns the Monday YYYY-MM-DD of the ISO week containing `isoDate`.
 */
export function getWeekStartIso(isoDate: string): string {
  const d = parseIsoDate(isoDate);
  const day = d.getDay(); // 0 = Sun, 1 = Mon ...
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return toIsoDate(d);
}

export function formatWorkoutDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  if (hours > 0) {
    return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  }
  return `${Math.max(1, minutes)}m`;
}

export function formatDistanceKm(meters: number): string {
  if (!meters || meters <= 0) return "";
  const km = meters / 1000;
  return km >= 10 ? `${km.toFixed(1)} km` : `${km.toFixed(2)} km`;
}

export function formatPace(
  distanceMeters: number,
  movingTimeSeconds: number
): string | null {
  if (!distanceMeters || distanceMeters < 200 || !movingTimeSeconds) {
    return null;
  }
  const km = distanceMeters / 1000;
  const secPerKm = movingTimeSeconds / km;
  if (!Number.isFinite(secPerKm) || secPerKm <= 0 || secPerKm > 1800) {
    return null;
  }
  const mins = Math.floor(secPerKm / 60);
  const secs = Math.round(secPerKm % 60);
  const adjMins = secs === 60 ? mins + 1 : mins;
  const adjSecs = secs === 60 ? 0 : secs;
  return `${adjMins}:${String(adjSecs).padStart(2, "0")} /km`;
}

export type SportCategory = "run" | "gym" | "ride" | "walk" | "other";

export function classifySport(sportType: string): SportCategory {
  const lower = (sportType || "").toLowerCase();
  if (lower.includes("run")) return "run";
  if (
    lower.includes("weight") ||
    lower.includes("workout") ||
    lower.includes("crossfit") ||
    lower.includes("hiit") ||
    lower.includes("strength")
  ) {
    return "gym";
  }
  if (lower.includes("ride") || lower.includes("cycling") || lower.includes("bike")) {
    return "ride";
  }
  if (lower.includes("walk") || lower.includes("hike")) return "walk";
  return "other";
}

export function formatSportLabel(sportType: string): string {
  if (!sportType) return "Workout";
  if (sportType === "WeightTraining") return "Gym / Weights";
  if (sportType === "VirtualRide") return "Indoor Ride";
  if (sportType === "VirtualRun") return "Treadmill Run";
  if (sportType === "HighIntensityIntervalTraining") return "HIIT";
  return sportType.replace(/([a-z])([A-Z])/g, "$1 $2");
}

export interface WeeklyFitnessStats {
  weekStartIso: string;
  workoutsCount: number;
  activeMinutes: number;
  distanceKm: number;
  movedToday: boolean;
  todayWorkoutsCount: number;
  workoutsPct: number;
  minutesPct: number;
  distancePct: number;
  remainingWorkouts: number;
  goalHit: boolean;
}

export function getWeeklyFitnessStats(
  activities: StravaActivity[],
  todayIso: string,
  goals: FitnessGoals
): WeeklyFitnessStats {
  const weekStartIso = getWeekStartIso(todayIso);
  const weekEndIso = shiftIsoDate(weekStartIso, 6);

  let workoutsCount = 0;
  let movingSeconds = 0;
  let distanceMeters = 0;
  let todayWorkoutsCount = 0;

  for (const act of activities) {
    if (act.date === todayIso) {
      todayWorkoutsCount += 1;
    }
    if (act.date >= weekStartIso && act.date <= weekEndIso) {
      workoutsCount += 1;
      movingSeconds += Math.max(0, act.movingTimeSeconds || 0);
      distanceMeters += Math.max(0, act.distanceMeters || 0);
    }
  }

  const activeMinutes = Math.round(movingSeconds / 60);
  const distanceKm = Math.round((distanceMeters / 1000) * 10) / 10;
  const workoutsPct = Math.min(
    100,
    Math.round((workoutsCount / Math.max(1, goals.weeklyWorkoutsTarget)) * 100)
  );
  const minutesPct = Math.min(
    100,
    Math.round((activeMinutes / Math.max(1, goals.weeklyMinutesTarget)) * 100)
  );
  const distancePct = Math.min(
    100,
    Math.round((distanceKm / Math.max(1, goals.weeklyDistanceKmTarget)) * 100)
  );
  const remainingWorkouts = Math.max(
    0,
    goals.weeklyWorkoutsTarget - workoutsCount
  );

  return {
    weekStartIso,
    workoutsCount,
    activeMinutes,
    distanceKm,
    movedToday: todayWorkoutsCount > 0,
    todayWorkoutsCount,
    workoutsPct,
    minutesPct,
    distancePct,
    remainingWorkouts,
    goalHit: workoutsCount >= goals.weeklyWorkoutsTarget,
  };
}

/**
 * Counts consecutive completed weeks (plus current week if already hit)
 * where the user met their weekly workout goal.
 */
export function getWeeklyGoalStreak(
  activities: StravaActivity[],
  weeklyTarget: number,
  todayIso: string
): number {
  const safeTarget = Math.max(1, weeklyTarget);
  const countsByWeek = new Map<string, number>();

  for (const act of activities) {
    const wk = getWeekStartIso(act.date);
    countsByWeek.set(wk, (countsByWeek.get(wk) ?? 0) + 1);
  }

  const currentWeekStart = getWeekStartIso(todayIso);
  let streak = 0;

  // If current week already hit the goal, include it
  if ((countsByWeek.get(currentWeekStart) ?? 0) >= safeTarget) {
    streak += 1;
  }

  // Walk backwards through prior weeks
  let cursor = shiftIsoDate(currentWeekStart, -7);
  for (let i = 0; i < 52; i++) {
    if ((countsByWeek.get(cursor) ?? 0) >= safeTarget) {
      streak += 1;
      cursor = shiftIsoDate(cursor, -7);
    } else {
      break;
    }
  }

  return streak;
}

export interface HeatmapDay {
  date: string;
  minutes: number;
  count: number;
  level: 0 | 1 | 2 | 3;
  isToday: boolean;
  isFuture: boolean;
  dayShort: string;
  monthShort: string;
}

/**
 * Returns `weeks * 7` days aligned Monday..Sunday ending on the current week.
 * Default is 4 weeks (28 days); also supports 13 weeks (3M) and 52 weeks (1Y).
 */
export function getActivityHeatmapDays(
  activities: StravaActivity[],
  todayIso: string,
  weeks = 4
): HeatmapDay[] {
  const safeWeeks = Math.max(1, Math.min(53, Math.round(weeks)));
  const currentWeekStart = getWeekStartIso(todayIso);
  const startIso = shiftIsoDate(currentWeekStart, -(safeWeeks - 1) * 7);

  const byDate = new Map<string, { minutes: number; count: number }>();
  for (const act of activities) {
    const prev = byDate.get(act.date) ?? { minutes: 0, count: 0 };
    byDate.set(act.date, {
      minutes: prev.minutes + Math.round((act.movingTimeSeconds || 0) / 60),
      count: prev.count + 1,
    });
  }

  const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const monthNames = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  const days: HeatmapDay[] = [];
  const totalDays = safeWeeks * 7;

  for (let i = 0; i < totalDays; i++) {
    const iso = shiftIsoDate(startIso, i);
    const entry = byDate.get(iso) ?? { minutes: 0, count: 0 };
    const level: 0 | 1 | 2 | 3 =
      entry.minutes <= 0
        ? 0
        : entry.minutes < 35
          ? 1
          : entry.minutes < 65
            ? 2
            : 3;
    const d = parseIsoDate(iso);
    days.push({
      date: iso,
      minutes: entry.minutes,
      count: entry.count,
      level,
      isToday: iso === todayIso,
      isFuture: iso > todayIso,
      dayShort: dayNames[d.getDay()] ?? "",
      monthShort: monthNames[d.getMonth()] ?? "",
    });
  }

  return days;
}

export interface MindBodyWeekPoint {
  weekStartIso: string;
  label: string;
  studyHours: number;
  activeHours: number;
  isCurrentWeek: boolean;
}

export interface MindBodyBalanceSummary {
  weeks: MindBodyWeekPoint[];
  currentStudyHours: number;
  currentActiveHours: number;
  insight: string;
}

export function getMindBodyBalance(
  focusSessions: FocusSession[],
  activities: StravaActivity[],
  todayIso: string,
  weekCount = 4
): MindBodyBalanceSummary {
  const currentWeekStart = getWeekStartIso(todayIso);
  const studyByWeek = new Map<string, number>();
  const activeByWeek = new Map<string, number>();

  for (const s of focusSessions) {
    const wk = getWeekStartIso(s.date);
    studyByWeek.set(wk, (studyByWeek.get(wk) ?? 0) + (s.durationSeconds || 0));
  }

  for (const a of activities) {
    const wk = getWeekStartIso(a.date);
    activeByWeek.set(
      wk,
      (activeByWeek.get(wk) ?? 0) + (a.movingTimeSeconds || 0)
    );
  }

  const weeks: MindBodyWeekPoint[] = [];
  for (let i = weekCount - 1; i >= 0; i--) {
    const wkIso = shiftIsoDate(currentWeekStart, -7 * i);
    const d = parseIsoDate(wkIso);
    const label =
      i === 0
        ? "This wk"
        : d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
    const studyHours =
      Math.round(((studyByWeek.get(wkIso) ?? 0) / 3600) * 10) / 10;
    const activeHours =
      Math.round(((activeByWeek.get(wkIso) ?? 0) / 3600) * 10) / 10;
    weeks.push({
      weekStartIso: wkIso,
      label,
      studyHours,
      activeHours,
      isCurrentWeek: i === 0,
    });
  }

  const current = weeks[weeks.length - 1];
  const currentStudyHours = current?.studyHours ?? 0;
  const currentActiveHours = current?.activeHours ?? 0;

  let insight = "Log study & workouts this week to track your balance.";
  if (currentStudyHours > 0 && currentActiveHours > 0) {
    if (currentStudyHours >= 6 && currentActiveHours < 1) {
      insight =
        "Heavy study week with light movement — a quick workout could recharge your focus.";
    } else if (currentActiveHours >= 2 && currentStudyHours >= 3) {
      insight = "Strong mind + body rhythm this week. Keep the momentum going.";
    } else {
      insight = "Good start — both study and training are on the board this week.";
    }
  } else if (currentStudyHours > 0 && currentActiveHours === 0) {
    insight =
      "All brain, no movement yet this week — squeeze in a session to stay sharp.";
  } else if (currentActiveHours > 0 && currentStudyHours === 0) {
    insight =
      "Training is locked in this week — pair it with a Focus session when ready.";
  }

  return {
    weeks,
    currentStudyHours,
    currentActiveHours,
    insight,
  };
}

const FITNESS_KEYWORDS = [
  "gym",
  "workout",
  "work out",
  "run",
  "running",
  "jog",
  "lift",
  "lifting",
  "weights",
  "hevy",
  "strava",
  "cardio",
  "exercise",
  "train",
  "training",
  "swim",
  "cycle",
  "cycling",
  "bike",
  "hiit",
  "leg day",
  "push day",
  "pull day",
  "upper body",
  "lower body",
];

/**
 * Returns true if a Home reminder should auto-complete when a Strava workout is logged today.
 */
export function isFitnessReminder(reminder: HomeReminder): boolean {
  if (reminder.autoCompleteOnWorkout) return true;
  const hay = `${reminder.title} ${reminder.notes ?? ""}`.toLowerCase();
  if (FITNESS_KEYWORDS.some((kw) => hay.includes(kw))) {
    return true;
  }
  return false;
}

/**
 * Formats a concise fitness nudge for the morning Daily Briefing push notification.
 */
export function formatFitnessBriefingNudge(
  activities: StravaActivity[],
  goals: FitnessGoals,
  todayIso: string
): string | null {
  if (activities.length === 0) return null;
  const stats = getWeeklyFitnessStats(activities, todayIso, goals);
  if (stats.goalHit) {
    return `Fitness: ${stats.workoutsCount}/${goals.weeklyWorkoutsTarget} weekly goal hit!`;
  }
  return `Fitness: ${stats.remainingWorkouts} workout${
    stats.remainingWorkouts === 1 ? "" : "s"
  } left for your ${goals.weeklyWorkoutsTarget}/wk goal`;
}

/**
 * Generates realistic sample Strava + Hevy-synced workouts over the past 3 weeks
 * so the user can preview & tinker with the Fitness module before connecting OAuth.
 */
export function generateDemoActivities(todayIso: string): StravaActivity[] {
  const templates: Array<{
    offsetDays: number;
    name: string;
    sportType: string;
    startTime: string;
    durationMin: number;
    distanceMeters: number;
    elevation: number;
    hr?: number;
  }> = [
    {
      offsetDays: 0,
      name: "Upper Body Push (Hevy)",
      sportType: "WeightTraining",
      startTime: "07:30",
      durationMin: 54,
      distanceMeters: 0,
      elevation: 0,
      hr: 132,
    },
    {
      offsetDays: -1,
      name: "Evening 5K Tempo Run",
      sportType: "Run",
      startTime: "17:45",
      durationMin: 26,
      distanceMeters: 5120,
      elevation: 42,
      hr: 164,
    },
    {
      offsetDays: -3,
      name: "Leg Day & Core (Hevy)",
      sportType: "WeightTraining",
      startTime: "16:15",
      durationMin: 62,
      distanceMeters: 0,
      elevation: 0,
      hr: 138,
    },
    {
      offsetDays: -5,
      name: "Morning Easy Run",
      sportType: "Run",
      startTime: "08:00",
      durationMin: 38,
      distanceMeters: 6450,
      elevation: 58,
      hr: 149,
    },
    {
      offsetDays: -7,
      name: "Pull Day — Back & Biceps (Hevy)",
      sportType: "WeightTraining",
      startTime: "18:00",
      durationMin: 55,
      distanceMeters: 0,
      elevation: 0,
      hr: 129,
    },
    {
      offsetDays: -9,
      name: "Sunday Long Ride",
      sportType: "Ride",
      startTime: "10:00",
      durationMin: 74,
      distanceMeters: 24800,
      elevation: 215,
      hr: 146,
    },
    {
      offsetDays: -11,
      name: "Campus 4K Shakeout",
      sportType: "Run",
      startTime: "07:45",
      durationMin: 22,
      distanceMeters: 4050,
      elevation: 24,
      hr: 152,
    },
    {
      offsetDays: -13,
      name: "Full Body Strength (Hevy)",
      sportType: "WeightTraining",
      startTime: "17:30",
      durationMin: 58,
      distanceMeters: 0,
      elevation: 0,
      hr: 134,
    },
    {
      offsetDays: -15,
      name: "Park Loop 5K",
      sportType: "Run",
      startTime: "18:10",
      durationMin: 27,
      distanceMeters: 5040,
      elevation: 36,
      hr: 161,
    },
    {
      offsetDays: -17,
      name: "Upper Body Hypertrophy (Hevy)",
      sportType: "WeightTraining",
      startTime: "16:40",
      durationMin: 52,
      distanceMeters: 0,
      elevation: 0,
      hr: 131,
    },
    {
      offsetDays: -19,
      name: "Recovery Walk",
      sportType: "Walk",
      startTime: "13:15",
      durationMin: 34,
      distanceMeters: 3100,
      elevation: 18,
      hr: 104,
    },
  ];

  return templates.map((t, idx) => {
    const date = shiftIsoDate(todayIso, t.offsetDays);
    const [hStr, mStr] = t.startTime.split(":");
    const startTotalMin = Number(hStr) * 60 + Number(mStr);
    const endTotalMin = Math.min(23 * 60 + 55, startTotalMin + t.durationMin);
    const endTime = `${String(Math.floor(endTotalMin / 60)).padStart(
      2,
      "0"
    )}:${String(endTotalMin % 60).padStart(2, "0")}`;
    return {
      id: `demo-strava-${idx + 1}`,
      name: t.name,
      sportType: t.sportType,
      date,
      startTime: t.startTime,
      endTime,
      startDateIso: `${date}T${t.startTime}:00`,
      movingTimeSeconds: t.durationMin * 60,
      elapsedTimeSeconds: (t.durationMin + 4) * 60,
      distanceMeters: t.distanceMeters,
      totalElevationGain: t.elevation,
      averageHeartrate: t.hr,
      source: "demo" as const,
    };
  });
}

export const DEFAULT_GARMIN_PINNED_STATS: GarminStatKey[] = [
  "sleep",
  "bodyBattery",
  "hrv",
  "steps",
];

export const ALL_GARMIN_STAT_KEYS: GarminStatKey[] = [
  "sleep",
  "bodyBattery",
  "hrv",
  "steps",
  "restingHr",
  "stress",
  "sleepScore",
  "recoveryCharge",
];

export const GARMIN_STAT_LABELS: Record<
  GarminStatKey,
  { label: string; shortDesc: string }
> = {
  sleep: { label: "Sleep", shortDesc: "Duration, score & stages" },
  bodyBattery: { label: "Body Battery", shortDesc: "Peak, current & charge" },
  hrv: { label: "HRV", shortDesc: "Overnight ms & status" },
  steps: { label: "Steps", shortDesc: "Daily count & goal bar" },
  restingHr: { label: "Resting HR", shortDesc: "Resting bpm & 7d avg" },
  stress: { label: "Stress", shortDesc: "Daily average strain" },
  sleepScore: { label: "Sleep Quality", shortDesc: "Score, Deep & REM" },
  recoveryCharge: { label: "Net Battery", shortDesc: "Charged vs drained" },
};

export function normalizeGarminPinnedStats(
  raw?: unknown
): GarminStatKey[] {
  if (!Array.isArray(raw)) return DEFAULT_GARMIN_PINNED_STATS;
  const valid: GarminStatKey[] = [];
  for (const item of raw) {
    if (
      typeof item === "string" &&
      (ALL_GARMIN_STAT_KEYS as string[]).includes(item) &&
      !valid.includes(item as GarminStatKey)
    ) {
      valid.push(item as GarminStatKey);
    }
    if (valid.length === 4) break;
  }
  if (valid.length === 0) return DEFAULT_GARMIN_PINNED_STATS;
  // Pad up to 4 with defaults if fewer than 4
  for (const fallback of DEFAULT_GARMIN_PINNED_STATS) {
    if (valid.length === 4) break;
    if (!valid.includes(fallback)) valid.push(fallback);
  }
  return valid;
}

export function formatSleepDuration(seconds?: number): string {
  if (!seconds || seconds <= 0) return "—";
  const totalMins = Math.round(seconds / 60);
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  return h > 0 ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`;
}

export function getGarminReadinessBadge(metric: GarminDailyMetrics | null): {
  label: string;
  tone: "emerald" | "cyan" | "amber" | "rose";
} {
  if (!metric) return { label: "No data", tone: "cyan" };
  const sleep = metric.sleepScore;
  const bb = metric.bodyBatteryMax ?? metric.bodyBatteryCurrent;
  const score =
    sleep !== undefined && bb !== undefined
      ? Math.round((sleep + bb) / 2)
      : (sleep ?? bb ?? 0);

  if (score >= 80) return { label: "Primed", tone: "emerald" };
  if (score >= 65) return { label: "Ready", tone: "cyan" };
  if (score >= 45) return { label: "Moderate", tone: "amber" };
  return { label: "Recover", tone: "rose" };
}

/**
 * Picks today's Garmin metric if present, otherwise the most recent synced day.
 */
export function getLatestGarminMetric(
  metrics: GarminDailyMetrics[],
  todayIso: string
): GarminDailyMetrics | null {
  if (metrics.length === 0) return null;
  const today = metrics.find((m) => m.date === todayIso);
  if (today) return today;
  const sorted = [...metrics].sort((a, b) => b.date.localeCompare(a.date));
  return sorted[0] ?? null;
}

/**
 * Compares Study & Focus output on well-rested days (>= 7h sleep) vs shorter sleep days.
 */
export function getGarminSleepFocusInsight(
  metrics: GarminDailyMetrics[],
  focusSessions: FocusSession[]
): string | null {
  if (metrics.length < 3 || focusSessions.length === 0) return null;

  const focusMinutesByDate = new Map<string, number>();
  for (const s of focusSessions) {
    focusMinutesByDate.set(
      s.date,
      (focusMinutesByDate.get(s.date) ?? 0) + (s.durationSeconds || 0) / 60
    );
  }

  let restedTotal = 0;
  let restedDays = 0;
  let shortTotal = 0;
  let shortDays = 0;

  for (const m of metrics) {
    if (!m.sleepSeconds) continue;
    const mins = focusMinutesByDate.get(m.date);
    if (!mins || mins <= 0) continue;
    if (m.sleepSeconds >= 7 * 3600) {
      restedTotal += mins;
      restedDays += 1;
    } else {
      shortTotal += mins;
      shortDays += 1;
    }
  }

  if (restedDays >= 2 && shortDays >= 1) {
    const restedAvg = Math.round(restedTotal / restedDays);
    const shortAvg = Math.round(shortTotal / shortDays);
    if (restedAvg > shortAvg + 10) {
      const pct = Math.round(((restedAvg - shortAvg) / Math.max(1, shortAvg)) * 100);
      return `On 7h+ sleep days you average ${restedAvg}m of Focus (+${pct}% vs shorter nights).`;
    }
  }

  const recent7 = metrics.slice(0, 7).filter((m) => (m.sleepSeconds ?? 0) > 0);
  if (recent7.length >= 3) {
    const avgSec =
      recent7.reduce((sum, m) => sum + (m.sleepSeconds ?? 0), 0) / recent7.length;
    if (avgSec < 6.75 * 3600) {
      return `7-day sleep avg is ${formatSleepDuration(avgSec)} — an earlier wind-down will boost study retention.`;
    }
    return `7-day sleep avg is ${formatSleepDuration(avgSec)} — solid recovery baseline for training & study.`;
  }

  return null;
}

/**
 * Formats a concise Garmin recovery summary for the morning Daily Briefing push notification.
 */
export function formatGarminBriefingNudge(
  metrics: GarminDailyMetrics[],
  todayIso: string
): string | null {
  const yesterdayIso = shiftIsoDate(todayIso, -1);
  const latest =
    metrics.find((m) => m.date === todayIso) ??
    metrics.find((m) => m.date === yesterdayIso) ??
    null;
  if (!latest) return null;

  const parts: string[] = [];
  if (latest.sleepSeconds && latest.sleepSeconds > 0) {
    const scorePart = latest.sleepScore ? ` (${latest.sleepScore})` : "";
    parts.push(`Sleep ${formatSleepDuration(latest.sleepSeconds)}${scorePart}`);
  }
  const bb = latest.bodyBatteryMax ?? latest.bodyBatteryCurrent;
  if (bb !== undefined) {
    parts.push(`Body Battery ${bb}`);
  }
  if (latest.hrvAvg !== undefined) {
    parts.push(`HRV ${latest.hrvAvg}ms`);
  }

  if (parts.length === 0) return null;
  return `Garmin: ${parts.join(" · ")}`;
}

/**
 * Generates 7 days of realistic sample Garmin wellness metrics for previewing the Readiness UI.
 */
export function generateDemoGarminMetrics(
  todayIso: string
): GarminDailyMetrics[] {
  const presets = [
    {
      offset: 0,
      sleepH: 7.75,
      score: 84,
      bbMax: 91,
      bbMin: 34,
      bbCur: 76,
      charged: 64,
      drained: 15,
      hrv: 68,
      hrvStatus: "BALANCED",
      rhr: 51,
      stress: 26,
      steps: 8420,
    },
    {
      offset: -1,
      sleepH: 7.2,
      score: 77,
      bbMax: 83,
      bbMin: 22,
      bbCur: 27,
      charged: 56,
      drained: 61,
      hrv: 64,
      hrvStatus: "BALANCED",
      rhr: 53,
      stress: 33,
      steps: 11250,
    },
    {
      offset: -2,
      sleepH: 6.4,
      score: 64,
      bbMax: 72,
      bbMin: 18,
      bbCur: 24,
      charged: 48,
      drained: 54,
      hrv: 57,
      hrvStatus: "UNBALANCED",
      rhr: 56,
      stress: 41,
      steps: 6890,
    },
    {
      offset: -3,
      sleepH: 8.1,
      score: 89,
      bbMax: 96,
      bbMin: 31,
      bbCur: 34,
      charged: 72,
      drained: 62,
      hrv: 71,
      hrvStatus: "BALANCED",
      rhr: 50,
      stress: 24,
      steps: 10430,
    },
    {
      offset: -4,
      sleepH: 7.4,
      score: 80,
      bbMax: 86,
      bbMin: 25,
      bbCur: 29,
      charged: 59,
      drained: 57,
      hrv: 66,
      hrvStatus: "BALANCED",
      rhr: 52,
      stress: 29,
      steps: 9310,
    },
    {
      offset: -5,
      sleepH: 6.9,
      score: 73,
      bbMax: 79,
      bbMin: 21,
      bbCur: 25,
      charged: 53,
      drained: 58,
      hrv: 61,
      hrvStatus: "BALANCED",
      rhr: 54,
      stress: 36,
      steps: 12640,
    },
    {
      offset: -6,
      sleepH: 8.3,
      score: 91,
      bbMax: 98,
      bbMin: 36,
      bbCur: 40,
      charged: 74,
      drained: 58,
      hrv: 73,
      hrvStatus: "BALANCED",
      rhr: 49,
      stress: 21,
      steps: 7850,
    },
  ];

  return presets.map((p) => {
    const sleepSeconds = Math.round(p.sleepH * 3600);
    return {
      date: shiftIsoDate(todayIso, p.offset),
      sleepSeconds,
      sleepScore: p.score,
      deepSleepSeconds: Math.round(sleepSeconds * 0.2),
      remSleepSeconds: Math.round(sleepSeconds * 0.24),
      lightSleepSeconds: Math.round(sleepSeconds * 0.56),
      awakeSleepSeconds: 720,
      bodyBatteryMax: p.bbMax,
      bodyBatteryMin: p.bbMin,
      bodyBatteryCurrent: p.bbCur,
      bodyBatteryCharged: p.charged,
      bodyBatteryDrained: p.drained,
      hrvAvg: p.hrv,
      hrvStatus: p.hrvStatus,
      restingHeartRate: p.rhr,
      stressAvg: p.stress,
      steps: p.steps,
      stepsGoal: 10000,
      source: "demo" as const,
    };
  });
}
