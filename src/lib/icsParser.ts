import ical, {
  type ParameterValue,
  type VEvent,
} from "node-ical";
import type { SessionType, TimetableSession } from "@/types/timetable";

/**
 * Safely unwraps a node-ical ParameterValue (either a plain string or `{ val, params }`).
 */
export function extractIcalText(value?: ParameterValue | null): string {
  if (!value) return "";
  const raw = typeof value === "string" ? value : value.val ?? "";
  return raw
    .replace(/\\n/gi, "\n")
    .replace(/\\,/g, ",")
    .replace(/\\;/g, ";")
    .trim();
}

/**
 * Formats a Date into local YYYY-MM-DD and 24-hour HH:MM strings.
 * When `timeZone` is provided, formats in that IANA timezone; otherwise uses the runtime's local timezone.
 */
function formatDateParts(
  date: Date,
  timeZone?: string
): { date: string; time: string } {
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  const parts = formatter.formatToParts(date);
  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== "literal") {
      map[part.type] = part.value;
    }
  }

  const hour = map.hour === "24" ? "00" : map.hour;
  return {
    date: `${map.year}-${map.month}-${map.day}`,
    time: `${hour}:${map.minute}`,
  };
}

interface KeywordRule {
  type: SessionType;
  pattern: RegExp;
}

const SESSION_TYPE_RULES: KeywordRule[] = [
  {
    type: "Lab",
    pattern:
      /\b(lab|labs|laboratory|practical|practicals|prac|computer\s+lab|wet\s+lab)\b/i,
  },
  {
    type: "Workshop",
    pattern:
      /\b(workshop|workshops|wksp|wkshp|w\/s|studio|design\s+session|drop-?in\s+clinic)\b/i,
  },
  {
    type: "Tutorial",
    pattern:
      /\b(tutorial|tutorials|tut|tute|seminar|seminars|recitation|problem\s+class|examples?\s+class|supervision)\b/i,
  },
  {
    type: "Lecture",
    pattern: /\b(lecture|lectures|lect|lec|plenary|keynote)\b/i,
  },
];

/**
 * Categorizes an event into Lecture, Tutorial, Workshop, Lab, or Other.
 * Prioritizes keywords found in the title; falls back to the description if none match.
 * When multiple keywords match the same text, prefers the earliest explicit match.
 */
export function categorizeSessionType(
  title: string,
  description = ""
): SessionType {
  const findBestMatch = (text: string): SessionType | null => {
    if (!text) return null;
    let best: { type: SessionType; index: number } | null = null;

    for (const rule of SESSION_TYPE_RULES) {
      const match = rule.pattern.exec(text);
      if (match && (best === null || match.index < best.index)) {
        best = { type: rule.type, index: match.index };
      }
    }
    return best ? best.type : null;
  };

  return (
    findBestMatch(title) ??
    findBestMatch(description) ??
    "Other"
  );
}

/**
 * Extracts module/course code and human-readable module name from event title/description.
 * Supports common university formats:
 *   - "COMP301 - Distributed Systems (Lecture)"
 *   - "[DATA308] Applied Machine Learning: Lab 4"
 *   - "CS-204/Tutorial/02"
 *   - "MATH 214 Linear Algebra Lect"
 *   - "Distributed Systems - Lecture 3" (name-only fallback)
 */
export function extractModuleInfo(
  title: string,
  description = ""
): { moduleCode: string; moduleName: string; cleanTitle: string } {
  const normalizedTitle = title.replace(/\s+/g, " ").trim();

  // Match typical course/module codes like COMP301, CS-204, MATH 101, INFR11145, ECMM422A
  const codeRegex = /\b([A-Z]{2,6}[- ]?\d{3,5}[A-Z]?)\b/;

  const titleCodeMatch = codeRegex.exec(normalizedTitle);
  const descCodeMatch = !titleCodeMatch ? codeRegex.exec(description) : null;
  const rawCode = titleCodeMatch?.[1] ?? descCodeMatch?.[1] ?? null;
  const moduleCode = rawCode ? rawCode.replace(/\s+/g, "").toUpperCase() : "";

  // Try extracting an explicit "Module:" or "Course:" line from description
  const descModuleMatch =
    /(?:^|\n)\s*(?:module|course|unit|subject)\s*[:\-]\s*([^\n]+)/i.exec(
      description
    );
  const descModuleName = descModuleMatch?.[1]?.trim() ?? "";

  // Strip the module code (and surrounding brackets/separators) from the title to inspect remainder
  let remainder = normalizedTitle;
  if (rawCode) {
    const escaped = rawCode.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    remainder = remainder
      .replace(new RegExp(`^[\\[\\(]?${escaped}[\\]\\)]?\\s*[:\\-\\/|]?\\s*`, "i"), "")
      .replace(new RegExp(`\\s*[\\[\\(]?${escaped}[\\]\\)]?\\s*$`, "i"), "")
      .trim();
  }

  // Strip trailing session type labels like "(Lecture)", "- Tut 01", "/Wksp/02"
  const stripTypeSuffix = (input: string): string =>
    input
      .replace(
        /\s*[\(\[]\s*(?:lecture|lect|lec|tutorial|tut|tute|workshop|wksp|wkshp|lab|laboratory|practical|prac|seminar)(?:\s+\w+)?\s*[\)\]]\s*$/i,
        ""
      )
      .replace(
        /\s*(?:[-:|\/])\s*(?:lecture|lect|lec|tutorial|tut|tute|workshop|wksp|wkshp|lab|laboratory|practical|prac|seminar)(?:\s+[\w#.-]+)*\s*$/i,
        ""
      )
      .replace(
        /^(?:lecture|lect|lec|tutorial|tut|tute|workshop|wksp|wkshp|lab|laboratory|practical|prac|seminar)\s*(?:\d+\s*)?[:\-|\/]\s*/i,
        ""
      )
      .trim();

  // Derive module name
  let moduleName = descModuleName;
  if (!moduleName) {
    const firstSegment = remainder.split(/\s*(?:[:|\/]|\s-\s)\s*/)[0] ?? "";
    const cleanedSegment = stripTypeSuffix(firstSegment);

    if (
      cleanedSegment &&
      cleanedSegment.length >= 3 &&
      !/^(lecture|lect|lec|tutorial|tut|workshop|wksp|lab|practical|prac|group\s+\w+|week\s+\d+)$/i.test(
        cleanedSegment
      )
    ) {
      moduleName = cleanedSegment;
    } else {
      const cleanedFull = stripTypeSuffix(remainder);
      moduleName = cleanedFull || moduleCode || "General";
    }
  }

  // Build fallback moduleCode from moduleName if no formal code was present
  const finalCode =
    moduleCode ||
    (moduleName !== "General"
      ? moduleName
          .split(/\s+/)
          .filter((w) => /^[A-Za-z]/.test(w))
          .slice(0, 3)
          .map((w) => w[0])
          .join("")
          .toUpperCase()
          .padEnd(3, "X")
      : "GEN");

  const cleanTitle = remainder || normalizedTitle || "Untitled Session";

  return {
    moduleCode: finalCode,
    moduleName,
    cleanTitle,
  };
}

/**
 * Extracts a lecturer / staff name from description lines or the iCalendar organizer.
 */
function extractLecturer(event: VEvent, description: string): string {
  const descMatch =
    /(?:^|\n)\s*(?:lecturer|instructor|staff|tutor|presenter|teacher)\s*[:\-]\s*([^\n]+)/i.exec(
      description
    );
  if (descMatch?.[1]?.trim()) {
    return descMatch[1].trim();
  }

  const organizer = event.organizer;
  if (organizer) {
    if (typeof organizer === "string") {
      return organizer.replace(/^mailto:/i, "").trim();
    }
    if (organizer.params?.CN) {
      return organizer.params.CN.replace(/^"|"$/g, "").trim();
    }
    if (organizer.val) {
      return organizer.val.replace(/^mailto:/i, "").trim();
    }
  }

  return "";
}

function buildResourceHint(description: string): string | undefined {
  if (!description) return undefined;
  const firstMeaningfulLine = description
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(
      (line) =>
        line.length > 0 &&
        !/^(?:module|course|unit|subject|lecturer|instructor|staff|tutor)\s*[:\-]/i.test(
          line
        )
    );

  if (!firstMeaningfulLine) return undefined;
  return firstMeaningfulLine.length > 90
    ? `${firstMeaningfulLine.slice(0, 87)}...`
    : firstMeaningfulLine;
}

export interface ParseIcsOptions {
  /** Start of recurrence expansion window (defaults to 6 months ago) */
  from?: Date;
  /** End of recurrence expansion window (defaults to 6 months ahead) */
  to?: Date;
  /** Optional IANA timezone for formatting date/time labels */
  timeZone?: string;
}

export interface ParsedIcsResult {
  events: TimetableSession[];
  singleCount: number;
  recurringCount: number;
}

/**
 * Parses an ICS string with node-ical, properly expanding RRULE recurring events
 * (including EXDATE exclusions and RECURRENCE-ID overrides) alongside single events.
 */
export function parseIcsFeed(
  icsContent: string,
  options: ParseIcsOptions = {}
): ParsedIcsResult {
  const now = new Date();
  const from =
    options.from ??
    new Date(now.getFullYear(), now.getMonth() - 6, now.getDate(), 0, 0, 0);
  const to =
    options.to ??
    new Date(now.getFullYear(), now.getMonth() + 6, now.getDate(), 23, 59, 59);

  const parsed = ical.sync.parseICS(icsContent);
  const sessions: TimetableSession[] = [];
  const seenIds = new Set<string>();
  let singleCount = 0;
  let recurringCount = 0;

  const mapOccurrenceToSession = (
    vevent: VEvent,
    start: Date,
    end: Date,
    isRecurring: boolean,
    occurrenceKeyIso?: string
  ): TimetableSession | null => {
    if (vevent.status === "CANCELLED") return null;
    if (Number.isNaN(start.getTime())) return null;

    const safeEnd =
      end && !Number.isNaN(end.getTime()) && end.getTime() >= start.getTime()
        ? end
        : new Date(start.getTime() + 60 * 60 * 1000);

    const rawTitle = extractIcalText(vevent.summary) || "Untitled Session";
    const description = extractIcalText(vevent.description);
    const location = extractIcalText(vevent.location) || "Location TBA";
    const lecturer = extractLecturer(vevent, description);

    const type = categorizeSessionType(rawTitle, description);
    const { moduleCode, moduleName, cleanTitle } = extractModuleInfo(
      rawTitle,
      description
    );

    const startParts = formatDateParts(start, options.timeZone);
    const endParts = formatDateParts(safeEnd, options.timeZone);

    const uid = (vevent.uid || `${rawTitle}-${start.toISOString()}`).trim();
    const id = isRecurring
      ? `ics::${uid}::${occurrenceKeyIso ?? start.toISOString()}`
      : `ics::${uid}`;

    if (seenIds.has(id)) return null;
    seenIds.add(id);

    return {
      id,
      uid,
      moduleCode,
      moduleName,
      title: cleanTitle,
      type,
      date: startParts.date,
      startTime: startParts.time,
      endTime: endParts.time,
      startIso: start.toISOString(),
      endIso: safeEnd.toISOString(),
      location,
      lecturer,
      description: description || undefined,
      isRecurring,
      source: "ics",
      status: "unmarked",
      resourceHint: buildResourceHint(description),
    };
  };

  for (const component of Object.values(parsed)) {
    if (!component || component.type !== "VEVENT") continue;

    const vevent = component as VEvent;
    if (!vevent.start) continue;

    if (vevent.rrule) {
      try {
        const instances = ical.expandRecurringEvent(vevent, {
          from,
          to,
          includeOverrides: true,
          excludeExdates: true,
          maxIterations: 2000,
        });

        for (const instance of instances) {
          // Use recurrenceid when present so rescheduled override instances keep stable IDs
          const occurrenceKeyIso = (
            instance.event.recurrenceid ?? instance.start
          ).toISOString();

          const session = mapOccurrenceToSession(
            instance.event,
            instance.start,
            instance.end,
            true,
            occurrenceKeyIso
          );

          if (session) {
            sessions.push(session);
            recurringCount += 1;
          }
        }
      } catch {
        // Fallback: if an exotic RRULE fails expansion, include the base occurrence
        const baseEnd =
          vevent.end ?? new Date(vevent.start.getTime() + 60 * 60 * 1000);
        const session = mapOccurrenceToSession(
          vevent,
          vevent.start,
          baseEnd,
          true
        );
        if (session) {
          sessions.push(session);
          recurringCount += 1;
        }
      }
    } else {
      const end =
        vevent.end ?? new Date(vevent.start.getTime() + 60 * 60 * 1000);
      const session = mapOccurrenceToSession(vevent, vevent.start, end, false);
      if (session) {
        sessions.push(session);
        singleCount += 1;
      }
    }
  }

  sessions.sort((a, b) =>
    (a.startIso ?? `${a.date}T${a.startTime}`).localeCompare(
      b.startIso ?? `${b.date}T${b.startTime}`
    )
  );

  return {
    events: sessions,
    singleCount,
    recurringCount,
  };
}
