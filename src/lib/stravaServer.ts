import crypto from "crypto";
import type {
  StravaActivity,
  StravaConnectionPublic,
} from "@/types/timetable";

async function loadAdminFirestore() {
  const mod = await import("@/lib/firebaseAdmin");
  return mod.getAdminFirestore();
}

/**
 * Verifies a Firebase ID token from the Authorization header.
 * Uses Firebase Admin when available, and falls back to Firebase Auth REST lookup
 * so OAuth initiation never fails due to Admin SDK bundling issues.
 */
export async function verifyUserIdFromRequest(
  request: Request
): Promise<string | null> {
  const authHeader = request.headers.get("authorization") || "";
  if (!authHeader.startsWith("Bearer ")) return null;
  const idToken = authHeader.slice(7).trim();
  if (!idToken) return null;

  try {
    const mod = await import("@/lib/firebaseAdmin");
    const uid = await mod.verifyRequestUserId(request);
    if (uid) return uid;
  } catch {
    // Fall through to Firebase Auth REST verification
  }

  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY?.trim();
  if (!apiKey) return null;

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(
        apiKey
      )}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
        cache: "no-store",
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      users?: Array<{ localId?: string }>;
    };
    return data.users?.[0]?.localId ?? null;
  } catch {
    return null;
  }
}

function toFirestoreDocId(id: string): string {
  return encodeURIComponent(id).replace(/\./g, "%2E");
}

const STRAVA_TOKEN_URL = "https://www.strava.com/oauth/token";
const STRAVA_API_BASE = "https://www.strava.com/api/v3";

export interface StoredStravaTokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: number; // Unix seconds
  athleteId: number;
  athleteName?: string;
  athleteAvatar?: string;
  updatedAt: string;
}

export function isStravaConfigured(): boolean {
  return Boolean(
    process.env.STRAVA_CLIENT_ID?.trim() &&
      process.env.STRAVA_CLIENT_SECRET?.trim()
  );
}

export function getAppBaseUrl(request: Request): string {
  const envUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (envUrl) {
    return envUrl.replace(/\/+$/, "");
  }
  const url = new URL(request.url);
  return `${url.protocol}//${url.host}`;
}

export function createStravaOAuthState(userId: string): string {
  const secret = process.env.STRAVA_CLIENT_SECRET || "dev-fallback-secret";
  const payload = JSON.stringify({
    uid: userId,
    ts: Date.now(),
    nonce: crypto.randomBytes(8).toString("hex"),
  });
  const encoded = Buffer.from(payload, "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", secret)
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyStravaOAuthState(state: string): string | null {
  const secret = process.env.STRAVA_CLIENT_SECRET || "dev-fallback-secret";
  const parts = state.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = crypto
    .createHmac("sha256", secret)
    .update(encoded)
    .digest("base64url");

  try {
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length) return null;
    if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;

    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as { uid?: string; ts?: number };
    if (!parsed.uid || typeof parsed.ts !== "number") return null;
    // Valid for 15 minutes
    if (Date.now() - parsed.ts > 15 * 60 * 1000) return null;
    return parsed.uid;
  } catch {
    return null;
  }
}

interface StravaTokenResponse {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  athlete?: {
    id: number;
    firstname?: string;
    lastname?: string;
    profile_medium?: string;
    profile?: string;
  };
}

export async function exchangeStravaAuthCode(
  code: string
): Promise<StravaTokenResponse> {
  const clientId = process.env.STRAVA_CLIENT_ID?.trim();
  const clientSecret = process.env.STRAVA_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new Error("STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET are not set.");
  }

  const res = await fetch(STRAVA_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: clientId,
      client_secret: clientSecret,
      code,
      grant_type: "authorization_code",
    }),
    cache: "no-store",
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Strava token exchange failed (${res.status}): ${text}`);
  }

  return (await res.json()) as StravaTokenResponse;
}

async function refreshStravaAccessToken(
  refreshToken: string
): Promise<StravaTokenResponse> {
  const clientId = process.env.STRAVA_CLIENT_ID?.trim();
  const clientSecret = process.env.STRAVA_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new Error("STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET are not set.");
  }

  const res = await fetch(STRAVA_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
    cache: "no-store",
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Strava token refresh failed (${res.status}): ${text}`);
  }

  return (await res.json()) as StravaTokenResponse;
}

export async function saveStravaConnectionForUser(
  userId: string,
  tokenRes: StravaTokenResponse
): Promise<StravaConnectionPublic> {
  const db = await loadAdminFirestore();
  if (!db) {
    throw new Error("Firebase Admin is not configured on the server.");
  }

  const nowIso = new Date().toISOString();
  const athlete = tokenRes.athlete;
  const athleteId = athlete?.id ?? 0;
  const athleteName = athlete
    ? [athlete.firstname, athlete.lastname].filter(Boolean).join(" ").trim() ||
      "Strava Athlete"
    : "Strava Athlete";
  const athleteAvatar = athlete?.profile_medium || athlete?.profile || undefined;

  const storedTokens: StoredStravaTokens = {
    accessToken: tokenRes.access_token,
    refreshToken: tokenRes.refresh_token,
    expiresAt: tokenRes.expires_at,
    athleteId,
    athleteName,
    athleteAvatar,
    updatedAt: nowIso,
  };

  const publicInfo: StravaConnectionPublic = {
    connected: true,
    athleteId,
    athleteName,
    athleteAvatar,
    connectedAt: nowIso,
    lastSyncedAt: null,
  };

  const writes: Promise<unknown>[] = [
    db
      .collection("users")
      .doc(userId)
      .collection("integrations")
      .doc("strava")
      .set(storedTokens, { merge: true }),
    db
      .collection("users")
      .doc(userId)
      .set({ strava: publicInfo, updatedAt: nowIso }, { merge: true }),
  ];

  if (athleteId > 0) {
    writes.push(
      db
        .collection("stravaAthletes")
        .doc(String(athleteId))
        .set({ userId, athleteId, updatedAt: nowIso }, { merge: true })
    );
  }

  await Promise.all(writes);
  return publicInfo;
}

export async function getValidStravaAccessToken(
  userId: string
): Promise<string | null> {
  const db = await loadAdminFirestore();
  if (!db) return null;

  const ref = db
    .collection("users")
    .doc(userId)
    .collection("integrations")
    .doc("strava");
  const snap = await ref.get();
  if (!snap.exists) return null;

  const data = snap.data() as Partial<StoredStravaTokens>;
  if (!data.accessToken || !data.refreshToken || !data.expiresAt) {
    return null;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (data.expiresAt > nowSec + 300) {
    return data.accessToken;
  }

  // Token expired or expiring within 5 minutes -> refresh
  const refreshed = await refreshStravaAccessToken(data.refreshToken);
  await ref.set(
    {
      accessToken: refreshed.access_token,
      refreshToken: refreshed.refresh_token,
      expiresAt: refreshed.expires_at,
      updatedAt: new Date().toISOString(),
    },
    { merge: true }
  );

  return refreshed.access_token;
}

interface RawStravaApiActivity {
  id: number;
  name?: string;
  sport_type?: string;
  type?: string;
  start_date?: string;
  start_date_local?: string;
  moving_time?: number;
  elapsed_time?: number;
  distance?: number;
  total_elevation_gain?: number;
  average_heartrate?: number;
  calories?: number;
}

export function mapStravaApiActivity(raw: RawStravaApiActivity): StravaActivity {
  // start_date_local is ISO-like in athlete's local time, e.g. "2026-12-04T07:30:00Z"
  const localIso = (raw.start_date_local || raw.start_date || new Date().toISOString()).replace(
    /Z$/i,
    ""
  );
  const datePart = localIso.slice(0, 10);
  const timePart = localIso.slice(11, 16) || "08:00";

  const movingTimeSeconds = Math.max(0, Math.round(raw.moving_time ?? 0));
  const elapsedTimeSeconds = Math.max(
    movingTimeSeconds,
    Math.round(raw.elapsed_time ?? movingTimeSeconds)
  );

  const [hStr, mStr] = timePart.split(":");
  const startMin = (Number(hStr) || 0) * 60 + (Number(mStr) || 0);
  const durationMin = Math.max(15, Math.round(elapsedTimeSeconds / 60));
  const endMin = Math.min(23 * 60 + 55, startMin + durationMin);
  const endTime = `${String(Math.floor(endMin / 60)).padStart(2, "0")}:${String(
    endMin % 60
  ).padStart(2, "0")}`;

  return {
    id: `strava-${raw.id}`,
    stravaId: raw.id,
    name: raw.name?.trim() || raw.sport_type || raw.type || "Workout",
    sportType: raw.sport_type || raw.type || "Workout",
    date: datePart,
    startTime: timePart,
    endTime,
    startDateIso: localIso,
    movingTimeSeconds,
    elapsedTimeSeconds,
    distanceMeters: Math.max(0, Number(raw.distance ?? 0)),
    totalElevationGain: Math.max(0, Number(raw.total_elevation_gain ?? 0)),
    averageHeartrate:
      typeof raw.average_heartrate === "number"
        ? Math.round(raw.average_heartrate)
        : undefined,
    calories:
      typeof raw.calories === "number" ? Math.round(raw.calories) : undefined,
    source: "strava",
  };
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): Partial<T> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out as Partial<T>;
}

/**
 * Fetches a single page of activities from Strava and upserts them into Firestore.
 * Designed for fast, timeout-proof client-driven backfills (100 activities per page).
 */
export async function syncStravaActivitiesPageForUser(
  userId: string,
  options: { page: number; perPage?: number; daysBack?: number }
): Promise<{
  fetchedActivities: StravaActivity[];
  fetchedCount: number;
  hasMore: boolean;
  page: number;
  lastSyncedAt: string;
}> {
  const db = await loadAdminFirestore();
  if (!db) {
    throw new Error("Firebase Admin is not configured on the server.");
  }

  const accessToken = await getValidStravaAccessToken(userId);
  if (!accessToken) {
    throw new Error("Strava account is not connected.");
  }

  const page = Math.max(1, Math.round(options.page || 1));
  const perPage = Math.max(1, Math.min(200, Math.round(options.perPage ?? 100)));

  const query = new URLSearchParams({
    per_page: String(perPage),
    page: String(page),
  });
  if (typeof options.daysBack === "number" && options.daysBack > 0) {
    const afterUnix =
      Math.floor(Date.now() / 1000) - options.daysBack * 24 * 60 * 60;
    query.set("after", String(afterUnix));
  }

  const res = await fetch(
    `${STRAVA_API_BASE}/athlete/activities?${query.toString()}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    }
  );

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Strava activities fetch failed (${res.status}): ${text}`);
  }

  const rawList = (await res.json()) as RawStravaApiActivity[];
  const fetchedActivities = (Array.isArray(rawList) ? rawList : []).map(
    mapStravaApiActivity
  );

  const nowIso = new Date().toISOString();
  const colRef = db
    .collection("users")
    .doc(userId)
    .collection("fitnessActivities");

  if (fetchedActivities.length > 0) {
    const batch = db.batch();
    for (const act of fetchedActivities) {
      batch.set(
        colRef.doc(toFirestoreDocId(act.id)),
        stripUndefined({ ...act, updatedAt: nowIso }),
        { merge: true }
      );
    }
    await batch.commit();
  }

  await db
    .collection("users")
    .doc(userId)
    .set(
      {
        strava: { lastSyncedAt: nowIso },
        updatedAt: nowIso,
      },
      { merge: true }
    );

  return {
    fetchedActivities,
    fetchedCount: fetchedActivities.length,
    hasMore: fetchedActivities.length >= perPage,
    page,
    lastSyncedAt: nowIso,
  };
}

/**
 * Fetches activities from Strava and persists them to Firestore.
 * When `fullBackfill` is true, paginates through the athlete's full history (up to 2,000 activities).
 */
export async function syncStravaActivitiesForUser(
  userId: string,
  options: { fullBackfill?: boolean; daysBack?: number; maxPages?: number } = {}
): Promise<{ activities: StravaActivity[]; lastSyncedAt: string }> {
  const db = await loadAdminFirestore();
  if (!db) {
    throw new Error("Firebase Admin is not configured on the server.");
  }

  const accessToken = await getValidStravaAccessToken(userId);
  if (!accessToken) {
    throw new Error("Strava account is not connected.");
  }

  const fullBackfill = Boolean(options.fullBackfill);
  const daysBack = options.daysBack ?? 60;
  const maxPages = fullBackfill ? (options.maxPages ?? 10) : 1;
  const perPage = fullBackfill ? 200 : 100;
  const afterUnix = fullBackfill
    ? null
    : Math.floor(Date.now() / 1000) - daysBack * 24 * 60 * 60;

  const allRaw: RawStravaApiActivity[] = [];

  for (let page = 1; page <= maxPages; page++) {
    const query = new URLSearchParams({
      per_page: String(perPage),
      page: String(page),
    });
    if (afterUnix !== null) {
      query.set("after", String(afterUnix));
    }

    const res = await fetch(
      `${STRAVA_API_BASE}/athlete/activities?${query.toString()}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
        cache: "no-store",
      }
    );

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`Strava activities fetch failed (${res.status}): ${text}`);
    }

    const pageItems = (await res.json()) as RawStravaApiActivity[];
    if (!Array.isArray(pageItems) || pageItems.length === 0) {
      break;
    }

    allRaw.push(...pageItems);

    if (pageItems.length < perPage) {
      break;
    }
  }

  const fetchedActivities = allRaw.map(mapStravaApiActivity);
  const nowIso = new Date().toISOString();
  const colRef = db
    .collection("users")
    .doc(userId)
    .collection("fitnessActivities");

  // Remove any leftover demo activities once real Strava data syncs
  const existingSnap = await colRef.get();
  const demoDocIds: string[] = [];
  const mergedById = new Map<string, StravaActivity>();

  existingSnap.forEach((docSnap) => {
    const d = docSnap.data() as Partial<StravaActivity>;
    if (d.source === "demo") {
      demoDocIds.push(docSnap.id);
    } else if (d.id && d.name && d.date) {
      mergedById.set(d.id, d as StravaActivity);
    }
  });

  for (const act of fetchedActivities) {
    mergedById.set(act.id, act);
  }

  const ops: Array<
    | { kind: "delete"; docId: string }
    | { kind: "set"; activity: StravaActivity }
  > = [
    ...demoDocIds.map((docId) => ({ kind: "delete" as const, docId })),
    ...fetchedActivities.map((activity) => ({
      kind: "set" as const,
      activity,
    })),
  ];

  // Chunk Firestore writes to stay under the 500 ops/batch limit
  const CHUNK_SIZE = 450;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const chunk = ops.slice(i, i + CHUNK_SIZE);
    const batch = db.batch();
    for (const op of chunk) {
      if (op.kind === "delete") {
        batch.delete(colRef.doc(op.docId));
      } else {
        batch.set(
          colRef.doc(toFirestoreDocId(op.activity.id)),
          stripUndefined({ ...op.activity, updatedAt: nowIso }),
          { merge: true }
        );
      }
    }
    await batch.commit();
  }

  const activities = Array.from(mergedById.values()).sort((a, b) =>
    (b.startDateIso || `${b.date}T${b.startTime}`).localeCompare(
      a.startDateIso || `${a.date}T${a.startTime}`
    )
  );

  const lastSyncedAt = nowIso;
  await db
    .collection("users")
    .doc(userId)
    .set(
      {
        strava: { lastSyncedAt },
        updatedAt: nowIso,
      },
      { merge: true }
    );

  return { activities, lastSyncedAt };
}

/**
 * Fetches and upserts a single activity (used by Strava webhook events).
 */
export async function syncSingleStravaActivity(
  userId: string,
  stravaActivityId: number
): Promise<StravaActivity | null> {
  const db = await loadAdminFirestore();
  if (!db) return null;

  const accessToken = await getValidStravaAccessToken(userId);
  if (!accessToken) return null;

  const res = await fetch(
    `${STRAVA_API_BASE}/activities/${stravaActivityId}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    }
  );
  if (!res.ok) return null;

  const raw = (await res.json()) as RawStravaApiActivity;
  const activity = mapStravaApiActivity(raw);
  const nowIso = new Date().toISOString();

  await db
    .collection("users")
    .doc(userId)
    .collection("fitnessActivities")
    .doc(toFirestoreDocId(activity.id))
    .set(stripUndefined({ ...activity, updatedAt: nowIso }), { merge: true });

  await db
    .collection("users")
    .doc(userId)
    .set({ strava: { lastSyncedAt: nowIso }, updatedAt: nowIso }, { merge: true });

  return activity;
}

export async function disconnectStravaForUser(userId: string): Promise<void> {
  const db = await loadAdminFirestore();
  if (!db) {
    throw new Error("Firebase Admin is not configured on the server.");
  }

  const integrationRef = db
    .collection("users")
    .doc(userId)
    .collection("integrations")
    .doc("strava");
  const snap = await integrationRef.get();
  const data = snap.exists ? (snap.data() as Partial<StoredStravaTokens>) : null;

  if (data?.accessToken) {
    // Best-effort deauthorize on Strava
    fetch("https://www.strava.com/oauth/deauthorize", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ access_token: data.accessToken }),
    }).catch(() => {});
  }

  const ops: Promise<unknown>[] = [
    integrationRef.delete().catch(() => {}),
    db
      .collection("users")
      .doc(userId)
      .set(
        {
          strava: { connected: false, lastSyncedAt: null },
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      ),
  ];

  if (data?.athleteId) {
    ops.push(
      db
        .collection("stravaAthletes")
        .doc(String(data.athleteId))
        .delete()
        .catch(() => {})
    );
  }

  await Promise.all(ops);
}
