import type { AppModuleKey } from "@/types/timetable";

export type ActiveWorkspaceModule = Exclude<AppModuleKey, "hub">;

export interface AppModuleDefinition {
  key: ActiveWorkspaceModule;
  name: string;
  tagline: string;
  description: string;
  accent: "indigo" | "emerald" | "amber" | "orange";
}

/**
 * Central registry of workspace modules displayed on the Main Screen (Hub).
 * Add new entries here to expand ProductivityDaily with additional modules.
 */
export const APP_MODULES: AppModuleDefinition[] = [
  {
    key: "university",
    name: "University",
    tagline: "Timetable · Assessments · Catch-Up",
    description:
      "Track lectures, calendar sync, live test countdowns, catch-up queue, and attendance stats.",
    accent: "indigo",
  },
  {
    key: "focus",
    name: "Study & Focus",
    tagline: "Pomodoro · Stopwatch · Study Totals",
    description:
      "Run focused study sessions linked to your modules and track total time studied this month, year, and all time.",
    accent: "amber",
  },
  {
    key: "home",
    name: "Home",
    tagline: "Reminders · Daily Tasks",
    description:
      "Stay on top of personal reminders, chores, bills, and repeating home tasks with daily alerts.",
    accent: "emerald",
  },
  {
    key: "fitness",
    name: "Fitness",
    tagline: "Strava Sync · Goals · Balance",
    description:
      "Auto-sync Strava & Hevy workouts, track weekly goals and streaks, and balance training with study.",
    accent: "orange",
  },
];

export function isWorkspaceModuleKey(
  value: string | null | undefined
): value is ActiveWorkspaceModule {
  return APP_MODULES.some((mod) => mod.key === value);
}
