import { NextResponse } from "next/server";
import { verifyRequestUserId } from "@/lib/firebaseAdmin";
import {
  isStravaConfigured,
  syncStravaActivitiesForUser,
} from "@/lib/stravaServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isStravaConfigured()) {
    return NextResponse.json(
      { error: "Strava API credentials are not configured on the server." },
      { status: 503 }
    );
  }

  const userId = await verifyRequestUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { activities, lastSyncedAt } = await syncStravaActivitiesForUser(
      userId
    );
    return NextResponse.json({
      ok: true,
      syncedCount: activities.length,
      lastSyncedAt,
      activities,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to sync Strava activities.",
      },
      { status: 500 }
    );
  }
}
