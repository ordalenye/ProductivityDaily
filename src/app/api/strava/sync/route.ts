import { NextResponse } from "next/server";
import {
  isStravaConfigured,
  syncStravaActivitiesForUser,
  verifyUserIdFromRequest,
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

  const userId = await verifyUserIdFromRequest(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let fullBackfill = false;
  try {
    const body = (await request.json()) as { fullBackfill?: boolean };
    fullBackfill = Boolean(body?.fullBackfill);
  } catch {
    // Empty or non-JSON body defaults to normal recent sync
  }

  try {
    const { activities, lastSyncedAt } = await syncStravaActivitiesForUser(
      userId,
      { fullBackfill }
    );
    return NextResponse.json({
      ok: true,
      fullBackfill,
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
