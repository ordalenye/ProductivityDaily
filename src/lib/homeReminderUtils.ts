import { getDaysUntilIsoDate } from "@/lib/assessmentUtils";
import type { HomeReminder } from "@/types/timetable";

export type ReminderBucket = "overdue" | "today" | "upcoming" | "anytime";

/**
 * Classifies an active reminder relative to todayIso.
 */
export function getReminderBucket(
  reminder: HomeReminder,
  todayIso: string
): ReminderBucket {
  if (!reminder.dueDate) return "anytime";
  const diff = getDaysUntilIsoDate(reminder.dueDate, todayIso);
  if (diff < 0) return "overdue";
  if (diff === 0) return "today";
  return "upcoming";
}

/**
 * Returns true if an active reminder is due today or overdue and has alerts enabled.
 */
export function isReminderDueForNotification(
  reminder: HomeReminder,
  todayIso: string
): boolean {
  if (reminder.completed || !reminder.notificationsEnabled) return false;
  if (!reminder.dueDate) return false;
  return getDaysUntilIsoDate(reminder.dueDate, todayIso) <= 0;
}

const PRIORITY_RANK = {
  high: 0,
  normal: 1,
  low: 2,
} as const;

/**
 * Sorts active reminders: overdue/dated soonest first, then undated by priority & recency.
 */
export function sortActiveReminders(reminders: HomeReminder[]): HomeReminder[] {
  return [...reminders].sort((a, b) => {
    const aHasDate = Boolean(a.dueDate);
    const bHasDate = Boolean(b.dueDate);

    if (aHasDate && bHasDate) {
      const aKey = `${a.dueDate}T${a.dueTime || "23:59"}`;
      const bKey = `${b.dueDate}T${b.dueTime || "23:59"}`;
      if (aKey !== bKey) return aKey.localeCompare(bKey);
    } else if (aHasDate !== bHasDate) {
      return aHasDate ? -1 : 1;
    }

    const pDiff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
    if (pDiff !== 0) return pDiff;

    return b.createdAt.localeCompare(a.createdAt);
  });
}

/**
 * Builds a concise daily push notification for Home reminders due today or overdue.
 * Returns null if no reminders need alerting today.
 */
export function formatHomeReminderNotification(
  reminders: HomeReminder[],
  todayIso: string
): { title: string; body: string; dueCount: number } | null {
  const due = sortActiveReminders(
    reminders.filter((r) => isReminderDueForNotification(r, todayIso))
  );

  if (due.length === 0) return null;

  const summarizeOne = (r: HomeReminder) => {
    const days = r.dueDate ? getDaysUntilIsoDate(r.dueDate, todayIso) : 0;
    if (days < 0) {
      const overdue = Math.abs(days);
      return `${r.title} (${overdue}d overdue)`;
    }
    if (r.dueTime) {
      return `${r.title} (today at ${r.dueTime})`;
    }
    return `${r.title} (today)`;
  };

  if (due.length === 1) {
    return {
      title: "Home Reminder · ProdDaily",
      body: summarizeOne(due[0]),
      dueCount: 1,
    };
  }

  const firstTwo = due.slice(0, 2).map(summarizeOne).join(" · ");
  const extra = due.length > 2 ? ` +${due.length - 2} more` : "";

  return {
    title: `${due.length} Home Reminders · ProdDaily`,
    body: `${firstTwo}${extra}`,
    dueCount: due.length,
  };
}
