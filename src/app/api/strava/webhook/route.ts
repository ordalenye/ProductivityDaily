import { NextResponse } from "next/server";
import { getAdminFirestore } from "@/lib/firebaseAdmin";
import { syncSingleStravaActivity } from "@/lib/stravaServer";

function toFirestoreDocId(id: string): string {
  return encodeURIComponent(id).replace(/\./g, "%2E");
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Strava Webhook verification handshake.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const mode = url.searchParams.get("hub.mode");
  const verifyToken = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");

  const expectedToken = process.env.STRAVA_WEBHOOK_VERIFY_TOKEN?.trim();

  if (
    mode === "subscribe" &&
    challenge &&
    expectedToken &&
    verifyToken === expectedToken
  ) {
    return NextResponse.json({ "hub.challenge": challenge }, { status: 200 });
  }

  return NextResponse.json({ error: "Verification failed" }, { status: 403 });
}

interface StravaWebhookEvent {
  object_type?: "activity" | "athlete";
  object_id?: number;
  aspect_type?: "create" | "update" | "delete";
  owner_id?: number;
  updates?: Record<string, unknown>;
}

/**
 * Receives real-time Strava activity create/update/delete events.
 */
export async function POST(request: Request) {
  let event: StravaWebhookEvent;
  try {
    event = (await request.json()) as StravaWebhookEvent;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const db = getAdminFirestore();
  if (!db || !event.owner_id) {
    return NextResponse.json({ ok: true }, { status: 200 });
  }

  try {
    const athleteSnap = await db
      .collection("stravaAthletes")
      .doc(String(event.owner_id))
      .get();
    if (!athleteSnap.exists) {
      return NextResponse.json({ ok: true }, { status: 200 });
    }

    const userId = (athleteSnap.data() as { userId?: string }).userId;
    if (!userId) {
      return NextResponse.json({ ok: true }, { status: 200 });
    }

    if (event.object_type === "activity" && event.object_id) {
      if (event.aspect_type === "delete") {
        await db
          .collection("users")
          .doc(userId)
          .collection("fitnessActivities")
          .doc(toFirestoreDocId(`strava-${event.object_id}`))
          .delete()
          .catch(() => {});
      } else if (
        event.aspect_type === "create" ||
        event.aspect_type === "update"
      ) {
        await syncSingleStravaActivity(userId, event.object_id);
      }
    } else if (
      event.object_type === "athlete" &&
      event.updates?.authorized === "false"
    ) {
      await db
        .collection("users")
        .doc(userId)
        .set(
          {
            strava: { connected: false, lastSyncedAt: null },
            updatedAt: new Date().toISOString(),
          },
          { merge: true }
        );
    }
  } catch (err) {
    console.error("Strava webhook processing error:", err);
  }

  // Strava requires a fast 200 OK acknowledgement
  return NextResponse.json({ ok: true }, { status: 200 });
}
