import type {
  GarminConnectionPublic,
  GarminDailyMetrics,
  GarminRegion,
} from "@/types/timetable";

async function loadAdminFirestore() {
  const mod = await import("@/lib/firebaseAdmin");
  return mod.getAdminFirestore();
}

function toFirestoreDocId(id: string): string {
  return encodeURIComponent(id).replace(/\./g, "%2E");
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): Partial<T> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out as Partial<T>;
}

export function getGarminBaseUrl(region: GarminRegion = "global"): string {
  return region === "cn"
    ? "https://personal.connectapi.garmin.cn"
    : "https://personal.connectapi.garmin.com";
}

export interface StoredGarminCredentials {
  apiKey: string;
  accessToken: string;
  expiresAt: number; // Unix seconds
  region: GarminRegion;
  keyHint: string;
  updatedAt: string;
}

function makeKeyHint(apiKey: string): string {
  const trimmed = apiKey.trim();
  if (trimmed.length <= 4) return "••••";
  return `••••${trimmed.slice(-4)}`;
}

function parseJwtExpirySeconds(token: string): number | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const payload = JSON.parse(
      Buffer.from(parts[1], "base64url").toString("utf8")
    ) as { exp?: number };
    return typeof payload.exp === "number" && payload.exp > 0
      ? payload.exp
      : null;
  } catch {
    return null;
  }
}

/**
 * Exchanges a Garmin Personal API Key for a temporary 24-hour Bearer token.
 * Handles both raw JWT/text responses and JSON responses defensively.
 */
export async function exchangeGarminPersonalApiKey(
  apiKey: string,
  region: GarminRegion = "global"
): Promise<{ accessToken: string; expiresAt: number }> {
  const trimmed = apiKey.trim();
  if (!trimmed) {
    throw new Error("Garmin Personal API Key is required.");
  }

  const baseUrl = getGarminBaseUrl(region);
  const res = await fetch(
    `${baseUrl}/personalapitoken-service/personal-api/personal-api-key/token`,
    {
      method: "POST",
      headers: {
        Authorization: `ApiKey ${trimmed}`,
        Accept: "text/plain, application/json",
      },
      cache: "no-store",
    }
  );

  const rawText = (await res.text().catch(() => "")).trim();

  if (!res.ok) {
    if (res.status === 401 || res.status === 403) {
      throw new Error(
        "Garmin rejected that Personal API Key. Check that it is active, copied in full, and matches your account region."
      );
    }
    throw new Error(
      `Garmin token exchange failed (${res.status}): ${rawText.slice(0, 180) || "Unexpected error"}`
    );
  }

  let accessToken = "";
  let expiresAt: number | null = null;

  if (rawText.startsWith("{")) {
    try {
      const parsed = JSON.parse(rawText) as {
        token?: string;
        access_token?: string;
        accessToken?: string;
        expires_in?: number;
        expiresAt?: number;
      };
      accessToken = (
        parsed.token ||
        parsed.access_token ||
        parsed.accessToken ||
        ""
      ).trim();
      if (typeof parsed.expiresAt === "number" && parsed.expiresAt > 0) {
        expiresAt = parsed.expiresAt;
      } else if (typeof parsed.expires_in === "number" && parsed.expires_in > 0) {
        expiresAt = Math.floor(Date.now() / 1000) + parsed.expires_in;
      }
    } catch {
      accessToken = rawText.replace(/^"|"$/g, "").trim();
    }
  } else {
    accessToken = rawText.replace(/^"|"$/g, "").trim();
  }

  if (!accessToken) {
    throw new Error("Garmin returned an empty access token.");
  }

  const jwtExp = parseJwtExpirySeconds(accessToken);
  const fallbackExp = Math.floor(Date.now() / 1000) + 23 * 60 * 60;
  return {
    accessToken,
    expiresAt: expiresAt ?? jwtExp ?? fallbackExp,
  };
}

export async function getValidGarminAccessToken(
  userId: string
): Promise<{ accessToken: string; region: GarminRegion } | null> {
  const db = await loadAdminFirestore();
  if (!db) return null;

  const ref = db
    .collection("users")
    .doc(userId)
    .collection("integrations")
    .doc("garmin");
  const snap = await ref.get();
  if (!snap.exists) return null;

  const data = snap.data() as Partial<StoredGarminCredentials>;
  if (!data.apiKey) return null;

  const region: GarminRegion = data.region === "cn" ? "cn" : "global";
  const nowSec = Math.floor(Date.now() / 1000);

  if (data.accessToken && data.expiresAt && data.expiresAt > nowSec + 300) {
    return { accessToken: data.accessToken, region };
  }

  // Refresh 24-hour Bearer token using stored Personal API Key
  const refreshed = await exchangeGarminPersonalApiKey(data.apiKey, region);
  await ref.set(
    {
      accessToken: refreshed.accessToken,
      expiresAt: refreshed.expiresAt,
      updatedAt: new Date().toISOString(),
    },
    { merge: true }
  );

  return { accessToken: refreshed.accessToken, region };
}

function toIsoDateUTC(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function shiftDateUTC(isoDate: string, deltaDays: number): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return toIsoDateUTC(d);
}

function asRecord(val: unknown): Record<string, unknown> | null {
  return val && typeof val === "object" && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : null;
}

function asNumber(val: unknown): number | undefined {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val === "string" && val.trim() !== "") {
    const n = Number(val);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

function extractIsoDate(rec: Record<string, unknown>): string | null {
  const candidates = [
    rec.calendarDate,
    rec.date,
    rec.summaryDate,
    rec.startDate,
  ];
  for (const c of candidates) {
    if (typeof c === "string" && /^\d{4}-\d{2}-\d{2}/.test(c)) {
      return c.slice(0, 10);
    }
  }
  return null;
}

function extractArray(payload: unknown, keys: string[]): unknown[] {
  if (Array.isArray(payload)) return payload;
  const rec = asRecord(payload);
  if (!rec) return [];
  for (const k of keys) {
    if (Array.isArray(rec[k])) return rec[k] as unknown[];
  }
  return [];
}

async function fetchGarminJson(
  url: string,
  accessToken: string
): Promise<{ ok: true; data: unknown } | { ok: false; status: number; message: string }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(url, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
      },
      cache: "no-store",
      signal: controller.signal,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      return {
        ok: false,
        status: res.status,
        message: text.slice(0, 140) || `HTTP ${res.status}`,
      };
    }
    const text = await res.text();
    if (!text.trim()) return { ok: true, data: null };
    return { ok: true, data: JSON.parse(text) as unknown };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      message: err instanceof Error ? err.message : "Network error",
    };
  } finally {
    clearTimeout(timeout);
  }
}

function ensureDay(
  map: Map<string, GarminDailyMetrics>,
  date: string
): GarminDailyMetrics {
  let entry = map.get(date);
  if (!entry) {
    entry = { date, source: "garmin" };
    map.set(date, entry);
  }
  return entry;
}

function mergeSleepPayload(
  payload: unknown,
  byDate: Map<string, GarminDailyMetrics>
) {
  const items = extractArray(payload, [
    "dailySleepSummaries",
    "sleepSummaries",
    "sleeps",
    "data",
  ]);
  const list = items.length > 0 ? items : payload ? [payload] : [];

  for (const rawItem of list) {
    const outer = asRecord(rawItem);
    if (!outer) continue;
    const rec = asRecord(outer.dailySleepDTO) ?? outer;
    const date = extractIsoDate(rec) ?? extractIsoDate(outer);
    if (!date) continue;

    const day = ensureDay(byDate, date);
    const sleepSeconds =
      asNumber(rec.sleepTimeSeconds) ?? asNumber(rec.totalSleepSeconds);
    if (sleepSeconds !== undefined && sleepSeconds > 0) {
      day.sleepSeconds = Math.round(sleepSeconds);
    }

    const deep =
      asNumber(rec.deepSleepSeconds) ?? asNumber(rec.deepSleepDataSeconds);
    const light =
      asNumber(rec.lightSleepSeconds) ?? asNumber(rec.lightSleepDataSeconds);
    const rem =
      asNumber(rec.remSleepSeconds) ?? asNumber(rec.remSleepDataSeconds);
    const awake = asNumber(rec.awakeSleepSeconds);

    if (deep !== undefined) day.deepSleepSeconds = Math.round(deep);
    if (light !== undefined) day.lightSleepSeconds = Math.round(light);
    if (rem !== undefined) day.remSleepSeconds = Math.round(rem);
    if (awake !== undefined) day.awakeSleepSeconds = Math.round(awake);

    const sleepScores = asRecord(rec.sleepScores);
    const overall = asRecord(sleepScores?.overall);
    const scoreVal =
      asNumber(overall?.value) ??
      asNumber(rec.overallSleepScore) ??
      asNumber(rec.sleepScore);
    if (scoreVal !== undefined && scoreVal > 0) {
      day.sleepScore = Math.round(scoreVal);
    }

    const rhr =
      asNumber(outer.restingHeartRate) ?? asNumber(rec.restingHeartRate);
    if (rhr !== undefined && rhr > 25 && rhr < 140) {
      day.restingHeartRate = Math.round(rhr);
    }
  }
}

function mergeBodyBatteryPayload(
  payload: unknown,
  byDate: Map<string, GarminDailyMetrics>
) {
  const items = extractArray(payload, [
    "bodyBatteryReports",
    "reports",
    "values",
    "data",
  ]);
  const list = items.length > 0 ? items : payload ? [payload] : [];

  for (const rawItem of list) {
    const rec = asRecord(rawItem);
    if (!rec) continue;
    const date = extractIsoDate(rec);
    if (!date) continue;

    const day = ensureDay(byDate, date);
    const charged = asNumber(rec.charged);
    const drained = asNumber(rec.drained);
    if (charged !== undefined) day.bodyBatteryCharged = Math.round(charged);
    if (drained !== undefined) day.bodyBatteryDrained = Math.round(drained);

    let maxVal = asNumber(rec.maxValue) ?? asNumber(rec.highestValue);
    let minVal = asNumber(rec.minValue) ?? asNumber(rec.lowestValue);
    let lastVal = asNumber(rec.endValue) ?? asNumber(rec.mostRecentValue);

    const arr = Array.isArray(rec.bodyBatteryValuesArray)
      ? rec.bodyBatteryValuesArray
      : [];
    if (arr.length > 0) {
      let computedMax = -Infinity;
      let computedMin = Infinity;
      let computedLast: number | undefined;
      for (const point of arr) {
        if (Array.isArray(point) && point.length >= 2) {
          const val = asNumber(point[1]);
          if (val !== undefined && val >= 0 && val <= 100) {
            if (val > computedMax) computedMax = val;
            if (val < computedMin) computedMin = val;
            computedLast = val;
          }
        }
      }
      if (maxVal === undefined && Number.isFinite(computedMax)) {
        maxVal = computedMax;
      }
      if (minVal === undefined && Number.isFinite(computedMin)) {
        minVal = computedMin;
      }
      if (lastVal === undefined && computedLast !== undefined) {
        lastVal = computedLast;
      }
    }

    if (maxVal !== undefined) day.bodyBatteryMax = Math.round(maxVal);
    if (minVal !== undefined) day.bodyBatteryMin = Math.round(minVal);
    if (lastVal !== undefined) day.bodyBatteryCurrent = Math.round(lastVal);
  }
}

function mergeHrvPayload(
  payload: unknown,
  byDate: Map<string, GarminDailyMetrics>
) {
  const items = extractArray(payload, ["hrvSummaries", "values", "data"]);
  for (const rawItem of items) {
    const rec = asRecord(rawItem);
    if (!rec) continue;
    const date = extractIsoDate(rec);
    if (!date) continue;

    const day = ensureDay(byDate, date);
    const avg =
      asNumber(rec.lastNightAvg) ??
      asNumber(rec.weeklyAvg) ??
      asNumber(rec.hrvAvg);
    if (avg !== undefined && avg > 0) {
      day.hrvAvg = Math.round(avg);
    }
    if (typeof rec.status === "string" && rec.status.trim()) {
      day.hrvStatus = rec.status.trim().toUpperCase();
    }
  }
}

function mergeStressPayload(
  payload: unknown,
  byDate: Map<string, GarminDailyMetrics>
) {
  const items = extractArray(payload, ["values", "stressValues", "data"]);
  for (const rawItem of items) {
    const rec = asRecord(rawItem);
    if (!rec) continue;
    const date = extractIsoDate(rec);
    if (!date) continue;

    const nested = asRecord(rec.values);
    const avg =
      asNumber(rec.overallStressLevel) ??
      asNumber(rec.averageStressLevel) ??
      asNumber(nested?.overallStressLevel) ??
      asNumber(nested?.averageStressLevel);
    if (avg !== undefined && avg > 0) {
      const day = ensureDay(byDate, date);
      day.stressAvg = Math.round(avg);
    }
  }
}

function mergeStepsPayload(
  payload: unknown,
  byDate: Map<string, GarminDailyMetrics>
) {
  const items = extractArray(payload, ["values", "stepsValues", "data"]);
  for (const rawItem of items) {
    const rec = asRecord(rawItem);
    if (!rec) continue;
    const date = extractIsoDate(rec);
    if (!date) continue;

    const steps = asNumber(rec.totalSteps) ?? asNumber(rec.steps);
    const goal = asNumber(rec.stepGoal);
    if (steps !== undefined && steps >= 0) {
      const day = ensureDay(byDate, date);
      day.steps = Math.round(steps);
      if (goal !== undefined && goal > 0) {
        day.stepsGoal = Math.round(goal);
      }
    }
  }
}

function mergeDailyHeartRatePayload(
  payload: unknown,
  fallbackDate: string,
  byDate: Map<string, GarminDailyMetrics>
) {
  const rec = asRecord(payload);
  if (!rec) return;
  const date = extractIsoDate(rec) ?? fallbackDate;
  const rhr =
    asNumber(rec.restingHeartRate) ??
    asNumber(rec.lastSevenDaysAvgRestingHeartRate);
  if (rhr !== undefined && rhr > 25 && rhr < 140) {
    const day = ensureDay(byDate, date);
    if (day.restingHeartRate === undefined) {
      day.restingHeartRate = Math.round(rhr);
    }
  }
}

/**
 * Syncs daily wellness & recovery metrics from Garmin Connect Personal API
 * and persists them to `users/{userId}/garminDaily`.
 */
export async function syncGarminMetricsForUser(
  userId: string,
  options: { daysBack?: number } = {}
): Promise<{
  metrics: GarminDailyMetrics[];
  syncedCount: number;
  lastSyncedAt: string;
  warnings: string[];
}> {
  const db = await loadAdminFirestore();
  if (!db) {
    throw new Error("Firebase Admin is not configured on the server.");
  }

  const tokenInfo = await getValidGarminAccessToken(userId);
  if (!tokenInfo) {
    throw new Error("Garmin account is not connected.");
  }

  const { accessToken, region } = tokenInfo;
  const baseUrl = getGarminBaseUrl(region);
  const daysBack = Math.max(1, Math.min(28, Math.round(options.daysBack ?? 14)));
  const endDate = toIsoDateUTC(new Date());
  const startDate = shiftDateUTC(endDate, -(daysBack - 1));

  const [sleepRes, bbRes, hrvRes, stressRes, stepsRes, hrTodayRes] =
    await Promise.all([
      fetchGarminJson(
        `${baseUrl}/sleep-service/sleep/dailySleepSummariesByDate?startDate=${startDate}&endDate=${endDate}`,
        accessToken
      ),
      fetchGarminJson(
        `${baseUrl}/wellness-service/wellness/bodyBattery/reports/daily?startDate=${startDate}&endDate=${endDate}`,
        accessToken
      ),
      fetchGarminJson(
        `${baseUrl}/hrv-service/hrv/daily/${startDate}/${endDate}`,
        accessToken
      ),
      fetchGarminJson(
        `${baseUrl}/usersummary-service/stats/stress/daily/${startDate}/${endDate}`,
        accessToken
      ),
      fetchGarminJson(
        `${baseUrl}/usersummary-service/stats/steps/daily/${startDate}/${endDate}`,
        accessToken
      ),
      fetchGarminJson(
        `${baseUrl}/wellness-service/wellness/dailyHeartRate?date=${endDate}`,
        accessToken
      ),
    ]);

  const warnings: string[] = [];
  const byDate = new Map<string, GarminDailyMetrics>();

  if (sleepRes.ok) {
    mergeSleepPayload(sleepRes.data, byDate);
  } else {
    warnings.push(`Sleep (${sleepRes.status || "err"})`);
  }

  if (bbRes.ok) {
    mergeBodyBatteryPayload(bbRes.data, byDate);
  } else {
    warnings.push(`Body Battery (${bbRes.status || "err"})`);
  }

  if (hrvRes.ok) {
    mergeHrvPayload(hrvRes.data, byDate);
  } else {
    warnings.push(`HRV (${hrvRes.status || "err"})`);
  }

  if (stressRes.ok) {
    mergeStressPayload(stressRes.data, byDate);
  } else {
    warnings.push(`Stress (${stressRes.status || "err"})`);
  }

  if (stepsRes.ok) {
    mergeStepsPayload(stepsRes.data, byDate);
  } else {
    warnings.push(`Steps (${stepsRes.status || "err"})`);
  }

  if (hrTodayRes.ok) {
    mergeDailyHeartRatePayload(hrTodayRes.data, endDate, byDate);
  }

  const allFailed =
    !sleepRes.ok && !bbRes.ok && !hrvRes.ok && !stressRes.ok && !stepsRes.ok;
  if (allFailed) {
    throw new Error(
      `Could not fetch Garmin wellness data (${warnings.join(", ")}). Your Personal API key may have expired.`
    );
  }

  const nowIso = new Date().toISOString();
  const fetchedList = Array.from(byDate.values()).map((m) => ({
    ...m,
    updatedAt: nowIso,
  }));

  const colRef = db
    .collection("users")
    .doc(userId)
    .collection("garminDaily");

  // Merge with existing real records and clear any demo rows
  const existingSnap = await colRef.get();
  const demoDocIds: string[] = [];
  const mergedByDate = new Map<string, GarminDailyMetrics>();

  existingSnap.forEach((docSnap) => {
    const d = docSnap.data() as Partial<GarminDailyMetrics>;
    if (d.source === "demo") {
      demoDocIds.push(docSnap.id);
    } else if (d.date) {
      mergedByDate.set(d.date, d as GarminDailyMetrics);
    }
  });

  for (const item of fetchedList) {
    const prev = mergedByDate.get(item.date);
    mergedByDate.set(item.date, {
      ...(prev ?? {}),
      ...item,
      source: "garmin",
    });
  }

  const batch = db.batch();
  for (const demoId of demoDocIds) {
    batch.delete(colRef.doc(demoId));
  }
  for (const item of fetchedList) {
    const merged = mergedByDate.get(item.date) ?? item;
    batch.set(
      colRef.doc(toFirestoreDocId(item.date)),
      stripUndefined(merged as unknown as Record<string, unknown>),
      { merge: true }
    );
  }
  await batch.commit();

  await db
    .collection("users")
    .doc(userId)
    .set(
      {
        garmin: { lastSyncedAt: nowIso },
        updatedAt: nowIso,
      },
      { merge: true }
    );

  const metrics = Array.from(mergedByDate.values()).sort((a, b) =>
    b.date.localeCompare(a.date)
  );

  return {
    metrics,
    syncedCount: fetchedList.length,
    lastSyncedAt: nowIso,
    warnings,
  };
}

/**
 * Validates and saves a Garmin Personal API Key for the user, then runs an initial sync.
 */
export async function connectGarminForUser(
  userId: string,
  apiKey: string,
  region: GarminRegion = "global"
): Promise<{
  connection: GarminConnectionPublic;
  metrics: GarminDailyMetrics[];
  warnings: string[];
}> {
  const db = await loadAdminFirestore();
  if (!db) {
    throw new Error("Firebase Admin is not configured on the server.");
  }

  const trimmed = apiKey.trim();
  const { accessToken, expiresAt } = await exchangeGarminPersonalApiKey(
    trimmed,
    region
  );

  const nowIso = new Date().toISOString();
  const keyHint = makeKeyHint(trimmed);

  const storedCreds: StoredGarminCredentials = {
    apiKey: trimmed,
    accessToken,
    expiresAt,
    region,
    keyHint,
    updatedAt: nowIso,
  };

  const publicInfo: GarminConnectionPublic = {
    connected: true,
    region,
    keyHint,
    connectedAt: nowIso,
    lastSyncedAt: null,
  };

  await Promise.all([
    db
      .collection("users")
      .doc(userId)
      .collection("integrations")
      .doc("garmin")
      .set(storedCreds, { merge: true }),
    db
      .collection("users")
      .doc(userId)
      .set({ garmin: publicInfo, updatedAt: nowIso }, { merge: true }),
  ]);

  let metrics: GarminDailyMetrics[] = [];
  let warnings: string[] = [];
  let lastSyncedAt: string | null = null;

  try {
    const syncRes = await syncGarminMetricsForUser(userId, { daysBack: 14 });
    metrics = syncRes.metrics;
    warnings = syncRes.warnings;
    lastSyncedAt = syncRes.lastSyncedAt;
  } catch (err) {
    warnings.push(
      err instanceof Error ? err.message : "Initial sync skipped."
    );
  }

  return {
    connection: {
      ...publicInfo,
      lastSyncedAt,
    },
    metrics,
    warnings,
  };
}

export async function disconnectGarminForUser(userId: string): Promise<void> {
  const db = await loadAdminFirestore();
  if (!db) {
    throw new Error("Firebase Admin is not configured on the server.");
  }

  await Promise.all([
    db
      .collection("users")
      .doc(userId)
      .collection("integrations")
      .doc("garmin")
      .delete()
      .catch(() => {}),
    db
      .collection("users")
      .doc(userId)
      .set(
        {
          garmin: { connected: false, lastSyncedAt: null },
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      ),
  ]);
}
