export type SessionType = "Lecture" | "Tutorial" | "Workshop" | "Lab" | "Other";

export type AttendanceStatus =
  | "unmarked"
  | "attended"
  | "missed"
  | "caught_up"
  | "binned";

export type AppModuleKey = "hub" | "university" | "home" | "focus" | "fitness";

export type TabKey =
  | "today"
  | "calendar"
  | "assessments"
  | "catch-up"
  | "stats"
  | "settings";

export type CountdownUnit = "days-hours" | "hours" | "minutes" | "seconds";

export type ReminderPriority = "low" | "normal" | "high";

export type FocusTimerMode = "pomodoro" | "stopwatch" | "manual";

export interface FocusSession {
  id: string;
  /** Local YYYY-MM-DD date when the session was studied/logged */
  date: string;
  /** Total studied duration in whole seconds */
  durationSeconds: number;
  mode: FocusTimerMode;
  /** Optional topic or task label */
  label?: string;
  /** Optional linked University module code (e.g. CS101) */
  moduleCode?: string;
  /** Optional linked Assessment ID */
  assessmentId?: string;
  startedAt: string;
  completedAt: string;
  createdAt: string;
}

export interface HomeReminder {
  id: string;
  title: string;
  notes?: string;
  /** Optional YYYY-MM-DD due date in local time */
  dueDate?: string;
  /** Optional 24h HH:MM format */
  dueTime?: string;
  /** Optional category label (e.g. Chores, Errands, Bills, Personal) */
  category?: string;
  priority: ReminderPriority;
  /** Optional days between recurring reminders (0 or undefined = one-time) */
  repeatIntervalDays?: number;
  /** Whether daily push notifications should include this reminder when due/overdue */
  notificationsEnabled: boolean;
  /** When true, automatically mark done if a Strava workout is logged that day */
  autoCompleteOnWorkout?: boolean;
  completed: boolean;
  completedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Assessment {
  id: string;
  title: string;
  moduleCode?: string;
  /** YYYY-MM-DD in local time */
  dueDate: string;
  /** 24h HH:MM format */
  dueTime: string;
  isRecurring: boolean;
  /** Number of days between recurring assessments (e.g. 7 for weekly) */
  recurrenceIntervalDays: number;
  /** Number of days before dueDate to start sending daily notifications */
  notifyDaysBefore: number;
  /** Whether daily notifications are enabled for this assessment */
  notificationsEnabled: boolean;
  /** True once marked done (for non-recurring assessments) */
  completed: boolean;
  /** ISO timestamp when last marked done */
  completedAt?: string;
  /** Number of cycles completed (useful for recurring assessments) */
  completedCount?: number;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TimetableSession {
  id: string;
  /** Original iCalendar UID for deterministic re-sync matching */
  uid?: string;
  moduleCode: string;
  moduleName: string;
  title: string;
  type: SessionType;
  /** YYYY-MM-DD in local time */
  date: string;
  /** 24h HH:MM format */
  startTime: string;
  /** 24h HH:MM format */
  endTime: string;
  /** Full ISO timestamps for accurate sorting & recurrence keys */
  startIso?: string;
  endIso?: string;
  location: string;
  lecturer: string;
  description?: string;
  isRecurring?: boolean;
  source?: "mock" | "ics";
  status: AttendanceStatus;
  /** ISO timestamp when status was last changed (used for 3-day auto-clear in Catch-Up) */
  statusUpdatedAt?: string;
  /** True once cleared or auto-expired from the Catch-Up Completed/Binned lists */
  archivedFromCatchUp?: boolean;
  /** User-authored notes for this session or catch-up item */
  notes?: string;
  /** Optional hint for lecture capture / slides in Catch-Up queue */
  resourceHint?: string;
}

export interface StoredPushSubscription {
  endpoint: string;
  expirationTime?: number | null;
  keys?: {
    p256dh?: string;
    auth?: string;
  };
}

export interface StravaActivity {
  id: string;
  stravaId?: number;
  name: string;
  sportType: string;
  /** Local YYYY-MM-DD date of the workout */
  date: string;
  /** Local 24h HH:MM start time */
  startTime: string;
  /** Local 24h HH:MM end time */
  endTime: string;
  startDateIso: string;
  movingTimeSeconds: number;
  elapsedTimeSeconds: number;
  distanceMeters: number;
  totalElevationGain: number;
  averageHeartrate?: number;
  calories?: number;
  source: "strava" | "demo";
}

export interface FitnessGoals {
  weeklyWorkoutsTarget: number;
  weeklyMinutesTarget: number;
  weeklyDistanceKmTarget: number;
  autoCompleteHomeReminders: boolean;
}

export interface StravaConnectionPublic {
  connected: boolean;
  athleteId?: number;
  athleteName?: string;
  athleteAvatar?: string;
  connectedAt?: string;
  lastSyncedAt?: string | null;
}

export type GarminRegion = "global" | "cn";

export type GarminStatKey =
  | "sleep"
  | "bodyBattery"
  | "hrv"
  | "steps"
  | "restingHr"
  | "stress"
  | "sleepScore"
  | "recoveryCharge";

export interface GarminConnectionPublic {
  connected: boolean;
  region?: GarminRegion;
  /** Masked tail of the Personal API key, e.g. "••••4f9a" */
  keyHint?: string;
  connectedAt?: string;
  lastSyncedAt?: string | null;
}

export interface GarminDailyMetrics {
  /** Local YYYY-MM-DD calendar date */
  date: string;
  /** Total sleep duration in seconds */
  sleepSeconds?: number;
  /** Garmin 0–100 overall sleep score */
  sleepScore?: number;
  deepSleepSeconds?: number;
  lightSleepSeconds?: number;
  remSleepSeconds?: number;
  awakeSleepSeconds?: number;
  /** Peak Body Battery for the day (0–100) */
  bodyBatteryMax?: number;
  /** Lowest Body Battery for the day (0–100) */
  bodyBatteryMin?: number;
  /** Most recent / end-of-day Body Battery value (0–100) */
  bodyBatteryCurrent?: number;
  bodyBatteryCharged?: number;
  bodyBatteryDrained?: number;
  /** Overnight HRV average in ms */
  hrvAvg?: number;
  /** Garmin HRV status label (e.g. BALANCED, UNBALANCED, LOW) */
  hrvStatus?: string;
  /** Resting heart rate in bpm */
  restingHeartRate?: number;
  /** Average daily stress level (0–100) */
  stressAvg?: number;
  /** Total daily steps */
  steps?: number;
  /** Daily step goal */
  stepsGoal?: number;
  source: "garmin" | "demo";
  updatedAt?: string;
}

export interface UserSettingsDoc {
  icsUrl: string;
  lastSyncedAt: string | null;
  morningNotificationsEnabled: boolean;
  pushSubscription: StoredPushSubscription | null;
  assessmentCountdownUnit?: CountdownUnit;
  fitnessGoals?: FitnessGoals;
  strava?: StravaConnectionPublic;
  garmin?: GarminConnectionPublic;
  garminPinnedStats?: GarminStatKey[];
  updatedAt: string;
}

export interface SyncCalendarResponse {
  syncedCount: number;
  singleCount: number;
  recurringCount: number;
  syncedAt: string;
  events: TimetableSession[];
}
