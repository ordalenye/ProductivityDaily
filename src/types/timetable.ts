export type SessionType = "Lecture" | "Tutorial" | "Workshop" | "Lab" | "Other";

export type AttendanceStatus =
  | "unmarked"
  | "attended"
  | "missed"
  | "caught_up"
  | "binned";

export type TabKey = "today" | "calendar" | "catch-up" | "stats" | "settings";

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

export interface UserSettingsDoc {
  icsUrl: string;
  lastSyncedAt: string | null;
  morningNotificationsEnabled: boolean;
  pushSubscription: StoredPushSubscription | null;
  updatedAt: string;
}

export interface SyncCalendarResponse {
  syncedCount: number;
  singleCount: number;
  recurringCount: number;
  syncedAt: string;
  events: TimetableSession[];
}
