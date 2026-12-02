import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  writeBatch,
} from "firebase/firestore";
import { getFirestoreDb, isFirebaseConfigured } from "@/lib/firebase";
import { normalizeAttendanceStatus } from "@/lib/mergeSessions";
import type {
  AttendanceStatus,
  StoredPushSubscription,
  TimetableSession,
  UserSettingsDoc,
} from "@/types/timetable";

const DEFAULT_USER_ID = "default";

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

function getUserDocRef() {
  const db = getFirestoreDb();
  if (!db) return null;
  return doc(db, "users", DEFAULT_USER_ID);
}

function getSessionsCollectionRef() {
  const db = getFirestoreDb();
  if (!db) return null;
  return collection(db, "users", DEFAULT_USER_ID, "sessions");
}

export interface LoadedCloudState {
  connected: boolean;
  settings: Partial<UserSettingsDoc> | null;
  sessions: TimetableSession[];
}

/**
 * Loads the user's saved settings (.ics URL, push subscription) and all stored sessions
 * from Firestore.
 */
export async function loadCloudState(): Promise<LoadedCloudState> {
  if (!isFirebaseConfigured()) {
    return { connected: false, settings: null, sessions: [] };
  }

  const userRef = getUserDocRef();
  const sessionsRef = getSessionsCollectionRef();
  if (!userRef || !sessionsRef) {
    return { connected: false, settings: null, sessions: [] };
  }

  const [userSnap, sessionsSnap] = await Promise.all([
    getDoc(userRef),
    getDocs(sessionsRef),
  ]);

  const settings = userSnap.exists()
    ? (userSnap.data() as Partial<UserSettingsDoc>)
    : null;

  const sessions: TimetableSession[] = [];
  sessionsSnap.forEach((docSnap) => {
    const data = docSnap.data() as Partial<TimetableSession>;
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
      notes: data.notes ?? "",
      resourceHint: data.resourceHint,
    });
  });

  sessions.sort((a, b) =>
    (a.startIso ?? `${a.date}T${a.startTime}`).localeCompare(
      b.startIso ?? `${b.date}T${b.startTime}`
    )
  );

  return { connected: true, settings, sessions };
}

/**
 * Saves partial user settings (.ics URL, lastSyncedAt, morningNotificationsEnabled, pushSubscription).
 */
export async function saveUserSettingsToCloud(
  partial: Partial<UserSettingsDoc>
): Promise<boolean> {
  const userRef = getUserDocRef();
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
 * Saves the serialized Web Push subscription object to Firestore.
 */
export async function savePushSubscriptionToCloud(
  subscription: StoredPushSubscription | null,
  morningNotificationsEnabled: boolean
): Promise<boolean> {
  return saveUserSettingsToCloud({
    pushSubscription: subscription,
    morningNotificationsEnabled,
  });
}

/**
 * Updates a single session's attendance status (and optionally full session fields if it doesn't exist yet)
 * immediately in Firestore.
 */
export async function upsertSessionStatusInCloud(
  session: TimetableSession,
  status: AttendanceStatus
): Promise<boolean> {
  const db = getFirestoreDb();
  if (!db) return false;

  const ref = doc(
    db,
    "users",
    DEFAULT_USER_ID,
    "sessions",
    toFirestoreDocId(session.id)
  );

  await setDoc(
    ref,
    stripUndefined({
      ...session,
      status,
      updatedAt: new Date().toISOString(),
    }),
    { merge: true }
  );
  return true;
}

/**
 * Updates a single session's notes immediately in Firestore.
 */
export async function upsertSessionNotesInCloud(
  session: TimetableSession,
  notes: string
): Promise<boolean> {
  const db = getFirestoreDb();
  if (!db) return false;

  const ref = doc(
    db,
    "users",
    DEFAULT_USER_ID,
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
 * Batch-writes a full list of sessions to Firestore (chunked to stay safely under Firestore's 500-op batch limit).
 * Optionally removes stale mock documents when replacing mock data with a real ICS sync.
 */
export async function saveSessionsBatchToCloud(
  sessions: TimetableSession[],
  options: { removeIds?: string[] } = {}
): Promise<boolean> {
  const db = getFirestoreDb();
  if (!db) return false;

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
        DEFAULT_USER_ID,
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
