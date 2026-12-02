import { NextResponse } from "next/server";
import { isDevEmail } from "@/lib/devMode";
import {
  getAdminFirestore,
  verifyRequestUser,
} from "@/lib/firebaseAdmin";
import { normalizeAttendanceStatus } from "@/lib/mergeSessions";
import {
  formatDailyBriefing,
  getTodayISO,
  isWebPushConfigured,
  sendWebPushNotification,
} from "@/lib/webPush";
import type {
  StoredPushSubscription,
  TimetableSession,
  UserSettingsDoc,
} from "@/types/timetable";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const verifiedUser = await verifyRequestUser(request);
  if (!verifiedUser) {
    return NextResponse.json(
      { error: "Unauthorized. Please sign in with Google first." },
      { status: 401 }
    );
  }

  if (
    process.env.NEXT_PUBLIC_DEV_EMAILS?.trim() &&
    !isDevEmail(verifiedUser.email)
  ) {
    return NextResponse.json(
      { error: "Forbidden. Test notifications are restricted to developer accounts." },
      { status: 403 }
    );
  }

  const userId = verifiedUser.uid;

  if (!isWebPushConfigured()) {
    return NextResponse.json(
      {
        error:
          "VAPID keys are not configured. Check NEXT_PUBLIC_VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY.",
      },
      { status: 500 }
    );
  }

  const db = getAdminFirestore();
  if (!db) {
    return NextResponse.json(
      { error: "Firebase Admin is not configured on the server." },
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
    const userRef = db.collection("users").doc(userId);
    const [userSnap, sessionsSnap] = await Promise.all([
      userRef.get(),
      userRef.collection("sessions").get(),
    ]);

    const settings = userSnap.exists
      ? (userSnap.data() as Partial<UserSettingsDoc>)
      : null;
    const subscription: StoredPushSubscription | null =
      settings?.pushSubscription ?? null;

    if (!subscription) {
      return NextResponse.json(
        {
          error:
            "No Web Push subscription saved for your account yet. Tap 'Enable Morning Notifications' on the Today tab first.",
        },
        { status: 400 }
      );
    }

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
        status: normalizeAttendanceStatus(data.status),
        notes: data.notes ?? "",
      });
    });

    const todayIso = getTodayISO(timeZone);
    const briefing = formatDailyBriefing(sessions, todayIso);

    await sendWebPushNotification(subscription, {
      title: briefing.title,
      body: briefing.body,
      url: "/?tab=today",
      tag: "morning-briefing-test",
    });

    return NextResponse.json({ ok: true, briefing }, { status: 200 });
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
