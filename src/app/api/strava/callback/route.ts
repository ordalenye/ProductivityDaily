import { NextResponse } from "next/server";
import {
  exchangeStravaAuthCode,
  getAppBaseUrl,
  saveStravaConnectionForUser,
  syncStravaActivitiesForUser,
  verifyStravaOAuthState,
} from "@/lib/stravaServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const baseUrl = getAppBaseUrl(request);
  const errorParam = url.searchParams.get("error");
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");

  if (errorParam) {
    return NextResponse.redirect(
      `${baseUrl}/?module=fitness&strava=denied`
    );
  }

  if (!code || !state) {
    return NextResponse.redirect(
      `${baseUrl}/?module=fitness&strava=error`
    );
  }

  const userId = verifyStravaOAuthState(state);
  if (!userId) {
    return NextResponse.redirect(
      `${baseUrl}/?module=fitness&strava=expired`
    );
  }

  try {
    const tokenRes = await exchangeStravaAuthCode(code);
    await saveStravaConnectionForUser(userId, tokenRes);
    // Initial sync of recent workouts (best effort so callback never fails if rate-limited)
    await syncStravaActivitiesForUser(userId).catch(() => {});

    return NextResponse.redirect(
      `${baseUrl}/?module=fitness&strava=connected`
    );
  } catch (err) {
    console.error("Strava OAuth callback failed:", err);
    const reason = encodeURIComponent(
      err instanceof Error ? err.message.slice(0, 140) : "Unknown callback error"
    );
    return NextResponse.redirect(
      `${baseUrl}/?module=fitness&strava=error&reason=${reason}`
    );
  }
}
