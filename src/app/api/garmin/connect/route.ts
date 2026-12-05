import { NextResponse } from "next/server";
import { verifyUserIdFromRequest } from "@/lib/stravaServer";
import { connectGarminForUser } from "@/lib/garminServer";
import type { GarminRegion } from "@/types/timetable";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  const userId = await verifyUserIdFromRequest(request);
  if (!userId) {
    return NextResponse.json(
      { error: "Could not verify your login session. Try signing out and back in." },
      { status: 401 }
    );
  }

  let body: { apiKey?: string; region?: string } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { error: "Invalid request payload." },
      { status: 400 }
    );
  }

  const apiKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
  if (!apiKey) {
    return NextResponse.json(
      { error: "Please paste your Garmin Personal API Key." },
      { status: 400 }
    );
  }

  const region: GarminRegion = body.region === "cn" ? "cn" : "global";

  try {
    const result = await connectGarminForUser(userId, apiKey, region);
    return NextResponse.json({
      ok: true,
      connection: result.connection,
      metrics: result.metrics,
      warnings: result.warnings,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to connect Garmin account.",
      },
      { status: 400 }
    );
  }
}
