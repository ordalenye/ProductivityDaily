import { NextResponse } from "next/server";
import {
  createStravaOAuthState,
  getAppBaseUrl,
  isStravaConfigured,
  verifyUserIdFromRequest,
} from "@/lib/stravaServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    if (!isStravaConfigured()) {
      return NextResponse.json(
        {
          configured: false,
          error:
            "Strava API credentials are not configured yet. Add STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET in Vercel Environment Variables and redeploy.",
        },
        { status: 503 }
      );
    }

    const userId = await verifyUserIdFromRequest(request);
    if (!userId) {
      return NextResponse.json(
        {
          error:
            "Could not verify your login session. Try signing out and back in.",
        },
        { status: 401 }
      );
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
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? `Strava auth init failed: ${err.message}`
            : "Strava auth init failed.",
      },
      { status: 500 }
    );
  }
}
