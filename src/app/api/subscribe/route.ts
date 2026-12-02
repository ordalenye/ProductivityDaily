import { NextResponse } from "next/server";
import {
  getAdminFirestore,
  verifyRequestUserId,
} from "@/lib/firebaseAdmin";
import type { StoredPushSubscription } from "@/types/timetable";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface SubscribeRequestBody {
  subscription?: StoredPushSubscription | null;
  morningNotificationsEnabled?: boolean;
}

export async function POST(request: Request) {
  const userId = await verifyRequestUserId(request);
  if (!userId) {
    return NextResponse.json(
      { error: "Unauthorized. Please sign in with Google first." },
      { status: 401 }
    );
  }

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

  const db = getAdminFirestore();
  if (!db) {
    return NextResponse.json(
      { error: "Firebase Admin is not configured on the server." },
      { status: 500 }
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
    await db.collection("users").doc(userId).set(
      {
        pushSubscription: normalized,
        morningNotificationsEnabled: body.morningNotificationsEnabled ?? true,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );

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
