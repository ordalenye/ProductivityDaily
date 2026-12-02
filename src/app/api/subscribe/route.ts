import { NextResponse } from "next/server";
import { savePushSubscriptionToCloud } from "@/lib/firestoreStore";
import type { StoredPushSubscription } from "@/types/timetable";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface SubscribeRequestBody {
  subscription?: StoredPushSubscription | null;
  morningNotificationsEnabled?: boolean;
}

export async function POST(request: Request) {
  let body: SubscribeRequestBody;
  try {
    body = (await request.json()) as SubscribeRequestBody;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  const sub = body.subscription;
  if (!sub || !sub.endpoint || !sub.keys?.p256dh || !sub.keys?.auth) {
    return NextResponse.json(
      {
        error:
          "Missing or incomplete Web Push subscription (endpoint, keys.p256dh, keys.auth required).",
      },
      { status: 400 }
    );
  }

  const normalized: StoredPushSubscription = {
    endpoint: sub.endpoint,
    expirationTime: sub.expirationTime ?? null,
    keys: {
      p256dh: sub.keys.p256dh,
      auth: sub.keys.auth,
    },
  };

  try {
    const saved = await savePushSubscriptionToCloud(
      normalized,
      body.morningNotificationsEnabled ?? true
    );

    if (!saved) {
      return NextResponse.json(
        { error: "Firebase Firestore is not configured on the server." },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true, saved: true }, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? `Failed to save push subscription: ${err.message}`
            : "Failed to save push subscription.",
      },
      { status: 500 }
    );
  }
}
