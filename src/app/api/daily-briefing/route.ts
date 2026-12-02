import { NextResponse } from "next/server";
import {
  loadCloudState,
  saveSessionsBatchToCloud,
  saveUserSettingsToCloud,
} from "@/lib/firestoreStore";
import { parseIcsFeed } from "@/lib/icsParser";
import { mergeSyncedSessions } from "@/lib/mergeSessions";
import {
  formatDailyBriefing,
  getTodayISO,
  isWebPushConfigured,
  sendWebPushNotification,
} from "@/lib/webPush";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isAuthorizedCronRequest(request: Request): boolean {
  const expected = process.env.CRON_SECRET;
  if (!expected) return false;

  const authHeader = request.headers.get("authorization");
  if (authHeader === `Bearer ${expected}`) {
    return true;
  }

  const cronHeader = request.headers.get("x-cron-secret");
  if (cronHeader === expected) {
    return true;
  }

  return false;
}

async function handleDailyBriefing(request: Request) {
  if (!process.env.CRON_SECRET) {
    return NextResponse.json(
      { error: "CRON_SECRET is not configured on the server." },
      { status: 500 }
    );
  }

  if (!isAuthorizedCronRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isWebPushConfigured()) {
    return NextResponse.json(
      { error: "VAPID keys are not configured on the server." },
      { status: 500 }
    );
  }

  try {
    const cloud = await loadCloudState();
    if (!cloud.connected) {
      return NextResponse.json(
        { error: "Firestore is not configured." },
        { status: 500 }
      );
    }

    let sessions = cloud.sessions;
    let resyncedCount = 0;

    // 1. Automatically re-sync the saved Outlook .ics feed if configured
    const icsUrl = cloud.settings?.icsUrl?.trim();
    if (icsUrl) {
      try {
        const normalizedUrl = icsUrl.replace(/^webcal:\/\//i, "https://");
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 15000);
        const res = await fetch(normalizedUrl, {
          method: "GET",
          headers: {
            Accept: "text/calendar, text/plain;q=0.9, */*;q=0.8",
            "User-Agent": "ProductivityDaily-DailyBriefing/1.0",
          },
          cache: "no-store",
          signal: controller.signal,
        });
        clearTimeout(timeoutId);

        if (res.ok) {
          const icsText = await res.text();
          if (icsText.includes("BEGIN:VCALENDAR")) {
            const parsed = parseIcsFeed(icsText);
            const { merged } = mergeSyncedSessions(sessions, parsed.events);
            sessions = merged;
            resyncedCount = parsed.events.length;

            const nowLabel = `Auto-synced at ${new Date().toLocaleTimeString(
              "en-GB",
              { hour: "2-digit", minute: "2-digit", timeZone: "UTC" }
            )} UTC`;

            await Promise.all([
              saveSessionsBatchToCloud(merged),
              saveUserSettingsToCloud({ lastSyncedAt: nowLabel }),
            ]);
          }
        }
      } catch {
        // Proceed with existing stored sessions if ICS fetch temporarily fails
      }
    }

    // 2. Build today's grouped morning briefing
    const todayIso = getTodayISO();
    const briefing = formatDailyBriefing(sessions, todayIso);

    // 3. Send Web Push notification to saved subscription
    const subscription = cloud.settings?.pushSubscription ?? null;
    if (!subscription) {
      return NextResponse.json(
        {
          ok: true,
          sent: false,
          reason: "No Web Push subscription saved in Firestore yet.",
          resyncedCount,
          todayIso,
          briefing,
        },
        { status: 200 }
      );
    }

    await sendWebPushNotification(subscription, {
      title: briefing.title,
      body: briefing.body,
      url: "/?tab=today",
      tag: `daily-briefing-${todayIso}`,
    });

    return NextResponse.json(
      {
        ok: true,
        sent: true,
        resyncedCount,
        todayIso,
        briefing,
      },
      { status: 200 }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? `Daily briefing failed: ${err.message}`
            : "Daily briefing failed.",
      },
      { status: 500 }
    );
  }
}

export async function GET(request: Request) {
  return handleDailyBriefing(request);
}

export async function POST(request: Request) {
  return handleDailyBriefing(request);
}
