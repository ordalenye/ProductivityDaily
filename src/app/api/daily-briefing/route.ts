import { NextResponse } from "next/server";
import { getAdminFirestore } from "@/lib/firebaseAdmin";
import { toFirestoreDocId } from "@/lib/firestoreStore";
import { parseIcsFeed } from "@/lib/icsParser";
import {
  mergeSyncedSessions,
  normalizeAttendanceStatus,
} from "@/lib/mergeSessions";
import {
  formatDailyBriefing,
  getTodayISO,
  isWebPushConfigured,
  sendWebPushNotification,
} from "@/lib/webPush";
import { formatAssessmentReminderNotification } from "@/lib/assessmentUtils";
import { formatHomeReminderNotification } from "@/lib/homeReminderUtils";
import {
  formatFitnessBriefingNudge,
  formatGarminBriefingNudge,
  normalizeFitnessGoals,
} from "@/lib/fitnessUtils";
import { syncGarminMetricsForUser } from "@/lib/garminServer";
import type {
  Assessment,
  GarminDailyMetrics,
  HomeReminder,
  ReminderPriority,
  StravaActivity,
  TimetableSession,
  UserSettingsDoc,
} from "@/types/timetable";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isAuthorizedCronRequest(request: Request): boolean {
  const expected = process.env.CRON_SECRET;
  if (!expected) return false;

  const authHeader = request.headers.get("authorization");
  if (authHeader === `Bearer ${expected}`) return true;

  const cronHeader = request.headers.get("x-cron-secret");
  if (cronHeader === expected) return true;

  return false;
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): Partial<T> {
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) cleaned[key] = value;
  }
  return cleaned as Partial<T>;
}

async function handleDailyBriefing(request: Request) {
  if (!process.env.CRON_SECRET) {
    return NextResponse.json(
      { error: "CRON_SECRET is not configured on the server." },
      { status: 500 }
    );
  }

  if (!isAuthorizedCronRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isWebPushConfigured()) {
    return NextResponse.json(
      { error: "VAPID keys are not configured on the server." },
      { status: 500 }
    );
  }

  const db = getAdminFirestore();
  if (!db) {
    return NextResponse.json(
      { error: "Firebase Admin is not configured on the server." },
      { status: 500 }
    );
  }

  try {
    const usersSnap = await db.collection("users").get();
    const todayIso = getTodayISO();
    const results: Array<{
      userId: string;
      sent: boolean;
      resyncedCount: number;
      assessmentRemindersCount: number;
      homeRemindersCount: number;
      error?: string;
    }> = [];

    for (const userDoc of usersSnap.docs) {
      const userId = userDoc.id;
      const settings = userDoc.data() as Partial<UserSettingsDoc>;
      const subscription = settings.pushSubscription ?? null;

      if (!subscription) {
        continue;
      }

      try {
        const sessionsSnap = await userDoc.ref.collection("sessions").get();
        let sessions: TimetableSession[] = [];
        sessionsSnap.forEach((docSnap) => {
          const data = docSnap.data() as Partial<TimetableSession>;
          if (!data.id || !data.title || !data.date) return;
          sessions.push({
            id: data.id,
            uid: data.uid,
            moduleCode: data.moduleCode ?? "GEN",
            moduleName: data.moduleName ?? "General",
            title: data.title,
            type: data.type ?? "Other",
            date: data.date,
            startTime: data.startTime ?? "09:00",
            endTime: data.endTime ?? "10:00",
            startIso: data.startIso,
            endIso: data.endIso,
            location: data.location ?? "Location TBA",
            lecturer: data.lecturer ?? "",
            description: data.description,
            isRecurring: data.isRecurring,
            source: data.source,
            status: normalizeAttendanceStatus(data.status),
            notes: data.notes ?? "",
            resourceHint: data.resourceHint,
          });
        });

        let resyncedCount = 0;

        // Re-sync this user's saved Outlook .ics feed if configured
        const icsUrl = settings.icsUrl?.trim();
        if (icsUrl) {
          try {
            const normalizedUrl = icsUrl.replace(/^webcal:\/\//i, "https://");
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 15000);
            const res = await fetch(normalizedUrl, {
              method: "GET",
              headers: {
                Accept: "text/calendar, text/plain;q=0.9, */*;q=0.8",
                "User-Agent": "ProductivityDaily-DailyBriefing/1.0",
              },
              cache: "no-store",
              signal: controller.signal,
            });
            clearTimeout(timeoutId);

            if (res.ok) {
              const icsText = await res.text();
              if (icsText.includes("BEGIN:VCALENDAR")) {
                const parsed = parseIcsFeed(icsText);
                const { merged } = mergeSyncedSessions(sessions, parsed.events);
                sessions = merged;
                resyncedCount = parsed.events.length;

                const nowIso = new Date().toISOString();
                const CHUNK_SIZE = 450;
                for (let i = 0; i < merged.length; i += CHUNK_SIZE) {
                  const chunk = merged.slice(i, i + CHUNK_SIZE);
                  const batch = db.batch();
                  for (const item of chunk) {
                    const ref = userDoc.ref
                      .collection("sessions")
                      .doc(toFirestoreDocId(item.id));
                    batch.set(
                      ref,
                      stripUndefined({
                        ...item,
                        notes: item.notes ?? "",
                        updatedAt: nowIso,
                      }),
                      { merge: true }
                    );
                  }
                  await batch.commit();
                }

                const nowLabel = `Auto-synced at ${new Date().toLocaleTimeString(
                  "en-GB",
                  { hour: "2-digit", minute: "2-digit", timeZone: "UTC" }
                )} UTC`;
                await userDoc.ref.set(
                  { lastSyncedAt: nowLabel, updatedAt: nowIso },
                  { merge: true }
                );
              }
            }
          } catch {
            // Continue with existing sessions if ICS fetch temporarily fails
          }
        }

        const briefing = formatDailyBriefing(sessions, todayIso);

        // Append Strava fitness nudge if user has synced workouts
        let briefingBody = briefing.body;
        try {
          const fitnessSnap = await userDoc.ref
            .collection("fitnessActivities")
            .get();
          const fitnessActivities: StravaActivity[] = [];
          fitnessSnap.forEach((docSnap) => {
            const d = docSnap.data() as Partial<StravaActivity>;
            if (!d.id || !d.name || !d.date) return;
            fitnessActivities.push({
              id: d.id,
              stravaId: d.stravaId,
              name: d.name,
              sportType: d.sportType ?? "Workout",
              date: d.date,
              startTime: d.startTime ?? "08:00",
              endTime: d.endTime ?? "09:00",
              startDateIso: d.startDateIso ?? `${d.date}T08:00:00`,
              movingTimeSeconds: d.movingTimeSeconds ?? 0,
              elapsedTimeSeconds: d.elapsedTimeSeconds ?? 0,
              distanceMeters: d.distanceMeters ?? 0,
              totalElevationGain: d.totalElevationGain ?? 0,
              source: d.source === "demo" ? "demo" : "strava",
            });
          });
          const fitnessGoals = normalizeFitnessGoals(settings.fitnessGoals);
          const fitnessNudge = formatFitnessBriefingNudge(
            fitnessActivities,
            fitnessGoals,
            todayIso
          );
          if (fitnessNudge) {
            briefingBody = `${briefingBody} · ${fitnessNudge}`;
          }
        } catch {
          // Continue with standard briefing if fitness lookup fails
        }

        // Append Garmin recovery summary if user has Garmin connected or synced metrics
        try {
          let garminMetrics: GarminDailyMetrics[] = [];
          if (settings.garmin?.connected) {
            try {
              const synced = await syncGarminMetricsForUser(userId, {
                daysBack: 2,
              });
              garminMetrics = synced.metrics;
            } catch {
              // Fall back to cached Firestore metrics if Garmin API is temporarily unreachable
            }
          }
          if (garminMetrics.length === 0) {
            const garminSnap = await userDoc.ref
              .collection("garminDaily")
              .get();
            garminSnap.forEach((docSnap) => {
              const d = docSnap.data() as Partial<GarminDailyMetrics>;
              if (!d.date || d.source === "demo") return;
              garminMetrics.push(d as GarminDailyMetrics);
            });
          }
          const garminNudge = formatGarminBriefingNudge(
            garminMetrics,
            todayIso
          );
          if (garminNudge) {
            briefingBody = `${briefingBody} · ${garminNudge}`;
          }
        } catch {
          // Continue without Garmin summary if lookup fails
        }

        await sendWebPushNotification(subscription, {
          title: briefing.title,
          body: briefingBody,
          url: "/?module=university&tab=today",
          tag: `daily-briefing-${todayIso}`,
        });

        // Check active assessments within their daily notification window
        let assessmentRemindersCount = 0;
        try {
          const assessmentsSnap = await userDoc.ref
            .collection("assessments")
            .get();
          const assessments: Assessment[] = [];
          assessmentsSnap.forEach((docSnap) => {
            const data = docSnap.data() as Partial<Assessment>;
            if (!data.id || !data.title || !data.dueDate) return;
            assessments.push({
              id: data.id,
              title: data.title,
              moduleCode: data.moduleCode ?? "",
              dueDate: data.dueDate,
              dueTime: data.dueTime ?? "09:00",
              isRecurring: Boolean(data.isRecurring),
              recurrenceIntervalDays:
                typeof data.recurrenceIntervalDays === "number" &&
                data.recurrenceIntervalDays >= 1
                  ? Math.round(data.recurrenceIntervalDays)
                  : 7,
              notifyDaysBefore:
                typeof data.notifyDaysBefore === "number" &&
                data.notifyDaysBefore >= 0
                  ? Math.round(data.notifyDaysBefore)
                  : 3,
              notificationsEnabled: data.notificationsEnabled ?? true,
              completed: Boolean(data.completed),
              completedAt: data.completedAt,
              completedCount: data.completedCount ?? 0,
              notes: data.notes ?? "",
              createdAt: data.createdAt ?? new Date().toISOString(),
              updatedAt: data.updatedAt ?? new Date().toISOString(),
            });
          });

          const reminder = formatAssessmentReminderNotification(
            assessments,
            todayIso
          );
          if (reminder) {
            await sendWebPushNotification(subscription, {
              title: reminder.title,
              body: reminder.body,
              url: "/?module=university&tab=assessments",
              tag: `assessments-reminder-${todayIso}`,
            });
            assessmentRemindersCount = reminder.dueCount;
          }
        } catch {
          // Don't fail the daily briefing if assessment reminder lookup fails
        }

        // Check active Home reminders due today or overdue
        let homeRemindersCount = 0;
        try {
          const homeRemindersSnap = await userDoc.ref
            .collection("homeReminders")
            .get();
          const homeReminders: HomeReminder[] = [];
          homeRemindersSnap.forEach((docSnap) => {
            const data = docSnap.data() as Partial<HomeReminder>;
            if (!data.id || !data.title) return;
            const priority: ReminderPriority =
              data.priority === "high" ||
              data.priority === "low" ||
              data.priority === "normal"
                ? data.priority
                : "normal";
            homeReminders.push({
              id: data.id,
              title: data.title,
              notes: data.notes ?? "",
              dueDate: data.dueDate || undefined,
              dueTime: data.dueTime || undefined,
              category: data.category ?? "",
              priority,
              repeatIntervalDays:
                typeof data.repeatIntervalDays === "number" &&
                data.repeatIntervalDays >= 1
                  ? Math.round(data.repeatIntervalDays)
                  : undefined,
              notificationsEnabled: data.notificationsEnabled ?? true,
              completed: Boolean(data.completed),
              completedAt: data.completedAt,
              createdAt: data.createdAt ?? new Date().toISOString(),
              updatedAt: data.updatedAt ?? new Date().toISOString(),
            });
          });

          const homeReminderAlert = formatHomeReminderNotification(
            homeReminders,
            todayIso
          );
          if (homeReminderAlert) {
            await sendWebPushNotification(subscription, {
              title: homeReminderAlert.title,
              body: homeReminderAlert.body,
              url: "/?module=home",
              tag: `home-reminders-${todayIso}`,
            });
            homeRemindersCount = homeReminderAlert.dueCount;
          }
        } catch {
          // Don't fail the daily briefing if Home reminder lookup fails
        }

        results.push({
          userId,
          sent: true,
          resyncedCount,
          assessmentRemindersCount,
          homeRemindersCount,
        });
      } catch (err) {
        results.push({
          userId,
          sent: false,
          resyncedCount: 0,
          assessmentRemindersCount: 0,
          homeRemindersCount: 0,
          error: err instanceof Error ? err.message : "Push failed",
        });
      }
    }

    return NextResponse.json(
      {
        ok: true,
        todayIso,
        processedUsers: results.length,
        sentCount: results.filter((r) => r.sent).length,
        results,
      },
      { status: 200 }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? `Daily briefing failed: ${err.message}`
            : "Daily briefing failed.",
      },
      { status: 500 }
    );
  }
}

export async function GET(request: Request) {
  return handleDailyBriefing(request);
}

export async function POST(request: Request) {
  return handleDailyBriefing(request);
}
