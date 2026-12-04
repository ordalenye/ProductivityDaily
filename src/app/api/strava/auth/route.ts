import { NextResponse } from "next/server";
import { verifyRequestUserId } from "@/lib/firebaseAdmin";
import {
  createStravaOAuthState,
  getAppBaseUrl,
  isStravaConfigured,
} from "@/lib/stravaServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isStravaConfigured()) {
    return NextResponse.json(
      {
        configured: false,
        error:
          "Strava API credentials are not configured yet. Add STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET to .env.local.",
      },
      { status: 503 }
    );
  }

  const userId = await verifyRequestUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const clientId = process.env.STRAVA_CLIENT_ID!.trim();
  const baseUrl = getAppBaseUrl(request);
  const redirectUri = `${baseUrl}/api/strava/callback`;
  const state = createStravaOAuthState(userId);

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    approval_prompt: "auto",
    scope: "read,activity:read_all",
    state,
  });

  return NextResponse.json({
    configured: true,
    authorizeUrl: `https://www.strava.com/oauth/authorize?${params.toString()}`,
  });
}
