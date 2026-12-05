import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  setDoc,
  writeBatch,
} from "firebase/firestore";
import { getFirestoreDb, isFirebaseConfigured } from "@/lib/firebase";
import { normalizeAttendanceStatus } from "@/lib/mergeSessions";
import type {
  Assessment,
  AttendanceStatus,
  FocusSession,
  FocusTimerMode,
  GarminDailyMetrics,
  HomeReminder,
  ReminderPriority,
  StoredPushSubscription,
  StravaActivity,
  TimetableSession,
  UserSettingsDoc,
} from "@/types/timetable";

/**
 * Encodes an arbitrary session ID (which may contain slashes or colons from ICS UIDs)
 * into a safe, collision-free Firestore document ID.
 */
export function toFirestoreDocId(sessionId: string): string {
  return encodeURIComponent(sessionId).replace(/\./g, "%2E");
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): Partial<T> {
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      cleaned[key] = value;
    }
  }
  return cleaned as Partial<T>;
}

function getUserDocRef(userId: string) {
  const db = getFirestoreDb();
  if (!db || !userId) return null;
  return doc(db, "users", userId);
}

function getSessionsCollectionRef(userId: string) {
  const db = getFirestoreDb();
  if (!db || !userId) return null;
  return collection(db, "users", userId, "sessions");
}

function getAssessmentsCollectionRef(userId: string) {
  const db = getFirestoreDb();
  if (!db || !userId) return null;
  return collection(db, "users", userId, "assessments");
}

function getHomeRemindersCollectionRef(userId: string) {
  const db = getFirestoreDb();
  if (!db || !userId) return null;
  return collection(db, "users", userId, "homeReminders");
}

function getFocusSessionsCollectionRef(userId: string) {
  const db = getFirestoreDb();
  if (!db || !userId) return null;
  return collection(db, "users", userId, "focusSessions");
}

function getFitnessActivitiesCollectionRef(userId: string) {
  const db = getFirestoreDb();
  if (!db || !userId) return null;
  return collection(db, "users", userId, "fitnessActivities");
}

function getGarminDailyCollectionRef(userId: string) {
  const db = getFirestoreDb();
  if (!db || !userId) return null;
  return collection(db, "users", userId, "garminDaily");
}

function normalizeFocusMode(value: unknown): FocusTimerMode {
  if (value === "pomodoro" || value === "stopwatch" || value === "manual") {
    return value;
  }
  return "pomodoro";
}

function normalizeReminderPriority(value: unknown): ReminderPriority {
  if (value === "high" || value === "low" || value === "normal") return value;
  return "normal";
}

export interface LoadedCloudState {
  connected: boolean;
  settings: Partial<UserSettingsDoc> | null;
  sessions: TimetableSession[];
  assessments: Assessment[];
  homeReminders: HomeReminder[];
  focusSessions: FocusSession[];
  fitnessActivities: StravaActivity[];
  garminMetrics: GarminDailyMetrics[];
}

/**
 * Loads the authenticated user's saved settings (.ics URL, push subscription, Strava),
 * stored sessions, assessments, home reminders, focus sessions, and fitness activities from `users/{userId}` in Firestore.
 */
export async function loadCloudState(userId: string): Promise<LoadedCloudState> {
  if (!isFirebaseConfigured() || !userId) {
    return {
      connected: false,
      settings: null,
      sessions: [],
      assessments: [],
      homeReminders: [],
      focusSessions: [],
      fitnessActivities: [],
      garminMetrics: [],
    };
  }

  const userRef = getUserDocRef(userId);
  const sessionsRef = getSessionsCollectionRef(userId);
  const assessmentsRef = getAssessmentsCollectionRef(userId);
  const homeRemindersRef = getHomeRemindersCollectionRef(userId);
  const focusSessionsRef = getFocusSessionsCollectionRef(userId);
  const fitnessActivitiesRef = getFitnessActivitiesCollectionRef(userId);
  const garminDailyRef = getGarminDailyCollectionRef(userId);
  if (
    !userRef ||
    !sessionsRef ||
    !assessmentsRef ||
    !homeRemindersRef ||
    !focusSessionsRef ||
    !fitnessActivitiesRef ||
    !garminDailyRef
  ) {
    return {
      connected: false,
      settings: null,
      sessions: [],
      assessments: [],
      homeReminders: [],
      focusSessions: [],
      fitnessActivities: [],
      garminMetrics: [],
    };
  }

  const [
    userSnap,
    sessionsSnap,
    assessmentsSnap,
    homeRemindersSnap,
    focusSessionsSnap,
    fitnessActivitiesSnap,
    garminDailySnap,
  ] = await Promise.all([
    getDoc(userRef),
    getDocs(sessionsRef),
    getDocs(assessmentsRef),
    getDocs(homeRemindersRef),
    getDocs(focusSessionsRef),
    getDocs(fitnessActivitiesRef),
    getDocs(garminDailyRef),
  ]);

  const settings = userSnap.exists()
    ? (userSnap.data() as Partial<UserSettingsDoc>)
    : null;

  const sessions: TimetableSession[] = [];
  sessionsSnap.forEach((docSnap) => {
    const data = docSnap.data() as Partial<TimetableSession> & {
      updatedAt?: string;
    };
    if (!data.id || !data.title || !data.date) return;
    sessions.push({
      id: data.id,
      uid: data.uid,
      moduleCode: data.moduleCode ?? "GEN",
      moduleName: data.moduleName ?? "General",
      title: data.title,
      type: data.type ?? "Other",
      date: data.date,
      startTime: data.startTime ?? "09:00",
      endTime: data.endTime ?? "10:00",
      startIso: data.startIso,
      endIso: data.endIso,
      location: data.location ?? "Location TBA",
      lecturer: data.lecturer ?? "",
      description: data.description,
      isRecurring: data.isRecurring,
      source: data.source,
      status: normalizeAttendanceStatus(data.status),
      statusUpdatedAt: data.statusUpdatedAt ?? data.updatedAt,
      archivedFromCatchUp: data.archivedFromCatchUp ?? false,
      notes: data.notes ?? "",
      resourceHint: data.resourceHint,
    });
  });

  sessions.sort((a, b) =>
    (a.startIso ?? `${a.date}T${a.startTime}`).localeCompare(
      b.startIso ?? `${b.date}T${b.startTime}`
    )
  );

  const assessments: Assessment[] = [];
  assessmentsSnap.forEach((docSnap) => {
    const data = docSnap.data() as Partial<Assessment>;
    if (!data.id || !data.title || !data.dueDate) return;
    const nowIso = new Date().toISOString();
    assessments.push({
      id: data.id,
      title: data.title,
      moduleCode: data.moduleCode ?? "",
      dueDate: data.dueDate,
      dueTime: data.dueTime ?? "09:00",
      isRecurring: Boolean(data.isRecurring),
      recurrenceIntervalDays:
        typeof data.recurrenceIntervalDays === "number" &&
        data.recurrenceIntervalDays >= 1
          ? Math.round(data.recurrenceIntervalDays)
          : 7,
      notifyDaysBefore:
        typeof data.notifyDaysBefore === "number" && data.notifyDaysBefore >= 0
          ? Math.round(data.notifyDaysBefore)
          : 3,
      notificationsEnabled: data.notificationsEnabled ?? true,
      completed: Boolean(data.completed),
      completedAt: data.completedAt,
      completedCount: data.completedCount ?? 0,
      notes: data.notes ?? "",
      createdAt: data.createdAt ?? nowIso,
      updatedAt: data.updatedAt ?? nowIso,
    });
  });

  assessments.sort((a, b) =>
    `${a.dueDate}T${a.dueTime}`.localeCompare(`${b.dueDate}T${b.dueTime}`)
  );

  const homeReminders: HomeReminder[] = [];
  homeRemindersSnap.forEach((docSnap) => {
    const data = docSnap.data() as Partial<HomeReminder>;
    if (!data.id || !data.title) return;
    const nowIso = new Date().toISOString();
    homeReminders.push({
      id: data.id,
      title: data.title,
      notes: data.notes ?? "",
      dueDate: data.dueDate || undefined,
      dueTime: data.dueTime || undefined,
      category: data.category ?? "",
      priority: normalizeReminderPriority(data.priority),
      repeatIntervalDays:
        typeof data.repeatIntervalDays === "number" &&
        data.repeatIntervalDays >= 1
          ? Math.round(data.repeatIntervalDays)
          : undefined,
      notificationsEnabled: data.notificationsEnabled ?? true,
      autoCompleteOnWorkout: Boolean(data.autoCompleteOnWorkout),
      completed: Boolean(data.completed),
      completedAt: data.completedAt,
      createdAt: data.createdAt ?? nowIso,
      updatedAt: data.updatedAt ?? nowIso,
    });
  });

  const focusSessions: FocusSession[] = [];
  focusSessionsSnap.forEach((docSnap) => {
    const data = docSnap.data() as Partial<FocusSession>;
    if (!data.id || !data.date || typeof data.durationSeconds !== "number") {
      return;
    }
    const nowIso = new Date().toISOString();
    focusSessions.push({
      id: data.id,
      date: data.date,
      durationSeconds: Math.max(0, Math.round(data.durationSeconds)),
      mode: normalizeFocusMode(data.mode),
      label: data.label ?? "",
      moduleCode: data.moduleCode ?? "",
      assessmentId: data.assessmentId || undefined,
      startedAt: data.startedAt ?? data.createdAt ?? nowIso,
      completedAt: data.completedAt ?? data.createdAt ?? nowIso,
      createdAt: data.createdAt ?? nowIso,
    });
  });

  focusSessions.sort((a, b) =>
    (b.completedAt || b.date).localeCompare(a.completedAt || a.date)
  );

  const fitnessActivities: StravaActivity[] = [];
  fitnessActivitiesSnap.forEach((docSnap) => {
    const data = docSnap.data() as Partial<StravaActivity>;
    if (!data.id || !data.name || !data.date) return;
    fitnessActivities.push({
      id: data.id,
      stravaId: data.stravaId,
      name: data.name,
      sportType: data.sportType ?? "Workout",
      date: data.date,
      startTime: data.startTime ?? "08:00",
      endTime: data.endTime ?? "09:00",
      startDateIso: data.startDateIso ?? `${data.date}T${data.startTime ?? "08:00"}:00`,
      movingTimeSeconds: Math.max(0, Math.round(data.movingTimeSeconds ?? 0)),
      elapsedTimeSeconds: Math.max(
        0,
        Math.round(data.elapsedTimeSeconds ?? data.movingTimeSeconds ?? 0)
      ),
      distanceMeters: Math.max(0, Number(data.distanceMeters ?? 0)),
      totalElevationGain: Math.max(0, Number(data.totalElevationGain ?? 0)),
      averageHeartrate:
        typeof data.averageHeartrate === "number"
          ? data.averageHeartrate
          : undefined,
      calories: typeof data.calories === "number" ? data.calories : undefined,
      source: data.source === "demo" ? "demo" : "strava",
    });
  });

  fitnessActivities.sort((a, b) =>
    (b.startDateIso || `${b.date}T${b.startTime}`).localeCompare(
      a.startDateIso || `${a.date}T${a.startTime}`
    )
  );

  const garminMetrics: GarminDailyMetrics[] = [];
  garminDailySnap.forEach((docSnap) => {
    const data = docSnap.data() as Partial<GarminDailyMetrics>;
    if (!data.date) return;
    garminMetrics.push({
      date: data.date,
      sleepSeconds:
        typeof data.sleepSeconds === "number" ? data.sleepSeconds : undefined,
      sleepScore:
        typeof data.sleepScore === "number" ? data.sleepScore : undefined,
      deepSleepSeconds:
        typeof data.deepSleepSeconds === "number"
          ? data.deepSleepSeconds
          : undefined,
      lightSleepSeconds:
        typeof data.lightSleepSeconds === "number"
          ? data.lightSleepSeconds
          : undefined,
      remSleepSeconds:
        typeof data.remSleepSeconds === "number"
          ? data.remSleepSeconds
          : undefined,
      awakeSleepSeconds:
        typeof data.awakeSleepSeconds === "number"
          ? data.awakeSleepSeconds
          : undefined,
      bodyBatteryMax:
        typeof data.bodyBatteryMax === "number"
          ? data.bodyBatteryMax
          : undefined,
      bodyBatteryMin:
        typeof data.bodyBatteryMin === "number"
          ? data.bodyBatteryMin
          : undefined,
      bodyBatteryCurrent:
        typeof data.bodyBatteryCurrent === "number"
          ? data.bodyBatteryCurrent
          : undefined,
      bodyBatteryCharged:
        typeof data.bodyBatteryCharged === "number"
          ? data.bodyBatteryCharged
          : undefined,
      bodyBatteryDrained:
        typeof data.bodyBatteryDrained === "number"
          ? data.bodyBatteryDrained
          : undefined,
      hrvAvg: typeof data.hrvAvg === "number" ? data.hrvAvg : undefined,
      hrvStatus: typeof data.hrvStatus === "string" ? data.hrvStatus : undefined,
      restingHeartRate:
        typeof data.restingHeartRate === "number"
          ? data.restingHeartRate
          : undefined,
      stressAvg:
        typeof data.stressAvg === "number" ? data.stressAvg : undefined,
      steps: typeof data.steps === "number" ? data.steps : undefined,
      stepsGoal: typeof data.stepsGoal === "number" ? data.stepsGoal : undefined,
      source: data.source === "demo" ? "demo" : "garmin",
      updatedAt: data.updatedAt,
    });
  });

  garminMetrics.sort((a, b) => b.date.localeCompare(a.date));

  return {
    connected: true,
    settings,
    sessions,
    assessments,
    homeReminders,
    focusSessions,
    fitnessActivities,
    garminMetrics,
  };
}

/**
 * Saves partial user settings (.ics URL, lastSyncedAt, morningNotificationsEnabled, pushSubscription)
 * for a specific user account.
 */
export async function saveUserSettingsToCloud(
  userId: string,
  partial: Partial<UserSettingsDoc> & {
    email?: string | null;
    displayName?: string | null;
  }
): Promise<boolean> {
  const userRef = getUserDocRef(userId);
  if (!userRef) return false;

  await setDoc(
    userRef,
    stripUndefined({
      ...partial,
      updatedAt: new Date().toISOString(),
    }),
    { merge: true }
  );
  return true;
}

/**
 * Saves the serialized Web Push subscription object for a specific user account.
 */
export async function savePushSubscriptionToCloud(
  userId: string,
  subscription: StoredPushSubscription | null,
  morningNotificationsEnabled: boolean
): Promise<boolean> {
  return saveUserSettingsToCloud(userId, {
    pushSubscription: subscription,
    morningNotificationsEnabled,
  });
}

/**
 * Updates a single session's attendance status immediately in Firestore under `users/{userId}/sessions`.
 */
export async function upsertSessionStatusInCloud(
  userId: string,
  session: TimetableSession,
  status: AttendanceStatus
): Promise<boolean> {
  const db = getFirestoreDb();
  if (!db || !userId) return false;

  const ref = doc(
    db,
    "users",
    userId,
    "sessions",
    toFirestoreDocId(session.id)
  );

  const nowIso = new Date().toISOString();
  await setDoc(
    ref,
    stripUndefined({
      ...session,
      status,
      statusUpdatedAt: session.statusUpdatedAt ?? nowIso,
      archivedFromCatchUp: session.archivedFromCatchUp ?? false,
      updatedAt: nowIso,
    }),
    { merge: true }
  );
  return true;
}

/**
 * Updates a single session's notes immediately in Firestore under `users/{userId}/sessions`.
 */
export async function upsertSessionNotesInCloud(
  userId: string,
  session: TimetableSession,
  notes: string
): Promise<boolean> {
  const db = getFirestoreDb();
  if (!db || !userId) return false;

  const ref = doc(
    db,
    "users",
    userId,
    "sessions",
    toFirestoreDocId(session.id)
  );

  await setDoc(
    ref,
    stripUndefined({
      ...session,
      notes,
      updatedAt: new Date().toISOString(),
    }),
    { merge: true }
  );
  return true;
}

/**
 * Batch-writes a full list of sessions to Firestore under `users/{userId}/sessions`.
 */
export async function saveSessionsBatchToCloud(
  userId: string,
  sessions: TimetableSession[],
  options: { removeIds?: string[] } = {}
): Promise<boolean> {
  const db = getFirestoreDb();
  if (!db || !userId) return false;

  const operations: Array<
    | { kind: "set"; session: TimetableSession }
    | { kind: "delete"; id: string }
  > = [];

  for (const id of options.removeIds ?? []) {
    operations.push({ kind: "delete", id });
  }
  for (const session of sessions) {
    operations.push({ kind: "set", session });
  }

  const CHUNK_SIZE = 450;
  const nowIso = new Date().toISOString();

  for (let i = 0; i < operations.length; i += CHUNK_SIZE) {
    const chunk = operations.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);

    for (const op of chunk) {
      const ref = doc(
        db,
        "users",
        userId,
        "sessions",
        toFirestoreDocId(op.kind === "set" ? op.session.id : op.id)
      );

      if (op.kind === "delete") {
        batch.delete(ref);
      } else {
        batch.set(
          ref,
          stripUndefined({
            ...op.session,
            notes: op.session.notes ?? "",
            updatedAt: nowIso,
          }),
          { merge: true }
        );
      }
    }

    await batch.commit();
  }

  return true;
}

/**
 * Deletes every stored session under `users/{userId}/sessions` and clears the
 * saved `.ics` URL and `lastSyncedAt` metadata on `users/{userId}`.
 */
export async function wipeAccountTimetableInCloud(
  userId: string
): Promise<boolean> {
  const db = getFirestoreDb();
  const userRef = getUserDocRef(userId);
  const sessionsRef = getSessionsCollectionRef(userId);
  if (!db || !userRef || !sessionsRef) return false;

  const snapshot = await getDocs(sessionsRef);
  const docs = snapshot.docs;
  const CHUNK_SIZE = 450;

  for (let i = 0; i < docs.length; i += CHUNK_SIZE) {
    const chunk = docs.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const docSnap of chunk) {
      batch.delete(docSnap.ref);
    }
    await batch.commit();
  }

  await setDoc(
    userRef,
    {
      icsUrl: "",
      lastSyncedAt: null,
      updatedAt: new Date().toISOString(),
    },
    { merge: true }
  );

  return true;
}

/**
 * Creates or updates a single assessment under `users/{userId}/assessments`.
 */
export async function upsertAssessmentInCloud(
  userId: string,
  assessment: Assessment
): Promise<boolean> {
  const db = getFirestoreDb();
  if (!db || !userId) return false;

  const ref = doc(
    db,
    "users",
    userId,
    "assessments",
    toFirestoreDocId(assessment.id)
  );

  await setDoc(
    ref,
    stripUndefined({
      ...assessment,
      updatedAt: new Date().toISOString(),
    }),
    { merge: true }
  );
  return true;
}

/**
 * Deletes a single assessment from `users/{userId}/assessments`.
 */
export async function deleteAssessmentInCloud(
  userId: string,
  assessmentId: string
): Promise<boolean> {
  const db = getFirestoreDb();
  if (!db || !userId) return false;

  const ref = doc(
    db,
    "users",
    userId,
    "assessments",
    toFirestoreDocId(assessmentId)
  );

  await deleteDoc(ref);
  return true;
}

/**
 * Creates or updates a single Home reminder under `users/{userId}/homeReminders`.
 */
export async function upsertHomeReminderInCloud(
  userId: string,
  reminder: HomeReminder
): Promise<boolean> {
  const db = getFirestoreDb();
  if (!db || !userId) return false;

  const ref = doc(
    db,
    "users",
    userId,
    "homeReminders",
    toFirestoreDocId(reminder.id)
  );

  await setDoc(
    ref,
    stripUndefined({
      ...reminder,
      updatedAt: new Date().toISOString(),
    }),
    { merge: true }
  );
  return true;
}

/**
 * Deletes a single Home reminder from `users/{userId}/homeReminders`.
 */
export async function deleteHomeReminderInCloud(
  userId: string,
  reminderId: string
): Promise<boolean> {
  const db = getFirestoreDb();
  if (!db || !userId) return false;

  const ref = doc(
    db,
    "users",
    userId,
    "homeReminders",
    toFirestoreDocId(reminderId)
  );

  await deleteDoc(ref);
  return true;
}

/**
 * Deletes multiple Home reminders from `users/{userId}/homeReminders` in batches.
 */
export async function deleteHomeRemindersBatchInCloud(
  userId: string,
  reminderIds: string[]
): Promise<boolean> {
  const db = getFirestoreDb();
  if (!db || !userId || reminderIds.length === 0) return false;

  const CHUNK_SIZE = 450;
  for (let i = 0; i < reminderIds.length; i += CHUNK_SIZE) {
    const chunk = reminderIds.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const id of chunk) {
      const ref = doc(
        db,
        "users",
        userId,
        "homeReminders",
        toFirestoreDocId(id)
      );
      batch.delete(ref);
    }
    await batch.commit();
  }

  return true;
}

/**
 * Creates or updates a single focus study session under `users/{userId}/focusSessions`.
 */
export async function upsertFocusSessionInCloud(
  userId: string,
  session: FocusSession
): Promise<boolean> {
  const db = getFirestoreDb();
  if (!db || !userId) return false;

  const ref = doc(
    db,
    "users",
    userId,
    "focusSessions",
    toFirestoreDocId(session.id)
  );

  await setDoc(
    ref,
    stripUndefined({
      ...session,
      updatedAt: new Date().toISOString(),
    }),
    { merge: true }
  );
  return true;
}

/**
 * Deletes a single focus study session from `users/{userId}/focusSessions`.
 */
export async function deleteFocusSessionInCloud(
  userId: string,
  sessionId: string
): Promise<boolean> {
  const db = getFirestoreDb();
  if (!db || !userId) return false;

  const ref = doc(
    db,
    "users",
    userId,
    "focusSessions",
    toFirestoreDocId(sessionId)
  );

  await deleteDoc(ref);
  return true;
}

/**
 * Batch-writes fitness activities (e.g. demo or synced) to `users/{userId}/fitnessActivities`.
 */
export async function saveFitnessActivitiesBatchToCloud(
  userId: string,
  activities: StravaActivity[],
  options: { removeIds?: string[] } = {}
): Promise<boolean> {
  const db = getFirestoreDb();
  if (!db || !userId) return false;

  const ops: Array<
    | { kind: "set"; activity: StravaActivity }
    | { kind: "delete"; id: string }
  > = [];

  for (const id of options.removeIds ?? []) {
    ops.push({ kind: "delete", id });
  }
  for (const activity of activities) {
    ops.push({ kind: "set", activity });
  }

  const CHUNK_SIZE = 450;
  const nowIso = new Date().toISOString();

  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const chunk = ops.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const op of chunk) {
      const ref = doc(
        db,
        "users",
        userId,
        "fitnessActivities",
        toFirestoreDocId(op.kind === "set" ? op.activity.id : op.id)
      );
      if (op.kind === "delete") {
        batch.delete(ref);
      } else {
        batch.set(
          ref,
          stripUndefined({
            ...op.activity,
            updatedAt: nowIso,
          }),
          { merge: true }
        );
      }
    }
    await batch.commit();
  }

  return true;
}

/**
 * Batch-writes Garmin daily wellness metrics to `users/{userId}/garminDaily`.
 */
export async function saveGarminMetricsBatchToCloud(
  userId: string,
  metrics: GarminDailyMetrics[],
  options: { removeDates?: string[] } = {}
): Promise<boolean> {
  const db = getFirestoreDb();
  if (!db || !userId) return false;

  const ops: Array<
    | { kind: "set"; metric: GarminDailyMetrics }
    | { kind: "delete"; date: string }
  > = [];

  for (const date of options.removeDates ?? []) {
    ops.push({ kind: "delete", date });
  }
  for (const metric of metrics) {
    ops.push({ kind: "set", metric });
  }

  const CHUNK_SIZE = 450;
  const nowIso = new Date().toISOString();

  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const chunk = ops.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const op of chunk) {
      const ref = doc(
        db,
        "users",
        userId,
        "garminDaily",
        toFirestoreDocId(op.kind === "set" ? op.metric.date : op.date)
      );
      if (op.kind === "delete") {
        batch.delete(ref);
      } else {
        batch.set(
          ref,
          stripUndefined({
            ...op.metric,
            updatedAt: nowIso,
          }),
          { merge: true }
        );
      }
    }
    await batch.commit();
  }

  return true;
}
