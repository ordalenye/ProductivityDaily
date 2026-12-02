import type { AttendanceStatus, TimetableSession } from "@/types/timetable";

/**
 * Normalizes legacy `"pending"` status values saved in localStorage to `"unmarked"`.
 */
export function normalizeAttendanceStatus(
  status: string | undefined
): AttendanceStatus {
  if (
    status === "attended" ||
    status === "missed" ||
    status === "caught_up" ||
    status === "binned" ||
    status === "unmarked"
  ) {
    return status;
  }
  return "unmarked";
}

function buildFallbackMatchKey(session: TimetableSession): string | null {
  if (!session.uid) return null;
  return `${session.uid}::${session.date}::${session.startTime}`;
}

/**
 * Merges newly synced ICS events with existing sessions while preserving all
 * existing attendance statuses (unmarked, attended, missed, caught_up) and
 * retaining previously logged ICS history even if older events roll off the feed.
 */
export function mergeSyncedSessions(
  existingSessions: TimetableSession[],
  incomingEvents: TimetableSession[]
): {
  merged: TimetableSession[];
  preservedCount: number;
} {
  const existingById = new Map<
    string,
    {
      status: AttendanceStatus;
      statusUpdatedAt?: string;
      archivedFromCatchUp?: boolean;
      notes?: string;
    }
  >();
  const existingByFallbackKey = new Map<
    string,
    {
      status: AttendanceStatus;
      statusUpdatedAt?: string;
      archivedFromCatchUp?: boolean;
      notes?: string;
    }
  >();

  for (const existing of existingSessions) {
    const entry = {
      status: normalizeAttendanceStatus(existing.status),
      statusUpdatedAt: existing.statusUpdatedAt,
      archivedFromCatchUp: existing.archivedFromCatchUp,
      notes: existing.notes,
    };
    existingById.set(existing.id, entry);

    const fallbackKey = buildFallbackMatchKey(existing);
    if (fallbackKey) {
      existingByFallbackKey.set(fallbackKey, entry);
    }
  }

  let preservedCount = 0;
  const incomingIds = new Set<string>();

  const mergedIncoming = incomingEvents.map((incoming) => {
    incomingIds.add(incoming.id);

    const matchedById = existingById.get(incoming.id);
    const fallbackKey = buildFallbackMatchKey(incoming);
    const matchedByFallback = fallbackKey
      ? existingByFallbackKey.get(fallbackKey)
      : undefined;

    const existingMatch = matchedById ?? matchedByFallback;

    if (existingMatch && existingMatch.status !== "unmarked") {
      preservedCount += 1;
    }

    return {
      ...incoming,
      status: existingMatch?.status ?? "unmarked",
      statusUpdatedAt: existingMatch?.statusUpdatedAt,
      archivedFromCatchUp: existingMatch?.archivedFromCatchUp,
      notes: existingMatch?.notes ?? incoming.notes ?? "",
    };
  });

  // Retain previously logged real-calendar sessions that are no longer in the latest feed window
  const retainedHistory = existingSessions.filter((existing) => {
    const isMockSession =
      existing.source === "mock" ||
      existing.id.startsWith("today-") ||
      existing.id.startsWith("past-");
    if (isMockSession) return false;
    if (incomingIds.has(existing.id)) return false;
    const status = normalizeAttendanceStatus(existing.status);
    return status !== "unmarked";
  });

  const merged = [...retainedHistory, ...mergedIncoming].sort((a, b) =>
    (a.startIso ?? `${a.date}T${a.startTime}`).localeCompare(
      b.startIso ?? `${b.date}T${b.startTime}`
    )
  );

  return { merged, preservedCount };
}
