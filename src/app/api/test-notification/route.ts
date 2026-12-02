import { NextResponse } from "next/server";
import { loadCloudState } from "@/lib/firestoreStore";
import {
  formatDailyBriefing,
  getTodayISO,
  isWebPushConfigured,
  sendWebPushNotification,
} from "@/lib/webPush";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isWebPushConfigured()) {
    return NextResponse.json(
      {
        error:
          "VAPID keys are not configured. Check NEXT_PUBLIC_VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY in .env.local.",
      },
      { status: 500 }
    );
  }

  let timeZone: string | undefined;
  try {
    const body = (await request.json()) as { timeZone?: string };
    if (body?.timeZone) {
      Intl.DateTimeFormat("en-GB", { timeZone: body.timeZone });
      timeZone = body.timeZone;
    }
  } catch {
    // Ignore optional body parse errors
  }

  try {
    const cloud = await loadCloudState();
    const subscription = cloud.settings?.pushSubscription ?? null;

    if (!subscription) {
      return NextResponse.json(
        {
          error:
            "No Web Push subscription saved yet. Tap 'Enable Morning Notifications' on the Today tab first.",
        },
        { status: 400 }
      );
    }

    const todayIso = getTodayISO(timeZone);
    const briefing = formatDailyBriefing(cloud.sessions, todayIso);

    await sendWebPushNotification(subscription, {
      title: briefing.title,
      body: briefing.body,
      url: "/?tab=today",
      tag: "morning-briefing-test",
    });

    return NextResponse.json(
      {
        ok: true,
        briefing,
      },
      { status: 200 }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? `Could not send push notification: ${err.message}`
            : "Could not send push notification.",
      },
      { status: 500 }
    );
  }
}
