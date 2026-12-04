import { NextResponse } from "next/server";
import {
  isStravaConfigured,
  syncStravaActivitiesForUser,
  syncStravaActivitiesPageForUser,
  verifyUserIdFromRequest,
} from "@/lib/stravaServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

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

  let body: {
    fullBackfill?: boolean;
    page?: number;
    perPage?: number;
  } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    // Empty or non-JSON body defaults to normal recent sync
  }

  try {
    // Fast single-page mode for client-driven full history backfill
    if (typeof body.page === "number" && body.page >= 1) {
      const result = await syncStravaActivitiesPageForUser(userId, {
        page: body.page,
        perPage: body.perPage ?? 100,
      });
      return NextResponse.json({
        ok: true,
        ...result,
      });
    }

    const { activities, lastSyncedAt } = await syncStravaActivitiesForUser(
      userId,
      { fullBackfill: Boolean(body.fullBackfill) }
    );
    return NextResponse.json({
      ok: true,
      fullBackfill: Boolean(body.fullBackfill),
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
