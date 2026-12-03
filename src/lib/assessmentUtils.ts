import type { Assessment, CountdownUnit } from "@/types/timetable";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Parses a YYYY-MM-DD string and HH:MM string into a local epoch timestamp (ms).
 */
export function getAssessmentDueTimestamp(
  dueDate: string,
  dueTime = "09:00"
): number {
  const [year, month, day] = dueDate.split("-").map(Number);
  const [hour = 9, minute = 0] = dueTime.split(":").map(Number);
  if (
    !Number.isFinite(year) ||
    !Number.isFinite(month) ||
    !Number.isFinite(day)
  ) {
    return Date.now();
  }
  return new Date(year, month - 1, day, hour, minute, 0, 0).getTime();
}

/**
 * Adds `days` calendar days to a YYYY-MM-DD string without DST drift.
 */
export function addDaysToIsoDate(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day + days));
  const y = utc.getUTCFullYear();
  const m = String(utc.getUTCMonth() + 1).padStart(2, "0");
  const d = String(utc.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Returns the signed calendar day difference: dueDate - todayIso.
 * 0 = due today, 1 = due tomorrow, -1 = 1 day overdue.
 */
export function getDaysUntilIsoDate(dueDate: string, todayIso: string): number {
  const [dy, dm, dd] = dueDate.split("-").map(Number);
  const [ty, tm, td] = todayIso.split("-").map(Number);
  const dueUtc = Date.UTC(dy, dm - 1, dd);
  const todayUtc = Date.UTC(ty, tm - 1, td);
  return Math.round((dueUtc - todayUtc) / MS_PER_DAY);
}

/**
 * Returns true when an active assessment is within its configured daily notification window
 * (including due today and overdue until it is marked done).
 */
export function isAssessmentInNotifyWindow(
  assessment: Assessment,
  todayIso: string
): boolean {
  if (assessment.completed || !assessment.notificationsEnabled) {
    return false;
  }
  const daysUntil = getDaysUntilIsoDate(assessment.dueDate, todayIso);
  return daysUntil <= Math.max(0, assessment.notifyDaysBefore);
}

export interface FormattedCountdown {
  primary: string;
  secondary: string;
  isOverdue: boolean;
}

/**
 * Formats the remaining (or overdue) duration according to the user's chosen countdown unit.
 */
export function formatCountdown(
  diffMs: number,
  unit: CountdownUnit
): FormattedCountdown {
  const isOverdue = diffMs <= 0;
  const absSeconds = Math.max(0, Math.floor(Math.abs(diffMs) / 1000));
  const totalMinutes = Math.floor(absSeconds / 60);
  const totalHours = Math.floor(absSeconds / 3600);
  const days = Math.floor(absSeconds / 86400);
  const remHours = Math.floor((absSeconds % 86400) / 3600);
  const remMinutes = Math.floor((absSeconds % 3600) / 60);
  const remSeconds = absSeconds % 60;

  const prefix = isOverdue ? "Overdue by " : "";

  switch (unit) {
    case "days-hours": {
      if (days > 0) {
        return {
          primary: `${prefix}${days}d ${remHours}h`,
          secondary: `${remMinutes}m ${String(remSeconds).padStart(2, "0")}s`,
          isOverdue,
        };
      }
      if (remHours > 0) {
        return {
          primary: `${prefix}${remHours}h ${remMinutes}m`,
          secondary: `${String(remSeconds).padStart(2, "0")}s`,
          isOverdue,
        };
      }
      return {
        primary: `${prefix}${remMinutes}m ${String(remSeconds).padStart(2, "0")}s`,
        secondary: isOverdue ? "Past due" : "Due very soon",
        isOverdue,
      };
    }
    case "hours": {
      return {
        primary: `${prefix}${totalHours.toLocaleString()} hr${totalHours === 1 ? "" : "s"}`,
        secondary: `${remMinutes}m ${String(remSeconds).padStart(2, "0")}s`,
        isOverdue,
      };
    }
    case "minutes": {
      return {
        primary: `${prefix}${totalMinutes.toLocaleString()} min`,
        secondary: `${String(remSeconds).padStart(2, "0")}s`,
        isOverdue,
      };
    }
    case "seconds": {
      return {
        primary: `${prefix}${absSeconds.toLocaleString()} sec`,
        secondary: isOverdue ? "Counting up" : "Live countdown",
        isOverdue,
      };
    }
  }
}

/**
 * Builds a concise daily reminder push notification for assessments currently in their
 * notification window. Returns null if no assessments need reminding today.
 */
export function formatAssessmentReminderNotification(
  assessments: Assessment[],
  todayIso: string
): { title: string; body: string; dueCount: number } | null {
  const due = assessments
    .filter((a) => isAssessmentInNotifyWindow(a, todayIso))
    .sort((a, b) =>
      `${a.dueDate}T${a.dueTime}`.localeCompare(`${b.dueDate}T${b.dueTime}`)
    );

  if (due.length === 0) return null;

  const summarizeOne = (a: Assessment) => {
    const days = getDaysUntilIsoDate(a.dueDate, todayIso);
    const label = a.moduleCode ? `${a.moduleCode} ${a.title}` : a.title;
    if (days < 0) {
      const overdue = Math.abs(days);
      return `${label} (${overdue}d overdue)`;
    }
    if (days === 0) return `${label} (due today at ${a.dueTime})`;
    if (days === 1) return `${label} (due tomorrow)`;
    return `${label} (in ${days} days)`;
  };

  if (due.length === 1) {
    return {
      title: "Assessment Reminder · ProdDaily",
      body: `${summarizeOne(due[0])} — mark done once completed.`,
      dueCount: 1,
    };
  }

  const firstTwo = due.slice(0, 2).map(summarizeOne).join(" · ");
  const extra = due.length > 2 ? ` +${due.length - 2} more` : "";

  return {
    title: `${due.length} Assessment Reminders · ProdDaily`,
    body: `${firstTwo}${extra}`,
    dueCount: due.length,
  };
}
