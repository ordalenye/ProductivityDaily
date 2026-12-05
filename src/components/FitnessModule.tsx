"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  BatteryCharging,
  Bike,
  Check,
  ChevronRight,
  ClipboardPaste,
  Clock,
  Dumbbell,
  ExternalLink,
  Eye,
  EyeOff,
  Flame,
  Footprints,
  Gauge,
  Heart,
  HeartPulse,
  KeyRound,
  Link2,
  Moon,
  Mountain,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Target,
  Trash2,
  Unlink,
  Watch,
  X,
  Zap,
} from "lucide-react";
import type {
  FitnessGoals,
  FocusSession,
  GarminConnectionPublic,
  GarminDailyMetrics,
  GarminRegion,
  GarminStatKey,
  StravaActivity,
  StravaConnectionPublic,
} from "@/types/timetable";
import { formatShortDate, getRelativeDateISO } from "@/lib/dateUtils";
import {
  ALL_GARMIN_STAT_KEYS,
  classifySport,
  DEFAULT_GARMIN_PINNED_STATS,
  formatDistanceKm,
  formatPace,
  formatSleepDuration,
  formatSportLabel,
  formatWorkoutDuration,
  GARMIN_STAT_LABELS,
  getActivityHeatmapDays,
  getGarminReadinessBadge,
  getGarminSleepFocusInsight,
  getLatestGarminMetric,
  getMindBodyBalance,
  getWeeklyFitnessStats,
  getWeeklyGoalStreak,
  type SportCategory,
} from "@/lib/fitnessUtils";

interface FitnessModuleProps {
  activities: StravaActivity[];
  focusSessions: FocusSession[];
  goals: FitnessGoals;
  strava: StravaConnectionPublic | null;
  syncing: boolean;
  backfillProgress?: string | null;
  connecting: boolean;
  onConnectStrava: () => Promise<void>;
  onSyncStrava: (options?: { fullBackfill?: boolean }) => Promise<void>;
  onDisconnectStrava: () => Promise<void>;
  garmin: GarminConnectionPublic | null;
  garminMetrics: GarminDailyMetrics[];
  garminPinnedStats: GarminStatKey[];
  garminSyncing: boolean;
  garminConnecting: boolean;
  onConnectGarmin: (apiKey: string, region?: GarminRegion) => Promise<boolean>;
  onSyncGarmin: () => Promise<void>;
  onDisconnectGarmin: () => Promise<void>;
  onSaveGarminPinnedStats: (next: GarminStatKey[]) => void;
  onLoadDemoGarmin: () => void;
  onClearDemoGarmin: () => void;
  onSaveGoals: (next: FitnessGoals) => void;
  onLoadDemoActivities: () => void;
  onClearDemoActivities: () => void;
}

type SportFilter = "all" | SportCategory;
type HeatmapRange = "4w" | "3m" | "1y";

const HEATMAP_RANGE_CONFIG: Record<
  HeatmapRange,
  { label: string; title: string; weeks: number }
> = {
  "4w": { label: "4W", title: "Last 4 Weeks", weeks: 4 },
  "3m": { label: "3M", title: "Last 3 Months", weeks: 13 },
  "1y": { label: "1Y", title: "Last Year", weeks: 52 },
};

function SportIcon({
  category,
  className = "h-4 w-4",
}: {
  category: SportCategory;
  className?: string;
}) {
  switch (category) {
    case "gym":
      return <Dumbbell className={className} />;
    case "ride":
      return <Bike className={className} />;
    case "walk":
      return <Footprints className={className} />;
    case "run":
      return <Activity className={className} />;
    default:
      return <Flame className={className} />;
  }
}

export function FitnessModule({
  activities,
  focusSessions,
  goals,
  strava,
  syncing,
  backfillProgress = null,
  connecting,
  onConnectStrava,
  onSyncStrava,
  onDisconnectStrava,
  garmin,
  garminMetrics,
  garminPinnedStats,
  garminSyncing,
  garminConnecting,
  onConnectGarmin,
  onSyncGarmin,
  onDisconnectGarmin,
  onSaveGarminPinnedStats,
  onLoadDemoGarmin,
  onClearDemoGarmin,
  onSaveGoals,
  onLoadDemoActivities,
  onClearDemoActivities,
}: FitnessModuleProps) {
  const todayIso = getRelativeDateISO(0);
  const [sportFilter, setSportFilter] = useState<SportFilter>("all");
  const [visibleCount, setVisibleCount] = useState<number>(25);
  const [heatmapRange, setHeatmapRange] = useState<HeatmapRange>("4w");
  const [selectedHeatmapDate, setSelectedHeatmapDate] = useState<string | null>(
    null
  );
  const heatmapScrollRef = useRef<HTMLDivElement | null>(null);
  const [editingGoals, setEditingGoals] = useState(false);
  const [confirmDisconnectOpen, setConfirmDisconnectOpen] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [confirmGarminDisconnectOpen, setConfirmGarminDisconnectOpen] =
    useState(false);
  const [garminDisconnecting, setGarminDisconnecting] = useState(false);
  const [garminKeyInput, setGarminKeyInput] = useState("");
  const [garminKeyVisible, setGarminKeyVisible] = useState(false);
  const [garminRegion, setGarminRegion] = useState<GarminRegion>("global");
  const [garminClipboardHint, setGarminClipboardHint] = useState<string | null>(
    null
  );
  const [showGarminHelp, setShowGarminHelp] = useState(false);
  const [showGarminForm, setShowGarminForm] = useState(false);
  const [editingGarminStats, setEditingGarminStats] = useState(false);
  const [draftGarminStats, setDraftGarminStats] =
    useState<GarminStatKey[]>(garminPinnedStats);
  const [garminDetailOpen, setGarminDetailOpen] = useState(false);
  const [selectedGarminDate, setSelectedGarminDate] = useState<string | null>(
    null
  );
  const [garminTrendMetric, setGarminTrendMetric] = useState<
    "sleep" | "bodyBattery" | "hrv" | "steps" | "stress"
  >("sleep");
  const [draftGoals, setDraftGoals] = useState<FitnessGoals>(goals);
  const [showSetupHelp, setShowSetupHelp] = useState(false);

  const isConnected = Boolean(strava?.connected);
  const isGarminConnected = Boolean(garmin?.connected);
  const hasDemoData = useMemo(
    () => activities.some((a) => a.source === "demo"),
    [activities]
  );
  const hasDemoGarmin = useMemo(
    () => garminMetrics.some((m) => m.source === "demo"),
    [garminMetrics]
  );

  const latestGarmin = useMemo(
    () => getLatestGarminMetric(garminMetrics, todayIso),
    [garminMetrics, todayIso]
  );

  const garminReadiness = useMemo(
    () => getGarminReadinessBadge(latestGarmin),
    [latestGarmin]
  );

  const recentGarmin7 = useMemo(() => {
    return [...garminMetrics]
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-7);
  }, [garminMetrics]);

  const sortedGarminDesc = useMemo(() => {
    return [...garminMetrics].sort((a, b) => b.date.localeCompare(a.date));
  }, [garminMetrics]);

  const avgRhr7 = useMemo(() => {
    const vals = recentGarmin7
      .map((m) => m.restingHeartRate)
      .filter((v): v is number => typeof v === "number" && v > 0);
    if (vals.length === 0) return undefined;
    return Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
  }, [recentGarmin7]);

  const detailGarminMetric = useMemo(() => {
    if (selectedGarminDate) {
      const found = garminMetrics.find((m) => m.date === selectedGarminDate);
      if (found) return found;
    }
    return latestGarmin;
  }, [garminMetrics, selectedGarminDate, latestGarmin]);

  const openGarminStatEditor = () => {
    setDraftGarminStats(garminPinnedStats);
    setEditingGarminStats((prev) => !prev);
  };

  const toggleDraftGarminStat = (key: GarminStatKey) => {
    setDraftGarminStats((prev) => {
      if (prev.includes(key)) {
        return prev.filter((k) => k !== key);
      }
      if (prev.length >= 4) {
        // Swap out the oldest selected stat so tapping always feels responsive
        return [...prev.slice(1), key];
      }
      return [...prev, key];
    });
  };

  const renderGarminStatTile = (
    statKey: GarminStatKey,
    metric: GarminDailyMetrics,
    clickable: boolean
  ) => {
    const baseClass = `w-full text-left rounded-xl border border-white/[0.06] bg-zinc-950/70 p-3 space-y-1.5 transition ${
      clickable
        ? "hover:border-cyan-400/35 hover:bg-zinc-950 active:scale-[0.99] cursor-pointer"
        : ""
    }`;

    const Wrapper = clickable ? "button" : "div";
    const wrapperProps = clickable
      ? {
          type: "button" as const,
          onClick: () => {
            setSelectedGarminDate(metric.date);
            setGarminDetailOpen(true);
          },
        }
      : {};

    switch (statKey) {
      case "sleep":
        return (
          <Wrapper key={statKey} {...wrapperProps} className={baseClass}>
            <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <span className="inline-flex items-center gap-1">
                <Moon className="h-3.5 w-3.5 text-indigo-400" />
                Sleep
              </span>
              {metric.sleepScore !== undefined && (
                <span className="rounded-md bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-200 tabular-nums">
                  {metric.sleepScore}/100
                </span>
              )}
            </div>
            <p className="text-base font-semibold text-zinc-100 tabular-nums">
              {formatSleepDuration(metric.sleepSeconds)}
            </p>
            {metric.sleepSeconds &&
              metric.sleepSeconds > 0 &&
              (metric.deepSleepSeconds || metric.remSleepSeconds) && (
                <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className="bg-indigo-500"
                    style={{
                      width: `${Math.round(
                        ((metric.deepSleepSeconds ?? 0) / metric.sleepSeconds) *
                          100
                      )}%`,
                    }}
                  />
                  <div
                    className="bg-purple-400"
                    style={{
                      width: `${Math.round(
                        ((metric.remSleepSeconds ?? 0) / metric.sleepSeconds) *
                          100
                      )}%`,
                    }}
                  />
                  <div className="flex-1 bg-sky-400/60" />
                </div>
              )}
          </Wrapper>
        );

      case "bodyBattery":
        return (
          <Wrapper key={statKey} {...wrapperProps} className={baseClass}>
            <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <span className="inline-flex items-center gap-1">
                <BatteryCharging className="h-3.5 w-3.5 text-cyan-400" />
                Body Battery
              </span>
              {metric.bodyBatteryCurrent !== undefined && (
                <span className="text-[10px] text-zinc-400 tabular-nums">
                  Now {metric.bodyBatteryCurrent}
                </span>
              )}
            </div>
            <p className="text-base font-semibold text-zinc-100 tabular-nums">
              {metric.bodyBatteryMax !== undefined
                ? `${metric.bodyBatteryMax}`
                : metric.bodyBatteryCurrent !== undefined
                  ? `${metric.bodyBatteryCurrent}`
                  : "—"}
              <span className="ml-1 text-xs font-normal text-zinc-500">
                peak
              </span>
            </p>
            {(metric.bodyBatteryCharged !== undefined ||
              metric.bodyBatteryDrained !== undefined) && (
              <p className="text-[10px] text-zinc-400 tabular-nums">
                {metric.bodyBatteryCharged !== undefined && (
                  <span className="text-emerald-300">
                    +{metric.bodyBatteryCharged}
                  </span>
                )}
                {metric.bodyBatteryCharged !== undefined &&
                  metric.bodyBatteryDrained !== undefined &&
                  " · "}
                {metric.bodyBatteryDrained !== undefined && (
                  <span className="text-amber-300">
                    -{metric.bodyBatteryDrained}
                  </span>
                )}
              </p>
            )}
          </Wrapper>
        );

      case "hrv":
        return (
          <Wrapper key={statKey} {...wrapperProps} className={baseClass}>
            <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <span className="inline-flex items-center gap-1">
                <HeartPulse className="h-3.5 w-3.5 text-rose-400" />
                HRV
              </span>
              {metric.hrvStatus && (
                <span className="text-[9px] font-semibold uppercase tracking-wide text-emerald-300">
                  {metric.hrvStatus}
                </span>
              )}
            </div>
            <p className="text-base font-semibold text-zinc-100 tabular-nums">
              {metric.hrvAvg !== undefined ? `${metric.hrvAvg} ms` : "—"}
            </p>
            <p className="text-[10px] text-zinc-400 tabular-nums">
              {metric.restingHeartRate !== undefined
                ? `RHR ${metric.restingHeartRate} bpm`
                : "Overnight average"}
            </p>
          </Wrapper>
        );

      case "steps":
        return (
          <Wrapper key={statKey} {...wrapperProps} className={baseClass}>
            <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <span className="inline-flex items-center gap-1">
                <Footprints className="h-3.5 w-3.5 text-emerald-400" />
                Steps
              </span>
              <span className="text-[10px] text-zinc-500 tabular-nums">
                / {((metric.stepsGoal ?? 10000) / 1000).toFixed(0)}k
              </span>
            </div>
            <p className="text-base font-semibold text-zinc-100 tabular-nums">
              {metric.steps !== undefined
                ? metric.steps.toLocaleString("en-GB")
                : "—"}
            </p>
            {metric.steps !== undefined && (
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-cyan-400"
                  style={{
                    width: `${Math.min(
                      100,
                      Math.round(
                        (metric.steps /
                          Math.max(1000, metric.stepsGoal ?? 10000)) *
                          100
                      )
                    )}%`,
                  }}
                />
              </div>
            )}
          </Wrapper>
        );

      case "restingHr":
        return (
          <Wrapper key={statKey} {...wrapperProps} className={baseClass}>
            <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <span className="inline-flex items-center gap-1">
                <Heart className="h-3.5 w-3.5 text-rose-400" />
                Resting HR
              </span>
              {avgRhr7 !== undefined && (
                <span className="text-[10px] text-zinc-500 tabular-nums">
                  7d: {avgRhr7}
                </span>
              )}
            </div>
            <p className="text-base font-semibold text-zinc-100 tabular-nums">
              {metric.restingHeartRate !== undefined
                ? `${metric.restingHeartRate} bpm`
                : "—"}
            </p>
            <p className="text-[10px] text-zinc-400">
              {metric.restingHeartRate !== undefined && avgRhr7 !== undefined
                ? metric.restingHeartRate <= avgRhr7
                  ? "At or below baseline"
                  : `+${metric.restingHeartRate - avgRhr7} bpm vs 7d avg`
                : "Daily resting heart rate"}
            </p>
          </Wrapper>
        );

      case "stress": {
        const s = metric.stressAvg;
        const stressLabel =
          s === undefined
            ? "Daily strain"
            : s <= 25
              ? "Restful"
              : s <= 50
                ? "Low"
                : s <= 75
                  ? "Medium"
                  : "High";
        return (
          <Wrapper key={statKey} {...wrapperProps} className={baseClass}>
            <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <span className="inline-flex items-center gap-1">
                <Gauge className="h-3.5 w-3.5 text-amber-400" />
                Stress
              </span>
              <span className="text-[10px] text-zinc-400">{stressLabel}</span>
            </div>
            <p className="text-base font-semibold text-zinc-100 tabular-nums">
              {s !== undefined ? `${s}` : "—"}
              <span className="ml-1 text-xs font-normal text-zinc-500">
                / 100
              </span>
            </p>
            {s !== undefined && (
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                <div
                  className={`h-full rounded-full ${
                    s <= 35
                      ? "bg-emerald-400"
                      : s <= 60
                        ? "bg-amber-400"
                        : "bg-rose-400"
                  }`}
                  style={{ width: `${Math.min(100, s)}%` }}
                />
              </div>
            )}
          </Wrapper>
        );
      }

      case "sleepScore":
        return (
          <Wrapper key={statKey} {...wrapperProps} className={baseClass}>
            <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <span className="inline-flex items-center gap-1">
                <Sparkles className="h-3.5 w-3.5 text-indigo-400" />
                Sleep Quality
              </span>
              {metric.sleepSeconds && (
                <span className="text-[10px] text-zinc-400 tabular-nums">
                  {formatSleepDuration(metric.sleepSeconds)}
                </span>
              )}
            </div>
            <p className="text-base font-semibold text-zinc-100 tabular-nums">
              {metric.sleepScore !== undefined ? `${metric.sleepScore}` : "—"}
              <span className="ml-1 text-xs font-normal text-zinc-500">
                / 100
              </span>
            </p>
            <p className="text-[10px] text-zinc-400 tabular-nums">
              {metric.deepSleepSeconds || metric.remSleepSeconds
                ? `Deep ${formatSleepDuration(metric.deepSleepSeconds)} · REM ${formatSleepDuration(metric.remSleepSeconds)}`
                : "Overnight sleep score"}
            </p>
          </Wrapper>
        );

      case "recoveryCharge": {
        const net =
          metric.bodyBatteryCharged !== undefined &&
          metric.bodyBatteryDrained !== undefined
            ? metric.bodyBatteryCharged - metric.bodyBatteryDrained
            : undefined;
        return (
          <Wrapper key={statKey} {...wrapperProps} className={baseClass}>
            <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <span className="inline-flex items-center gap-1">
                <Zap className="h-3.5 w-3.5 text-cyan-400" />
                Net Battery
              </span>
              {metric.bodyBatteryMin !== undefined &&
                metric.bodyBatteryMax !== undefined && (
                  <span className="text-[10px] text-zinc-500 tabular-nums">
                    {metric.bodyBatteryMin}–{metric.bodyBatteryMax}
                  </span>
                )}
            </div>
            <p
              className={`text-base font-semibold tabular-nums ${
                net === undefined
                  ? "text-zinc-100"
                  : net >= 0
                    ? "text-emerald-300"
                    : "text-amber-300"
              }`}
            >
              {net !== undefined ? `${net >= 0 ? "+" : ""}${net}` : "—"}
            </p>
            <p className="text-[10px] text-zinc-400 tabular-nums">
              {metric.bodyBatteryCharged !== undefined
                ? `+${metric.bodyBatteryCharged} chg · -${metric.bodyBatteryDrained ?? 0} drn`
                : "Daily charge balance"}
            </p>
          </Wrapper>
        );
      }
    }
  };

  const sleepFocusInsight = useMemo(
    () => getGarminSleepFocusInsight(garminMetrics, focusSessions),
    [garminMetrics, focusSessions]
  );

  const garminLastSyncedLabel = useMemo(() => {
    if (!garmin?.lastSyncedAt) return null;
    const d = new Date(garmin.lastSyncedAt);
    if (Number.isNaN(d.getTime())) return garmin.lastSyncedAt;
    return d.toLocaleTimeString("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
    });
  }, [garmin?.lastSyncedAt]);

  const garminKeyPageUrl =
    garminRegion === "cn"
      ? "https://connect.garmin.cn/app/settings/personalApiToken"
      : "https://connect.garmin.com/app/settings/personalApiToken";

  const handleGarminConnectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!garminKeyInput.trim()) return;
    setGarminClipboardHint(null);
    const ok = await onConnectGarmin(garminKeyInput.trim(), garminRegion);
    if (ok) {
      setGarminKeyInput("");
      setShowGarminForm(false);
    }
  };

  const handlePasteAndConnectGarmin = async () => {
    setGarminClipboardHint(null);
    try {
      if (!navigator.clipboard?.readText) {
        setGarminClipboardHint("Clipboard access unavailable — paste in the box below.");
        return;
      }
      const clipText = (await navigator.clipboard.readText()).trim();
      if (!clipText) {
        setGarminClipboardHint("Clipboard is empty — copy your Garmin key first.");
        return;
      }
      setGarminKeyInput(clipText);
      const ok = await onConnectGarmin(clipText, garminRegion);
      if (ok) {
        setGarminKeyInput("");
        setShowGarminForm(false);
      }
    } catch {
      setGarminClipboardHint("Browser blocked clipboard read — tap the box below and paste.");
    }
  };

  const weeklyStats = useMemo(
    () => getWeeklyFitnessStats(activities, todayIso, goals),
    [activities, todayIso, goals]
  );

  const weekStreak = useMemo(
    () => getWeeklyGoalStreak(activities, goals.weeklyWorkoutsTarget, todayIso),
    [activities, goals.weeklyWorkoutsTarget, todayIso]
  );

  const heatmapWeeksCount = HEATMAP_RANGE_CONFIG[heatmapRange].weeks;

  const heatmapDays = useMemo(
    () => getActivityHeatmapDays(activities, todayIso, heatmapWeeksCount),
    [activities, todayIso, heatmapWeeksCount]
  );

  // Group into week columns (7 days each, Mon..Sun) for 3M / 1Y contribution grid
  const heatmapWeekColumns = useMemo(() => {
    const cols: Array<{
      days: typeof heatmapDays;
      monthLabel: string;
    }> = [];
    let lastMonth = "";
    for (let i = 0; i < heatmapDays.length; i += 7) {
      const slice = heatmapDays.slice(i, i + 7);
      const firstMonth = slice[0]?.monthShort ?? "";
      const monthLabel = firstMonth !== lastMonth ? firstMonth : "";
      lastMonth = firstMonth;
      cols.push({ days: slice, monthLabel });
    }
    return cols;
  }, [heatmapDays]);

  const heatmapTotals = useMemo(() => {
    let activeDays = 0;
    let totalMinutes = 0;
    for (const d of heatmapDays) {
      if (d.count > 0) {
        activeDays += 1;
        totalMinutes += d.minutes;
      }
    }
    return { activeDays, totalMinutes };
  }, [heatmapDays]);

  // Auto-scroll 1Y / 3M heatmap to the most recent weeks on the right
  useEffect(() => {
    if (heatmapRange !== "4w" && heatmapScrollRef.current) {
      heatmapScrollRef.current.scrollLeft =
        heatmapScrollRef.current.scrollWidth;
    }
  }, [heatmapRange]);

  const selectedDayActivities = useMemo(() => {
    if (!selectedHeatmapDate) return [];
    return activities
      .filter((a) => a.date === selectedHeatmapDate)
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
  }, [activities, selectedHeatmapDate]);

  const balance = useMemo(
    () => getMindBodyBalance(focusSessions, activities, todayIso, 4),
    [focusSessions, activities, todayIso]
  );

  const maxBalanceHours = useMemo(() => {
    let maxVal = 1;
    for (const w of balance.weeks) {
      maxVal = Math.max(maxVal, w.studyHours, w.activeHours);
    }
    return maxVal;
  }, [balance.weeks]);

  const filteredActivities = useMemo(() => {
    if (sportFilter === "all") return activities;
    return activities.filter((a) => classifySport(a.sportType) === sportFilter);
  }, [activities, sportFilter]);

  const openGoalEditor = () => {
    setDraftGoals(goals);
    setEditingGoals(true);
  };

  const handleSaveGoalsSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveGoals({
      weeklyWorkoutsTarget: Math.max(1, Math.min(21, draftGoals.weeklyWorkoutsTarget || 4)),
      weeklyMinutesTarget: Math.max(15, Math.min(2000, draftGoals.weeklyMinutesTarget || 150)),
      weeklyDistanceKmTarget: Math.max(1, Math.min(500, draftGoals.weeklyDistanceKmTarget || 15)),
      autoCompleteHomeReminders: draftGoals.autoCompleteHomeReminders,
    });
    setEditingGoals(false);
  };

  const lastSyncedLabel = useMemo(() => {
    if (!strava?.lastSyncedAt) return null;
    const d = new Date(strava.lastSyncedAt);
    if (Number.isNaN(d.getTime())) return strava.lastSyncedAt;
    return d.toLocaleTimeString("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
    });
  }, [strava?.lastSyncedAt]);

  return (
    <div className="space-y-5 pb-6">
      {/* Header */}
      <header className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-orange-400">
            Strava · Hevy · Garmin
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-zinc-50">
            Fitness
          </h1>
          <p className="mt-0.5 text-xs text-zinc-400">
            Auto-tracked workouts, recovery telemetry &amp; mind-body balance.
          </p>
        </div>

        <button
          type="button"
          onClick={openGoalEditor}
          aria-label="Edit fitness goals"
          className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/10 bg-zinc-900/90 px-3 text-xs font-semibold text-zinc-300 transition active:scale-95 hover:border-orange-400/35 hover:text-zinc-50"
        >
          <SlidersHorizontal className="h-3.5 w-3.5 text-orange-400" />
          Goals
        </button>
      </header>

      {/* Strava Connection Card */}
      <section className="rounded-2xl border border-orange-400/25 bg-gradient-to-br from-orange-500/[0.12] via-zinc-900/95 to-zinc-900/95 p-4 shadow-lg shadow-black/25">
        {isConnected ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-orange-400/30 bg-orange-500/20 text-orange-300">
                  <Activity className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-emerald-400" />
                    <p className="truncate text-sm font-semibold text-zinc-50">
                      {strava?.athleteName || "Strava Connected"}
                    </p>
                  </div>
                  <p className="text-[11px] text-zinc-400">
                    {lastSyncedLabel
                      ? `Last synced at ${lastSyncedLabel}`
                      : "Connected · ready to sync"}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onSyncStrava({ fullBackfill: false })}
                  disabled={syncing}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-orange-500 px-3 text-xs font-semibold text-white shadow-sm shadow-orange-500/25 transition active:scale-95 hover:bg-orange-400 disabled:opacity-60"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`}
                  />
                  {syncing ? "Syncing" : "Sync"}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDisconnectOpen(true)}
                  aria-label="Disconnect Strava"
                  title="Disconnect Strava"
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-zinc-950/70 text-zinc-400 transition active:scale-95 hover:border-rose-400/35 hover:text-rose-300"
                >
                  <Unlink className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5">
              <p className="text-[11px] text-zinc-400">
                {backfillProgress ||
                  "Missing older workouts? Pull your full Strava history."}
              </p>
              <button
                type="button"
                onClick={() => onSyncStrava({ fullBackfill: true })}
                disabled={syncing}
                className="shrink-0 rounded-lg border border-orange-400/30 bg-orange-500/10 px-2.5 py-1 text-[11px] font-semibold text-orange-200 transition active:scale-95 hover:bg-orange-500/20 disabled:opacity-60"
              >
                {backfillProgress ? "Backfilling..." : "Backfill All"}
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-orange-400/30 bg-orange-500/20 text-orange-300">
                <Link2 className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="text-sm font-semibold text-zinc-50">
                  Connect your Strava account
                </h2>
                <p className="mt-0.5 text-xs leading-relaxed text-zinc-400">
                  Sync runs, rides, and Hevy gym sessions automatically. One tap
                  to link — no manual logging.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onConnectStrava()}
                disabled={connecting}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-orange-500 px-3.5 text-xs font-semibold text-white shadow-sm shadow-orange-500/30 transition active:scale-95 hover:bg-orange-400 disabled:opacity-60"
              >
                <Activity className="h-3.5 w-3.5" />
                {connecting ? "Opening Strava..." : "Connect with Strava"}
              </button>

              {hasDemoData ? (
                <button
                  type="button"
                  onClick={onClearDemoActivities}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/10 bg-zinc-950/70 px-3 text-xs font-medium text-zinc-300 transition active:scale-95 hover:border-rose-400/30 hover:text-rose-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Clear Sample Data
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onLoadDemoActivities}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-orange-400/30 bg-orange-500/10 px-3 text-xs font-semibold text-orange-200 transition active:scale-95 hover:bg-orange-500/20"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Load Sample Workouts
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowSetupHelp((v) => !v)}
                className="ml-auto text-[11px] font-medium text-zinc-400 underline decoration-zinc-600 underline-offset-2 hover:text-zinc-200"
              >
                {showSetupHelp ? "Hide setup" : "API setup"}
              </button>
            </div>

            {showSetupHelp && (
              <div className="rounded-xl border border-white/10 bg-zinc-950/80 p-3 text-[11px] leading-relaxed text-zinc-400">
                <p className="font-semibold text-zinc-200">
                  Strava API Setup (.env.local / Vercel)
                </p>
                <ol className="mt-1.5 list-decimal space-y-1 pl-4">
                  <li>
                    Create an app at{" "}
                    <span className="text-orange-300">
                      strava.com/settings/api
                    </span>
                    .
                  </li>
                  <li>
                    Set <code className="text-zinc-200">STRAVA_CLIENT_ID</code>{" "}
                    and{" "}
                    <code className="text-zinc-200">STRAVA_CLIENT_SECRET</code>.
                  </li>
                  <li>
                    Optional webhooks: set{" "}
                    <code className="text-zinc-200">
                      STRAVA_WEBHOOK_VERIFY_TOKEN
                    </code>{" "}
                    pointing to{" "}
                    <code className="text-zinc-200">/api/strava/webhook</code>.
                  </li>
                </ol>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Garmin Connect Card */}
      <section className="rounded-2xl border border-cyan-400/25 bg-gradient-to-br from-cyan-500/[0.10] via-zinc-900/95 to-zinc-900/95 p-4 shadow-lg shadow-black/25">
        {isGarminConnected ? (
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-cyan-400/30 bg-cyan-500/20 text-cyan-300">
                <Watch className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  <p className="truncate text-sm font-semibold text-zinc-50">
                    Garmin Connected
                  </p>
                  {garmin?.keyHint && (
                    <span className="rounded-md border border-white/10 bg-zinc-950/70 px-1.5 py-0.5 text-[10px] font-mono text-zinc-400">
                      {garmin.keyHint}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-zinc-400">
                  {garminLastSyncedLabel
                    ? `Recovery synced at ${garminLastSyncedLabel}`
                    : "Personal API linked · ready to sync"}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onSyncGarmin()}
                disabled={garminSyncing}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-cyan-500 px-3 text-xs font-semibold text-zinc-950 shadow-sm shadow-cyan-500/25 transition active:scale-95 hover:bg-cyan-400 disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${garminSyncing ? "animate-spin" : ""}`}
                />
                {garminSyncing ? "Syncing" : "Sync"}
              </button>
              <button
                type="button"
                onClick={() => setConfirmGarminDisconnectOpen(true)}
                aria-label="Disconnect Garmin"
                title="Disconnect Garmin"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-zinc-950/70 text-zinc-400 transition active:scale-95 hover:border-rose-400/35 hover:text-rose-300"
              >
                <Unlink className="h-4 w-4" />
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-cyan-400/30 bg-cyan-500/20 text-cyan-300">
                <Watch className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="text-sm font-semibold text-zinc-50">
                  Connect Garmin Recovery
                </h2>
                <p className="mt-0.5 text-xs leading-relaxed text-zinc-400">
                  Pull Sleep, Body Battery, HRV, Resting HR, Stress &amp; Steps
                  via Garmin&apos;s official Personal API Key.
                </p>
              </div>
            </div>

            {showGarminForm ? (
              <form
                onSubmit={handleGarminConnectSubmit}
                className="space-y-3 rounded-xl border border-white/10 bg-zinc-950/75 p-3.5"
              >
                {/* 2-Step Guided Quick Connect */}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <a
                    href={garminKeyPageUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-cyan-400/35 bg-cyan-500/10 px-3 py-2 text-xs font-semibold text-cyan-200 transition active:scale-95 hover:bg-cyan-500/20"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    1. Open Garmin Key Page
                  </a>
                  <button
                    type="button"
                    onClick={handlePasteAndConnectGarmin}
                    disabled={garminConnecting}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-cyan-500 px-3 py-2 text-xs font-semibold text-zinc-950 shadow-sm shadow-cyan-500/25 transition active:scale-95 hover:bg-cyan-400 disabled:opacity-50"
                  >
                    <ClipboardPaste className="h-3.5 w-3.5" />
                    {garminConnecting
                      ? "Connecting..."
                      : "2. Paste Key & Connect"}
                  </button>
                </div>

                <p className="text-[11px] leading-relaxed text-zinc-400">
                  On Garmin, tap <span className="text-zinc-200">Create Key</span>{" "}
                  (up to 1 year), copy it, then come back and hit{" "}
                  <span className="text-cyan-300">Paste Key &amp; Connect</span>.
                </p>

                {garminClipboardHint && (
                  <p className="rounded-lg border border-amber-400/25 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200">
                    {garminClipboardHint}
                  </p>
                )}

                {/* Manual paste fallback */}
                <div className="space-y-1 pt-0.5">
                  <div className="relative">
                    <input
                      type={garminKeyVisible ? "text" : "password"}
                      value={garminKeyInput}
                      onChange={(e) => setGarminKeyInput(e.target.value)}
                      placeholder="Or paste your Garmin Personal API Key manually..."
                      autoComplete="off"
                      spellCheck={false}
                      className="w-full rounded-xl border border-white/10 bg-zinc-900 py-2 pl-3 pr-9 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-cyan-400/50 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setGarminKeyVisible((v) => !v)}
                      aria-label={
                        garminKeyVisible ? "Hide API key" : "Show API key"
                      }
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-zinc-400 hover:text-zinc-200"
                    >
                      {garminKeyVisible ? (
                        <EyeOff className="h-3.5 w-3.5" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-zinc-900 p-0.5 text-[10px] font-semibold">
                    <button
                      type="button"
                      onClick={() => setGarminRegion("global")}
                      className={`rounded-md px-2 py-1 transition ${
                        garminRegion === "global"
                          ? "bg-cyan-500 text-zinc-950"
                          : "text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      Global
                    </button>
                    <button
                      type="button"
                      onClick={() => setGarminRegion("cn")}
                      className={`rounded-md px-2 py-1 transition ${
                        garminRegion === "cn"
                          ? "bg-cyan-500 text-zinc-950"
                          : "text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      China (.cn)
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setShowGarminForm(false);
                        setGarminKeyInput("");
                        setGarminClipboardHint(null);
                      }}
                      className="rounded-xl border border-white/10 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={garminConnecting || !garminKeyInput.trim()}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/35 bg-cyan-500/20 px-3 py-1.5 text-xs font-semibold text-cyan-100 transition active:scale-95 hover:bg-cyan-500/30 disabled:opacity-40"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      {garminConnecting ? "Verifying..." : "Save & Sync"}
                    </button>
                  </div>
                </div>
              </form>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowGarminForm(true)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-cyan-500 px-3.5 text-xs font-semibold text-zinc-950 shadow-sm shadow-cyan-500/25 transition active:scale-95 hover:bg-cyan-400"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  Connect Garmin Key
                </button>

                {hasDemoGarmin ? (
                  <button
                    type="button"
                    onClick={onClearDemoGarmin}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/10 bg-zinc-950/70 px-3 text-xs font-medium text-zinc-300 transition active:scale-95 hover:border-rose-400/30 hover:text-rose-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Clear Sample
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onLoadDemoGarmin}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-cyan-400/30 bg-cyan-500/10 px-3 text-xs font-semibold text-cyan-200 transition active:scale-95 hover:bg-cyan-500/20"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Preview Recovery
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setShowGarminHelp((v) => !v)}
                  className="ml-auto text-[11px] font-medium text-zinc-400 underline decoration-zinc-600 underline-offset-2 hover:text-zinc-200"
                >
                  {showGarminHelp ? "Hide guide" : "How to get key"}
                </button>
              </div>
            )}

            {showGarminHelp && (
              <div className="rounded-xl border border-white/10 bg-zinc-950/80 p-3 text-[11px] leading-relaxed text-zinc-400">
                <p className="font-semibold text-zinc-200">
                  Garmin Personal API Key Setup
                </p>
                <ol className="mt-1.5 list-decimal space-y-1 pl-4">
                  <li>
                    Sign in to{" "}
                    <span className="text-cyan-300">connect.garmin.com</span> on
                    the web.
                  </li>
                  <li>
                    Open <span className="text-zinc-200">Account Settings</span>{" "}
                    &rarr;{" "}
                    <span className="text-zinc-200">Personal API Key</span>.
                  </li>
                  <li>
                    Generate a new key (30 days to 1 year) and copy it
                    immediately.
                  </li>
                  <li>
                    Paste it above — it is stored privately in your account and
                    used read-only to sync Sleep, Body Battery, HRV, Stress &amp;
                    Steps.
                  </li>
                </ol>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Garmin Morning Readiness & Recovery Card */}
      {latestGarmin && (
        <section className="rounded-2xl border border-white/10 bg-zinc-900/80 p-4 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                <Watch className="h-3.5 w-3.5 text-cyan-400" />
                Recovery &amp; Readiness
              </h2>
              <p className="mt-0.5 text-[11px] text-zinc-500">
                {latestGarmin.date === todayIso
                  ? "Today"
                  : formatShortDate(latestGarmin.date)}
                {latestGarmin.source === "demo" ? " · Sample data" : ""}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                  garminReadiness.tone === "emerald"
                    ? "border-emerald-400/30 bg-emerald-500/15 text-emerald-200"
                    : garminReadiness.tone === "cyan"
                      ? "border-cyan-400/30 bg-cyan-500/15 text-cyan-200"
                      : garminReadiness.tone === "amber"
                        ? "border-amber-400/30 bg-amber-500/15 text-amber-200"
                        : "border-rose-400/30 bg-rose-500/15 text-rose-200"
                }`}
              >
                {garminReadiness.label}
              </span>
              <button
                type="button"
                onClick={openGarminStatEditor}
                title="Customize 4 pinned stats"
                aria-label="Customize 4 pinned stats"
                className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[10px] font-semibold transition active:scale-95 ${
                  editingGarminStats
                    ? "border-cyan-400/40 bg-cyan-500/20 text-cyan-200"
                    : "border-white/10 bg-zinc-950/70 text-zinc-400 hover:border-cyan-400/30 hover:text-zinc-200"
                }`}
              >
                <SlidersHorizontal className="h-3 w-3" />
                Edit
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedGarminDate(latestGarmin.date);
                  setGarminDetailOpen(true);
                }}
                className="inline-flex h-7 items-center gap-0.5 rounded-lg border border-cyan-400/30 bg-cyan-500/10 px-2 text-[10px] font-semibold text-cyan-200 transition active:scale-95 hover:bg-cyan-500/20"
              >
                All
                <ChevronRight className="h-3 w-3" />
              </button>
            </div>
          </div>

          {/* Inline 4-Stat Customizer */}
          {editingGarminStats && (
            <div className="space-y-2.5 rounded-xl border border-cyan-400/25 bg-zinc-950/85 p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold text-zinc-200">
                  Pick 4 stats to pin ({draftGarminStats.length}/4)
                </p>
                <button
                  type="button"
                  onClick={() => setDraftGarminStats(DEFAULT_GARMIN_PINNED_STATS)}
                  className="text-[10px] font-medium text-zinc-400 underline underline-offset-2 hover:text-zinc-200"
                >
                  Reset default
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {ALL_GARMIN_STAT_KEYS.map((key) => {
                  const selectedIdx = draftGarminStats.indexOf(key);
                  const isSelected = selectedIdx !== -1;
                  const meta = GARMIN_STAT_LABELS[key];
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => toggleDraftGarminStat(key)}
                      className={`flex items-start justify-between gap-2 rounded-lg border px-2.5 py-2 text-left transition active:scale-[0.98] ${
                        isSelected
                          ? "border-cyan-400/45 bg-cyan-500/15 text-zinc-100"
                          : "border-white/10 bg-zinc-900/70 text-zinc-400 hover:border-white/20 hover:text-zinc-200"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-[11px] font-semibold">
                          {meta.label}
                        </p>
                        <p className="truncate text-[9px] text-zinc-400">
                          {meta.shortDesc}
                        </p>
                      </div>
                      <span
                        className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[9px] font-bold ${
                          isSelected
                            ? "bg-cyan-400 text-zinc-950"
                            : "border border-white/15 bg-zinc-950 text-zinc-600"
                        }`}
                      >
                        {isSelected ? selectedIdx + 1 : ""}
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="flex justify-end gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={() => setEditingGarminStats(false)}
                  className="rounded-lg border border-white/10 bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-zinc-300 hover:bg-zinc-800"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={draftGarminStats.length === 0}
                  onClick={() => {
                    onSaveGarminPinnedStats(draftGarminStats);
                    setEditingGarminStats(false);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-cyan-500 px-3 py-1 text-[11px] font-semibold text-zinc-950 hover:bg-cyan-400 disabled:opacity-50"
                >
                  <Check className="h-3 w-3" />
                  Save 4 Stats
                </button>
              </div>
            </div>
          )}

          {/* Customizable 2x2 Recovery Tiles (tap any tile to open full breakdown) */}
          <div className="grid grid-cols-2 gap-2.5">
            {garminPinnedStats.slice(0, 4).map((statKey) =>
              renderGarminStatTile(statKey, latestGarmin, true)
            )}
          </div>

          {/* 7-Day Sleep Trend */}
          {recentGarmin7.length >= 2 && (
            <button
              type="button"
              onClick={() => {
                setSelectedGarminDate(latestGarmin.date);
                setGarminDetailOpen(true);
              }}
              className="block w-full space-y-1.5 pt-1 text-left transition hover:opacity-95"
            >
              <div className="flex items-center justify-between text-[10px] text-zinc-500">
                <span className="font-medium uppercase tracking-wider">
                  7-Day Sleep Trend
                </span>
                <span className="inline-flex items-center gap-0.5 text-cyan-300/80">
                  Tap for full recovery stats
                  <ChevronRight className="h-3 w-3" />
                </span>
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                {recentGarmin7.map((day) => {
                  const hours = (day.sleepSeconds ?? 0) / 3600;
                  const pct = Math.min(100, Math.round((hours / 9) * 100));
                  const barColor =
                    hours >= 7.5
                      ? "bg-cyan-400"
                      : hours >= 6.5
                        ? "bg-indigo-400"
                        : "bg-amber-400/80";
                  return (
                    <div
                      key={day.date}
                      className="flex flex-col items-center gap-1"
                      title={`${formatShortDate(day.date)}: ${formatSleepDuration(day.sleepSeconds)}${
                        day.sleepScore ? ` (Score ${day.sleepScore})` : ""
                      }`}
                    >
                      <div className="flex h-12 w-full items-end rounded-md bg-zinc-950/80 p-0.5">
                        <div
                          className={`w-full rounded-sm transition-all ${barColor}`}
                          style={{ height: `${Math.max(8, pct)}%` }}
                        />
                      </div>
                      <span className="text-[9px] text-zinc-500 tabular-nums">
                        {hours > 0 ? `${hours.toFixed(1)}h` : "—"}
                      </span>
                    </div>
                  );
                })}
              </div>
            </button>
          )}

          {/* Sleep x Focus Insight */}
          {sleepFocusInsight && (
            <p className="rounded-xl border border-cyan-400/15 bg-zinc-950/60 px-3 py-2 text-[11px] leading-relaxed text-zinc-300">
              {sleepFocusInsight}
            </p>
          )}
        </section>
      )}

      {/* Inline Goal Editor */}
      {editingGoals && (
        <form
          onSubmit={handleSaveGoalsSubmit}
          className="space-y-3 rounded-2xl border border-orange-400/30 bg-zinc-900/95 p-4 shadow-xl"
        >
          <div className="flex items-center justify-between">
            <h2 className="inline-flex items-center gap-1.5 text-sm font-semibold text-zinc-100">
              <Target className="h-4 w-4 text-orange-400" />
              Weekly Fitness Goals
            </h2>
            <button
              type="button"
              onClick={() => setEditingGoals(false)}
              aria-label="Close goal editor"
              className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <label className="space-y-1">
              <span className="block text-[11px] font-medium text-zinc-400">
                Workouts / wk
              </span>
              <input
                type="number"
                min={1}
                max={21}
                value={draftGoals.weeklyWorkoutsTarget}
                onChange={(e) =>
                  setDraftGoals((prev) => ({
                    ...prev,
                    weeklyWorkoutsTarget: Number(e.target.value) || 1,
                  }))
                }
                className="w-full rounded-xl border border-white/10 bg-zinc-950 px-2.5 py-2 text-sm font-semibold text-zinc-100 focus:border-orange-400/50 focus:outline-none"
              />
            </label>

            <label className="space-y-1">
              <span className="block text-[11px] font-medium text-zinc-400">
                Active mins / wk
              </span>
              <input
                type="number"
                min={15}
                max={2000}
                step={15}
                value={draftGoals.weeklyMinutesTarget}
                onChange={(e) =>
                  setDraftGoals((prev) => ({
                    ...prev,
                    weeklyMinutesTarget: Number(e.target.value) || 15,
                  }))
                }
                className="w-full rounded-xl border border-white/10 bg-zinc-950 px-2.5 py-2 text-sm font-semibold text-zinc-100 focus:border-orange-400/50 focus:outline-none"
              />
            </label>

            <label className="space-y-1">
              <span className="block text-[11px] font-medium text-zinc-400">
                Distance km / wk
              </span>
              <input
                type="number"
                min={1}
                max={500}
                value={draftGoals.weeklyDistanceKmTarget}
                onChange={(e) =>
                  setDraftGoals((prev) => ({
                    ...prev,
                    weeklyDistanceKmTarget: Number(e.target.value) || 1,
                  }))
                }
                className="w-full rounded-xl border border-white/10 bg-zinc-950 px-2.5 py-2 text-sm font-semibold text-zinc-100 focus:border-orange-400/50 focus:outline-none"
              />
            </label>
          </div>

          <label className="flex items-start gap-2.5 rounded-xl border border-white/10 bg-zinc-950/70 p-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={draftGoals.autoCompleteHomeReminders}
              onChange={(e) =>
                setDraftGoals((prev) => ({
                  ...prev,
                  autoCompleteHomeReminders: e.target.checked,
                }))
              }
              className="mt-0.5 h-4 w-4 rounded border-white/20 bg-zinc-900 accent-orange-500"
            />
            <span className="text-xs leading-snug text-zinc-300">
              <strong className="font-semibold text-zinc-100">
                Auto-complete Home fitness reminders
              </strong>
              <span className="block text-[11px] text-zinc-400">
                Checks off matching gym/run/workout reminders due today when a
                Strava activity syncs.
              </span>
            </span>
          </label>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingGoals(false)}
              className="rounded-xl border border-white/10 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-xl bg-orange-500 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-orange-400"
            >
              <Check className="h-3.5 w-3.5" />
              Save Goals
            </button>
          </div>
        </form>
      )}

      {/* Weekly Goals & Streaks Card */}
      <section className="rounded-2xl border border-white/10 bg-zinc-900/80 p-4 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
            <Target className="h-3.5 w-3.5 text-orange-400" />
            This Week&apos;s Goals
          </h2>
          <div className="flex items-center gap-1.5">
            {weeklyStats.movedToday && (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-200">
                <Check className="h-3 w-3" />
                Moved today
              </span>
            )}
            <span className="inline-flex items-center gap-1 rounded-full border border-orange-400/30 bg-orange-500/15 px-2 py-0.5 text-[10px] font-semibold text-orange-200 tabular-nums">
              <Flame className="h-3 w-3 text-orange-400" />
              {weekStreak} wk streak
            </span>
          </div>
        </div>

        <div className="space-y-3">
          {/* Workouts Goal */}
          <div>
            <div className="flex items-baseline justify-between text-xs">
              <span className="font-medium text-zinc-300">Workouts</span>
              <span className="font-semibold text-zinc-100 tabular-nums">
                {weeklyStats.workoutsCount}{" "}
                <span className="font-normal text-zinc-500">
                  / {goals.weeklyWorkoutsTarget}
                </span>
              </span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-zinc-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-orange-500 to-amber-400 transition-all duration-500"
                style={{ width: `${weeklyStats.workoutsPct}%` }}
              />
            </div>
          </div>

          {/* Active Minutes Goal */}
          <div>
            <div className="flex items-baseline justify-between text-xs">
              <span className="font-medium text-zinc-300">Active Time</span>
              <span className="font-semibold text-zinc-100 tabular-nums">
                {weeklyStats.activeMinutes}m{" "}
                <span className="font-normal text-zinc-500">
                  / {goals.weeklyMinutesTarget}m
                </span>
              </span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-zinc-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-rose-500 to-orange-400 transition-all duration-500"
                style={{ width: `${weeklyStats.minutesPct}%` }}
              />
            </div>
          </div>

          {/* Distance Goal */}
          <div>
            <div className="flex items-baseline justify-between text-xs">
              <span className="font-medium text-zinc-300">Distance</span>
              <span className="font-semibold text-zinc-100 tabular-nums">
                {weeklyStats.distanceKm.toFixed(1)} km{" "}
                <span className="font-normal text-zinc-500">
                  / {goals.weeklyDistanceKmTarget} km
                </span>
              </span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-zinc-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-amber-500 to-yellow-400 transition-all duration-500"
                style={{ width: `${weeklyStats.distancePct}%` }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Activity Heatmap (4W / 3M / 1Y) */}
      <section className="rounded-2xl border border-white/10 bg-zinc-900/80 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              {HEATMAP_RANGE_CONFIG[heatmapRange].title}
            </h2>
            <p className="mt-0.5 text-[11px] text-zinc-500 tabular-nums">
              {heatmapTotals.activeDays} active day
              {heatmapTotals.activeDays === 1 ? "" : "s"} ·{" "}
              {formatWorkoutDuration(heatmapTotals.totalMinutes * 60)} total
            </p>
          </div>

          {/* Range Switcher */}
          <div className="inline-flex rounded-xl border border-white/10 bg-zinc-950/80 p-0.5">
            {(["4w", "3m", "1y"] as HeatmapRange[]).map((rangeKey) => {
              const active = heatmapRange === rangeKey;
              return (
                <button
                  key={rangeKey}
                  type="button"
                  onClick={() => setHeatmapRange(rangeKey)}
                  className={`rounded-lg px-2.5 py-1 text-[10px] font-semibold transition ${
                    active
                      ? "bg-orange-500 text-white shadow-sm"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {HEATMAP_RANGE_CONFIG[rangeKey].label}
                </button>
              );
            })}
          </div>
        </div>

        {heatmapRange === "4w" ? (
          <div className="grid grid-cols-7 gap-1.5 text-center">
            {["M", "T", "W", "T", "F", "S", "S"].map((d, idx) => (
              <span
                key={idx}
                className="text-[10px] font-medium text-zinc-500"
              >
                {d}
              </span>
            ))}
            {heatmapDays.map((day) => {
              const isSelected = selectedHeatmapDate === day.date;
              const bg =
                day.level === 0
                  ? "bg-zinc-800/80 hover:bg-zinc-700/80"
                  : day.level === 1
                    ? "bg-orange-500/35 border border-orange-400/25 hover:bg-orange-500/45"
                    : day.level === 2
                      ? "bg-orange-500/70 border border-orange-400/40 hover:bg-orange-500/80"
                      : "bg-orange-400 border border-orange-300/60 hover:bg-orange-300";
              return (
                <button
                  key={day.date}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() =>
                    setSelectedHeatmapDate((prev) =>
                      prev === day.date ? null : day.date
                    )
                  }
                  title={`${formatShortDate(day.date)}: ${
                    day.count > 0
                      ? `${day.count} workout${day.count === 1 ? "" : "s"} (${day.minutes}m)`
                      : "Rest day"
                  }`}
                  className={`flex h-7 items-center justify-center rounded-lg text-[10px] font-semibold tabular-nums transition active:scale-95 ${bg} ${
                    isSelected
                      ? "ring-2 ring-orange-300 ring-offset-1 ring-offset-zinc-900"
                      : day.isToday
                        ? "ring-2 ring-zinc-100/80 ring-offset-1 ring-offset-zinc-900"
                        : ""
                  } ${day.level >= 2 ? "text-zinc-950" : "text-zinc-400"}`}
                >
                  {day.count > 0 ? day.minutes : ""}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="flex gap-1.5">
            {/* Day-of-week row labels */}
            <div className="flex flex-col justify-between pt-4 pb-0.5 text-[9px] font-medium text-zinc-500">
              <span>M</span>
              <span>W</span>
              <span>F</span>
              <span>S</span>
            </div>

            {/* Scrollable week columns */}
            <div
              ref={heatmapScrollRef}
              className="flex-1 overflow-x-auto pb-1"
            >
              <div className="inline-flex gap-1">
                {heatmapWeekColumns.map((col, colIdx) => (
                  <div
                    key={col.days[0]?.date ?? colIdx}
                    className="flex flex-col gap-1"
                  >
                    <span className="h-3 text-[9px] font-medium leading-none text-zinc-500">
                      {col.monthLabel}
                    </span>
                    {col.days.map((day) => {
                      const isSelected = selectedHeatmapDate === day.date;
                      const cellSize =
                        heatmapRange === "3m" ? "h-4 w-4" : "h-3 w-3";
                      const bg = day.isFuture
                        ? "bg-zinc-900/50 border border-white/[0.04]"
                        : day.level === 0
                          ? "bg-zinc-800/85 hover:bg-zinc-700"
                          : day.level === 1
                            ? "bg-orange-500/40 hover:bg-orange-500/55"
                            : day.level === 2
                              ? "bg-orange-500/75 hover:bg-orange-500/90"
                              : "bg-orange-400 hover:bg-orange-300";
                      return (
                        <button
                          key={day.date}
                          type="button"
                          disabled={day.isFuture}
                          aria-pressed={isSelected}
                          onClick={() =>
                            setSelectedHeatmapDate((prev) =>
                              prev === day.date ? null : day.date
                            )
                          }
                          title={`${formatShortDate(day.date)}: ${
                            day.count > 0
                              ? `${day.count} workout${day.count === 1 ? "" : "s"} (${day.minutes}m)`
                              : "Rest day"
                          }`}
                          className={`${cellSize} rounded-[3px] transition active:scale-90 ${bg} ${
                            isSelected
                              ? "ring-2 ring-orange-200 ring-offset-1 ring-offset-zinc-900"
                              : day.isToday
                                ? "ring-1 ring-zinc-100"
                                : ""
                          }`}
                        />
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Legend */}
        <div className="flex items-center justify-between text-[10px] text-zinc-500">
          <span>Tap any day to inspect workouts</span>
          <div className="flex items-center gap-1">
            <span>Rest</span>
            <span className="h-2.5 w-2.5 rounded-[3px] bg-zinc-800" />
            <span className="h-2.5 w-2.5 rounded-[3px] bg-orange-500/35" />
            <span className="h-2.5 w-2.5 rounded-[3px] bg-orange-500/70" />
            <span className="h-2.5 w-2.5 rounded-[3px] bg-orange-400" />
            <span>Hard</span>
          </div>
        </div>

        {/* Selected Day Breakdown */}
        {selectedHeatmapDate && (
          <div className="space-y-2 rounded-xl border border-orange-400/25 bg-zinc-950/80 p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-zinc-100">
                {formatShortDate(selectedHeatmapDate)}
                {selectedHeatmapDate === todayIso ? " (Today)" : ""}
              </p>
              <button
                type="button"
                onClick={() => setSelectedHeatmapDate(null)}
                aria-label="Close day details"
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {selectedDayActivities.length === 0 ? (
              <p className="text-[11px] text-zinc-500">
                Rest day — no workouts logged.
              </p>
            ) : (
              <div className="space-y-2">
                {selectedDayActivities.map((act) => {
                  const cat = classifySport(act.sportType);
                  const dist = formatDistanceKm(act.distanceMeters);
                  const pace =
                    cat === "run" || cat === "walk"
                      ? formatPace(act.distanceMeters, act.movingTimeSeconds)
                      : null;
                  return (
                    <div
                      key={act.id}
                      className="flex items-start gap-2.5 rounded-xl border border-white/[0.06] bg-zinc-900/90 p-2.5"
                    >
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-orange-400/25 bg-orange-500/15 text-orange-300">
                        <SportIcon category={cat} className="h-4 w-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-xs font-semibold text-zinc-100">
                            {act.name}
                          </p>
                          <span className="shrink-0 text-[10px] font-medium text-zinc-400 tabular-nums">
                            {act.startTime}–{act.endTime}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-zinc-400 tabular-nums">
                          <span className="font-medium text-orange-300">
                            {formatWorkoutDuration(act.movingTimeSeconds)}
                          </span>
                          <span>{formatSportLabel(act.sportType)}</span>
                          {dist && <span>{dist}</span>}
                          {pace && <span>{pace}</span>}
                          {act.averageHeartrate && (
                            <span className="text-rose-300">
                              {act.averageHeartrate} bpm
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Mind + Body Balance Card */}
      <section className="rounded-2xl border border-white/10 bg-zinc-900/80 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Mind + Body Balance
          </h2>
          <div className="flex items-center gap-3 text-[10px] font-medium text-zinc-400">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-amber-400" />
              Study
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-orange-500" />
              Active
            </span>
          </div>
        </div>

        <div className="grid grid-cols-4 gap-2 pt-1">
          {balance.weeks.map((wk) => {
            const studyPct = Math.round((wk.studyHours / maxBalanceHours) * 100);
            const activePct = Math.round(
              (wk.activeHours / maxBalanceHours) * 100
            );
            return (
              <div
                key={wk.weekStartIso}
                className={`flex flex-col items-center rounded-xl border p-2 ${
                  wk.isCurrentWeek
                    ? "border-orange-400/25 bg-zinc-950/80"
                    : "border-white/[0.06] bg-zinc-950/40"
                }`}
              >
                <div className="flex h-20 w-full items-end justify-center gap-1.5">
                  <div className="flex h-full w-4 flex-col justify-end">
                    <div
                      className="w-full rounded-t-md bg-amber-400/90 transition-all"
                      style={{
                        height: `${Math.max(wk.studyHours > 0 ? 10 : 3, studyPct)}%`,
                      }}
                      title={`Study: ${wk.studyHours}h`}
                    />
                  </div>
                  <div className="flex h-full w-4 flex-col justify-end">
                    <div
                      className="w-full rounded-t-md bg-orange-500 transition-all"
                      style={{
                        height: `${Math.max(wk.activeHours > 0 ? 10 : 3, activePct)}%`,
                      }}
                      title={`Active: ${wk.activeHours}h`}
                    />
                  </div>
                </div>
                <p className="mt-2 text-[10px] font-semibold text-zinc-300">
                  {wk.label}
                </p>
                <p className="text-[9px] text-zinc-500 tabular-nums">
                  {wk.studyHours}h · {wk.activeHours}h
                </p>
              </div>
            );
          })}
        </div>

        <p className="rounded-xl border border-white/[0.06] bg-zinc-950/60 px-3 py-2 text-[11px] leading-relaxed text-zinc-300">
          {balance.insight}
        </p>
      </section>

      {/* Recent Activities */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Recent Workouts ({filteredActivities.length})
          </h2>
        </div>

        {/* Sport filter pills */}
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {(
            [
              { key: "all", label: "All" },
              { key: "run", label: "Runs" },
              { key: "gym", label: "Gym / Hevy" },
              { key: "ride", label: "Rides" },
              { key: "walk", label: "Walks" },
              { key: "other", label: "Other" },
            ] as { key: SportFilter; label: string }[]
          ).map((tab) => {
            const active = sportFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setSportFilter(tab.key)}
                className={`shrink-0 rounded-xl border px-3 py-1.5 text-xs font-semibold transition active:scale-95 ${
                  active
                    ? "border-orange-400/40 bg-orange-500/20 text-orange-200"
                    : "border-white/10 bg-zinc-900/80 text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {filteredActivities.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/10 bg-zinc-900/40 px-4 py-8 text-center">
            <Activity className="mx-auto h-7 w-7 text-zinc-600" />
            <p className="mt-2 text-sm font-medium text-zinc-300">
              No workouts yet
            </p>
            <p className="mt-1 text-xs text-zinc-500">
              Connect Strava above or load sample workouts to preview your
              activity feed, heatmap, and calendar overlay.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredActivities.slice(0, visibleCount).map((act) => {
              const cat = classifySport(act.sportType);
              const distLabel = formatDistanceKm(act.distanceMeters);
              const paceLabel =
                cat === "run" || cat === "walk"
                  ? formatPace(act.distanceMeters, act.movingTimeSeconds)
                  : null;

              return (
                <article
                  key={act.id}
                  className="rounded-2xl border border-white/10 bg-zinc-900/80 p-3.5 transition hover:border-orange-400/25"
                >
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-orange-400/25 bg-orange-500/15 text-orange-300">
                      <SportIcon category={cat} className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="truncate text-sm font-semibold text-zinc-100">
                          {act.name}
                        </h3>
                        <span className="shrink-0 rounded-md border border-white/10 bg-zinc-950/70 px-1.5 py-0.5 text-[10px] font-medium text-zinc-400">
                          {act.source === "demo"
                            ? "Sample"
                            : formatSportLabel(act.sportType)}
                        </span>
                      </div>

                      <p className="mt-0.5 text-[11px] text-zinc-400">
                        {formatShortDate(act.date)} · {act.startTime}–{act.endTime}
                      </p>

                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium text-zinc-300 tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3 text-orange-400" />
                          {formatWorkoutDuration(act.movingTimeSeconds)}
                        </span>
                        {distLabel && (
                          <span className="inline-flex items-center gap-1">
                            <Activity className="h-3 w-3 text-amber-400" />
                            {distLabel}
                          </span>
                        )}
                        {paceLabel && (
                          <span className="text-zinc-400">{paceLabel}</span>
                        )}
                        {act.totalElevationGain > 0 && (
                          <span className="inline-flex items-center gap-1 text-zinc-400">
                            <Mountain className="h-3 w-3" />
                            {Math.round(act.totalElevationGain)}m
                          </span>
                        )}
                        {act.averageHeartrate && (
                          <span className="inline-flex items-center gap-1 text-rose-300">
                            <Heart className="h-3 w-3" />
                            {act.averageHeartrate} bpm
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
            {filteredActivities.length > visibleCount && (
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + 30)}
                className="w-full rounded-xl border border-white/10 bg-zinc-900/80 py-2.5 text-xs font-semibold text-zinc-300 transition active:scale-[0.99] hover:border-orange-400/30 hover:text-zinc-100"
              >
                Show more ({filteredActivities.length - visibleCount} remaining)
              </button>
            )}
          </div>
        )}
      </section>

      {/* Garmin Full Recovery Details Modal */}
      {garminDetailOpen && detailGarminMetric && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-3 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={() => setGarminDetailOpen(false)}
        >
          <div
            className="max-h-[88vh] w-full max-w-md overflow-y-auto rounded-3xl border border-cyan-400/25 bg-zinc-900 p-4 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-cyan-400">
                  <Watch className="h-3.5 w-3.5" />
                  Garmin Recovery Details
                </p>
                <h3 className="mt-0.5 text-lg font-semibold text-zinc-50">
                  {detailGarminMetric.date === todayIso
                    ? "Today"
                    : formatShortDate(detailGarminMetric.date)}
                </h3>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setGarminDetailOpen(false);
                    setDraftGarminStats(garminPinnedStats);
                    setEditingGarminStats(true);
                  }}
                  className="inline-flex h-8 items-center gap-1 rounded-xl border border-white/10 bg-zinc-950/80 px-2.5 text-[11px] font-semibold text-zinc-300 hover:border-cyan-400/35 hover:text-cyan-200"
                >
                  <SlidersHorizontal className="h-3 w-3" />
                  Edit 4
                </button>
                <button
                  type="button"
                  onClick={() => setGarminDetailOpen(false)}
                  aria-label="Close recovery details"
                  className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-zinc-950/80 text-zinc-400 hover:text-zinc-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Day Switcher */}
            {sortedGarminDesc.length > 1 && (
              <div className="flex gap-1.5 overflow-x-auto pb-1">
                {sortedGarminDesc.slice(0, 14).map((m) => {
                  const active = m.date === detailGarminMetric.date;
                  return (
                    <button
                      key={m.date}
                      type="button"
                      onClick={() => setSelectedGarminDate(m.date)}
                      className={`shrink-0 rounded-xl border px-2.5 py-1 text-[11px] font-semibold transition ${
                        active
                          ? "border-cyan-400/45 bg-cyan-500/20 text-cyan-100"
                          : "border-white/10 bg-zinc-950/70 text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {m.date === todayIso ? "Today" : formatShortDate(m.date)}
                    </button>
                  );
                })}
              </div>
            )}

            {/* All 8 Recovery Metrics */}
            <div className="grid grid-cols-2 gap-2">
              {ALL_GARMIN_STAT_KEYS.map((statKey) =>
                renderGarminStatTile(statKey, detailGarminMetric, false)
              )}
            </div>

            {/* Sleep Stages Breakdown */}
            {detailGarminMetric.sleepSeconds &&
              detailGarminMetric.sleepSeconds > 0 &&
              (detailGarminMetric.deepSleepSeconds ||
                detailGarminMetric.remSleepSeconds ||
                detailGarminMetric.lightSleepSeconds) && (
                <div className="rounded-2xl border border-white/[0.06] bg-zinc-950/70 p-3 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-zinc-200">
                      Sleep Stages
                    </span>
                    <span className="text-[11px] text-zinc-400 tabular-nums">
                      {formatSleepDuration(detailGarminMetric.sleepSeconds)} total
                    </span>
                  </div>
                  <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-zinc-800">
                    <div
                      className="bg-indigo-500"
                      style={{
                        width: `${Math.round(
                          ((detailGarminMetric.deepSleepSeconds ?? 0) /
                            detailGarminMetric.sleepSeconds) *
                            100
                        )}%`,
                      }}
                    />
                    <div
                      className="bg-purple-400"
                      style={{
                        width: `${Math.round(
                          ((detailGarminMetric.remSleepSeconds ?? 0) /
                            detailGarminMetric.sleepSeconds) *
                            100
                        )}%`,
                      }}
                    />
                    <div
                      className="bg-sky-400/70"
                      style={{
                        width: `${Math.round(
                          ((detailGarminMetric.lightSleepSeconds ?? 0) /
                            detailGarminMetric.sleepSeconds) *
                            100
                        )}%`,
                      }}
                    />
                    <div className="flex-1 bg-rose-400/50" />
                  </div>
                  <div className="grid grid-cols-4 gap-1.5 text-center text-[10px] tabular-nums">
                    <div className="rounded-lg bg-zinc-900/80 p-1.5">
                      <p className="text-indigo-300 font-semibold">Deep</p>
                      <p className="text-zinc-200">
                        {formatSleepDuration(detailGarminMetric.deepSleepSeconds)}
                      </p>
                    </div>
                    <div className="rounded-lg bg-zinc-900/80 p-1.5">
                      <p className="text-purple-300 font-semibold">REM</p>
                      <p className="text-zinc-200">
                        {formatSleepDuration(detailGarminMetric.remSleepSeconds)}
                      </p>
                    </div>
                    <div className="rounded-lg bg-zinc-900/80 p-1.5">
                      <p className="text-sky-300 font-semibold">Light</p>
                      <p className="text-zinc-200">
                        {formatSleepDuration(detailGarminMetric.lightSleepSeconds)}
                      </p>
                    </div>
                    <div className="rounded-lg bg-zinc-900/80 p-1.5">
                      <p className="text-rose-300 font-semibold">Awake</p>
                      <p className="text-zinc-200">
                        {formatSleepDuration(detailGarminMetric.awakeSleepSeconds)}
                      </p>
                    </div>
                  </div>
                </div>
              )}

            {/* 7-Day Multi-Metric Trend */}
            {recentGarmin7.length >= 2 && (
              <div className="rounded-2xl border border-white/[0.06] bg-zinc-950/70 p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-zinc-200">
                    7-Day Trend
                  </span>
                  <div className="inline-flex rounded-lg border border-white/10 bg-zinc-900 p-0.5 text-[10px] font-semibold">
                    {(
                      [
                        { key: "sleep", label: "Sleep" },
                        { key: "bodyBattery", label: "Battery" },
                        { key: "hrv", label: "HRV" },
                        { key: "steps", label: "Steps" },
                        { key: "stress", label: "Stress" },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => setGarminTrendMetric(tab.key)}
                        className={`rounded-md px-2 py-0.5 transition ${
                          garminTrendMetric === tab.key
                            ? "bg-cyan-500 text-zinc-950"
                            : "text-zinc-400 hover:text-zinc-200"
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-7 gap-1.5">
                  {recentGarmin7.map((day) => {
                    let val = 0;
                    let pct = 8;
                    let display = "—";
                    let barColor = "bg-cyan-400";

                    if (garminTrendMetric === "sleep") {
                      val = (day.sleepSeconds ?? 0) / 3600;
                      pct = Math.min(100, Math.round((val / 9) * 100));
                      display = val > 0 ? `${val.toFixed(1)}h` : "—";
                      barColor =
                        val >= 7.5
                          ? "bg-cyan-400"
                          : val >= 6.5
                            ? "bg-indigo-400"
                            : "bg-amber-400/80";
                    } else if (garminTrendMetric === "bodyBattery") {
                      val = day.bodyBatteryMax ?? day.bodyBatteryCurrent ?? 0;
                      pct = Math.min(100, val);
                      display = val > 0 ? `${val}` : "—";
                      barColor =
                        val >= 75
                          ? "bg-emerald-400"
                          : val >= 50
                            ? "bg-cyan-400"
                            : "bg-amber-400";
                    } else if (garminTrendMetric === "hrv") {
                      val = day.hrvAvg ?? 0;
                      pct = Math.min(100, Math.round((val / 100) * 100));
                      display = val > 0 ? `${val}` : "—";
                      barColor = "bg-rose-400";
                    } else if (garminTrendMetric === "steps") {
                      val = day.steps ?? 0;
                      pct = Math.min(100, Math.round((val / 12000) * 100));
                      display = val > 0 ? `${(val / 1000).toFixed(1)}k` : "—";
                      barColor = "bg-emerald-400";
                    } else {
                      val = day.stressAvg ?? 0;
                      pct = Math.min(100, val);
                      display = val > 0 ? `${val}` : "—";
                      barColor =
                        val <= 35
                          ? "bg-emerald-400"
                          : val <= 60
                            ? "bg-amber-400"
                            : "bg-rose-400";
                    }

                    const isSelectedDay = day.date === detailGarminMetric.date;
                    return (
                      <button
                        key={day.date}
                        type="button"
                        onClick={() => setSelectedGarminDate(day.date)}
                        className="flex flex-col items-center gap-1"
                      >
                        <div
                          className={`flex h-14 w-full items-end rounded-md bg-zinc-900 p-0.5 ${
                            isSelectedDay ? "ring-1 ring-cyan-400" : ""
                          }`}
                        >
                          <div
                            className={`w-full rounded-sm transition-all ${barColor}`}
                            style={{ height: `${Math.max(8, pct)}%` }}
                          />
                        </div>
                        <span className="text-[9px] text-zinc-400 tabular-nums">
                          {display}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Disconnect Garmin Confirmation Modal */}
      {confirmGarminDisconnectOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-4 backdrop-blur-sm sm:items-center"
          onClick={() =>
            !garminDisconnecting && setConfirmGarminDisconnectOpen(false)
          }
        >
          <div
            className="w-full max-w-sm rounded-3xl border border-rose-400/30 bg-zinc-900 p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-rose-400/30 bg-rose-500/15 text-rose-300">
                <Unlink className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-semibold text-zinc-50">
                  Unlink Garmin Personal API?
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                  This removes your stored Garmin Personal API key and stops
                  syncing recovery metrics. Already-synced history stays saved.
                </p>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={garminDisconnecting}
                onClick={() => setConfirmGarminDisconnectOpen(false)}
                className="rounded-xl border border-white/10 bg-zinc-950 py-2.5 text-xs font-semibold text-zinc-300 transition active:scale-95 hover:bg-zinc-800 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={garminDisconnecting}
                onClick={async () => {
                  setGarminDisconnecting(true);
                  try {
                    await onDisconnectGarmin();
                    setConfirmGarminDisconnectOpen(false);
                  } finally {
                    setGarminDisconnecting(false);
                  }
                }}
                className="rounded-xl bg-rose-500 py-2.5 text-xs font-semibold text-white shadow-sm shadow-rose-500/25 transition active:scale-95 hover:bg-rose-400 disabled:opacity-50"
              >
                {garminDisconnecting ? "Unlinking..." : "Yes, Unlink"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Disconnect Strava Confirmation Modal */}
      {confirmDisconnectOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-4 backdrop-blur-sm sm:items-center"
          onClick={() => !disconnecting && setConfirmDisconnectOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl border border-rose-400/30 bg-zinc-900 p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-rose-400/30 bg-rose-500/15 text-rose-300">
                <Unlink className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-semibold text-zinc-50">
                  Unlink Strava account?
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                  This will disconnect{" "}
                  <span className="font-medium text-zinc-200">
                    {strava?.athleteName || "your Strava account"}
                  </span>{" "}
                  and stop syncing new workouts. Already-synced history stays
                  saved in your dashboard.
                </p>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={disconnecting}
                onClick={() => setConfirmDisconnectOpen(false)}
                className="rounded-xl border border-white/10 bg-zinc-950 py-2.5 text-xs font-semibold text-zinc-300 transition active:scale-95 hover:bg-zinc-800 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={disconnecting}
                onClick={async () => {
                  setDisconnecting(true);
                  try {
                    await onDisconnectStrava();
                    setConfirmDisconnectOpen(false);
                  } finally {
                    setDisconnecting(false);
                  }
                }}
                className="rounded-xl bg-rose-500 py-2.5 text-xs font-semibold text-white shadow-sm shadow-rose-500/25 transition active:scale-95 hover:bg-rose-400 disabled:opacity-50"
              >
                {disconnecting ? "Unlinking..." : "Yes, Unlink"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
