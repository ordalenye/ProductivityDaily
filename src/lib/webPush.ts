import webpush from "web-push";
import type {
  SessionType,
  StoredPushSubscription,
  TimetableSession,
} from "@/types/timetable";

const TYPE_ORDER: SessionType[] = [
  "Lecture",
  "Tutorial",
  "Workshop",
  "Lab",
  "Other",
];

function pluralizeType(type: SessionType, count: number): string {
  if (type === "Other") {
    return count === 1 ? "1 Other Session" : `${count} Other Sessions`;
  }
  return count === 1 ? `1 ${type}` : `${count} ${type}s`;
}

export function getTodayISO(timeZone?: string): string {
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = formatter.formatToParts(new Date());
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== "literal") map[p.type] = p.value;
  }
  return `${map.year}-${map.month}-${map.day}`;
}

/**
 * Formats today's sessions into a concise, grouped morning briefing push message.
 * Example: "Today: 2 Lectures, 1 Lab — First up: COMP301 Lecture at 09:00"
 */
export function formatDailyBriefing(
  sessions: TimetableSession[],
  todayIso: string
): {
  title: string;
  body: string;
  todayCount: number;
} {
  const todaySessions = sessions
    .filter((s) => s.date === todayIso)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  if (todaySessions.length === 0) {
    return {
      title: "Morning Briefing · ProdDaily",
      body: "No sessions scheduled today — great time to clear your Catch-Up queue!",
      todayCount: 0,
    };
  }

  const counts = new Map<SessionType, number>();
  for (const session of todaySessions) {
    counts.set(session.type, (counts.get(session.type) ?? 0) + 1);
  }

  const summaryParts = TYPE_ORDER.filter((t) => (counts.get(t) ?? 0) > 0).map(
    (t) => pluralizeType(t, counts.get(t) ?? 0)
  );

  const first = todaySessions[0];
  const firstLabel =
    first.moduleCode && first.moduleCode !== "GEN"
      ? `${first.moduleCode} ${first.type}`
      : first.title;

  return {
    title: "Morning Briefing · ProdDaily",
    body: `Today: ${summaryParts.join(", ")} — First up: ${firstLabel} at ${first.startTime}`,
    todayCount: todaySessions.length,
  };
}

export interface PushNotificationPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

export function isWebPushConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY
  );
}

/**
 * Sends a Web Push notification using VAPID credentials from environment variables.
 */
export async function sendWebPushNotification(
  subscription: StoredPushSubscription,
  payload: PushNotificationPayload
): Promise<void> {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject =
    process.env.VAPID_SUBJECT || "mailto:notifications@productivitydaily.app";

  if (!publicKey || !privateKey) {
    throw new Error(
      "VAPID keys are not configured. Set NEXT_PUBLIC_VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY."
    );
  }

  if (!subscription.endpoint || !subscription.keys?.p256dh || !subscription.keys?.auth) {
    throw new Error("Invalid Web Push subscription object (missing endpoint or keys).");
  }

  webpush.setVapidDetails(subject, publicKey, privateKey);

  await webpush.sendNotification(
    {
      endpoint: subscription.endpoint,
      expirationTime: subscription.expirationTime ?? null,
      keys: {
        p256dh: subscription.keys.p256dh,
        auth: subscription.keys.auth,
      },
    },
    JSON.stringify({
      title: payload.title,
      body: payload.body,
      icon: "/icons/icon-192x192.png",
      badge: "/icons/icon-192x192.png",
      tag: payload.tag || "morning-briefing",
      data: {
        url: payload.url || "/?tab=today",
      },
    })
  );
}
