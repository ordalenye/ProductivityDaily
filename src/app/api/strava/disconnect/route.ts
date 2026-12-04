import { NextResponse } from "next/server";
import { verifyRequestUserId } from "@/lib/firebaseAdmin";
import { disconnectStravaForUser } from "@/lib/stravaServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const userId = await verifyRequestUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    await disconnectStravaForUser(userId);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to disconnect Strava account.",
      },
      { status: 500 }
    );
  }
}
