import { NextResponse } from "next/server";
import { parseIcsFeed } from "@/lib/icsParser";
import type { SyncCalendarResponse } from "@/types/timetable";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface SyncRequestBody {
  url?: string;
  timeZone?: string;
}

function normalizeCalendarUrl(rawUrl: string): URL {
  const trimmed = rawUrl.trim();
  const normalized = trimmed.replace(/^webcal:\/\//i, "https://");
  const parsed = new URL(normalized);

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("Calendar URL must use https://, http://, or webcal://.");
  }

  return parsed;
}

export async function POST(request: Request) {
  let body: SyncRequestBody;
  try {
    body = (await request.json()) as SyncRequestBody;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  if (!body.url || typeof body.url !== "string" || !body.url.trim()) {
    return NextResponse.json(
      { error: "Please provide a valid Outlook .ics calendar URL." },
      { status: 400 }
    );
  }

  let targetUrl: URL;
  try {
    targetUrl = normalizeCalendarUrl(body.url);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Invalid calendar URL format.",
      },
      { status: 400 }
    );
  }

  // Validate optional IANA timeZone if supplied by client
  let validatedTimeZone: string | undefined;
  if (body.timeZone && typeof body.timeZone === "string") {
    try {
      Intl.DateTimeFormat("en-GB", { timeZone: body.timeZone });
      validatedTimeZone = body.timeZone;
    } catch {
      validatedTimeZone = undefined;
    }
  }

  let icsText: string;
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);

    const response = await fetch(targetUrl.toString(), {
      method: "GET",
      headers: {
        Accept: "text/calendar, text/plain;q=0.9, */*;q=0.8",
        "User-Agent": "ProductivityDaily-CalendarSync/1.0",
      },
      cache: "no-store",
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      return NextResponse.json(
        {
          error: `Calendar server responded with HTTP ${response.status} (${response.statusText || "Fetch failed"}).`,
        },
        { status: 502 }
      );
    }

    icsText = await response.text();
  } catch (err) {
    const message =
      err instanceof Error && err.name === "AbortError"
        ? "Timed out while fetching the Outlook .ics feed (15s limit)."
        : "Could not fetch the calendar URL. Check the link and your network connection.";
    return NextResponse.json({ error: message }, { status: 502 });
  }

  if (!icsText.includes("BEGIN:VCALENDAR")) {
    return NextResponse.json(
      {
        error:
          "The URL did not return a valid iCalendar (.ics) file. Make sure you copied the Outlook ICS link, not the HTML link.",
      },
      { status: 422 }
    );
  }

  try {
    const { events, singleCount, recurringCount } = parseIcsFeed(icsText, {
      timeZone: validatedTimeZone,
    });

    const payload: SyncCalendarResponse = {
      syncedCount: events.length,
      singleCount,
      recurringCount,
      syncedAt: new Date().toISOString(),
      events,
    };

    return NextResponse.json(payload, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? `Failed to parse ICS feed: ${err.message}`
            : "Failed to parse the ICS calendar feed.",
      },
      { status: 500 }
    );
  }
}
