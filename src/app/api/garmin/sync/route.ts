import { NextResponse } from "next/server";
import { verifyUserIdFromRequest } from "@/lib/stravaServer";
import { syncGarminMetricsForUser } from "@/lib/garminServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  const userId = await verifyUserIdFromRequest(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { daysBack?: number } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    // Empty body defaults to 14 days
  }

  try {
    const result = await syncGarminMetricsForUser(userId, {
      daysBack: typeof body.daysBack === "number" ? body.daysBack : 14,
    });
    return NextResponse.json({
      ok: true,
      ...result,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to sync Garmin wellness data.",
      },
      { status: 500 }
    );
  }
}
