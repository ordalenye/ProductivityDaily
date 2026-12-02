"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import type { TimetableSession } from "@/types/timetable";
import { SESSION_TYPE_ORDER, SESSION_TYPE_STYLES } from "./sessionStyles";

interface StatsTabProps {
  sessions: TimetableSession[];
}

function getPercent(attended: number, total: number): number {
  if (total === 0) return 0;
  return Math.round((attended / total) * 100);
}

function getHealthTextColor(percent: number): string {
  if (percent >= 80) return "text-emerald-300";
  if (percent >= 65) return "text-amber-300";
  return "text-rose-300";
}

export function StatsTab({ sessions }: StatsTabProps) {
  const [expandedModuleCode, setExpandedModuleCode] = useState<string | null>(
    null
  );

  const logged = sessions.filter(
    (s) => s.status !== "unmarked" && s.status !== "binned"
  );
  const attended = logged.filter((s) => s.status === "attended").length;
  const caughtUp = logged.filter((s) => s.status === "caught_up").length;
  const missed = logged.filter((s) => s.status === "missed").length;
  const totalLogged = logged.length;

  // Raw attendance counts live in-person attendance; caught-up completion tracks recovery of missed sessions
  const overallPercent = getPercent(attended, totalLogged);
  const coveredPercent = getPercent(attended + caughtUp, totalLogged);
  const totalMissedOrCaughtUp = missed + caughtUp;
  const catchUpCompletionPercent =
    totalMissedOrCaughtUp > 0
      ? getPercent(caughtUp, totalMissedOrCaughtUp)
      : 100;

  // SVG Ring math
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const strokeOffset =
    circumference - (overallPercent / 100) * circumference;

  // Breakdown by Session Type
  const byType = SESSION_TYPE_ORDER.map((type) => {
    const typeLogged = logged.filter((s) => s.type === type);
    const typeAttended = typeLogged.filter(
      (s) => s.status === "attended"
    ).length;
    const typeCaughtUp = typeLogged.filter(
      (s) => s.status === "caught_up"
    ).length;
    const total = typeLogged.length;
    const completed = typeAttended + typeCaughtUp;
    return {
      type,
      attended: typeAttended,
      caughtUp: typeCaughtUp,
      completed,
      total,
      attendedWidth: total > 0 ? (typeAttended / total) * 100 : 0,
      caughtUpWidth: total > 0 ? (typeCaughtUp / total) * 100 : 0,
      percent: getPercent(completed, total),
    };
  });

  // Breakdown by Module / Course
  const moduleMap = new Map<
    string,
    {
      code: string;
      name: string;
      attended: number;
      caughtUp: number;
      missed: number;
      total: number;
    }
  >();

  for (const session of logged) {
    const existing = moduleMap.get(session.moduleCode) || {
      code: session.moduleCode,
      name: session.moduleName,
      attended: 0,
      caughtUp: 0,
      missed: 0,
      total: 0,
    };

    existing.total += 1;
    if (session.status === "attended") existing.attended += 1;
    if (session.status === "caught_up") existing.caughtUp += 1;
    if (session.status === "missed") existing.missed += 1;

    moduleMap.set(session.moduleCode, existing);
  }

  const byModule = Array.from(moduleMap.values())
    .map((m) => {
      const completed = m.attended + m.caughtUp;
      const modSessions = logged.filter((s) => s.moduleCode === m.code);
      const typeBreakdown = SESSION_TYPE_ORDER.map((type) => {
        const typeSessions = modSessions.filter((s) => s.type === type);
        const typeAttended = typeSessions.filter(
          (s) => s.status === "attended"
        ).length;
        const typeCaughtUp = typeSessions.filter(
          (s) => s.status === "caught_up"
        ).length;
        const total = typeSessions.length;
        const typeCompleted = typeAttended + typeCaughtUp;
        return {
          type,
          attended: typeAttended,
          caughtUp: typeCaughtUp,
          completed: typeCompleted,
          total,
          attendedWidth: total > 0 ? (typeAttended / total) * 100 : 0,
          caughtUpWidth: total > 0 ? (typeCaughtUp / total) * 100 : 0,
          percent: getPercent(typeCompleted, total),
        };
      }).filter((t) => t.total > 0);

      return {
        ...m,
        completed,
        attendedWidth: m.total > 0 ? (m.attended / m.total) * 100 : 0,
        caughtUpWidth: m.total > 0 ? (m.caughtUp / m.total) * 100 : 0,
        percent: getPercent(completed, m.total),
        typeBreakdown,
      };
    })
    .sort((a, b) => b.percent - a.percent || a.code.localeCompare(b.code));

  return (
    <div className="space-y-5">
      {/* Header */}
      <header>
        <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
          Semester Overview
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-zinc-50">
          Attendance Stats
        </h1>
      </header>

      {/* Overall Attendance Hero Card */}
      <section className="rounded-2xl border border-white/[0.08] bg-zinc-900/80 p-5">
        <div className="flex items-center gap-5">
          {/* Circular Gauge */}
          <div className="relative flex h-28 w-28 shrink-0 items-center justify-center">
            <svg
              className="h-full w-full -rotate-90"
              viewBox="0 0 100 100"
              aria-hidden="true"
            >
              <circle
                cx="50"
                cy="50"
                r={radius}
                fill="none"
                stroke="rgba(255,255,255,0.08)"
                strokeWidth="9"
              />
              <circle
                cx="50"
                cy="50"
                r={radius}
                fill="none"
                stroke="url(#attendanceGradient)"
                strokeWidth="9"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeOffset}
                className="transition-all duration-500"
              />
              <defs>
                <linearGradient
                  id="attendanceGradient"
                  x1="0%"
                  y1="0%"
                  x2="100%"
                  y2="100%"
                >
                  <stop offset="0%" stopColor="#818cf8" />
                  <stop offset="100%" stopColor="#34d399" />
                </linearGradient>
              </defs>
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-2xl font-bold tabular-nums text-zinc-50">
                {overallPercent}%
              </span>
              <span className="text-[10px] font-medium uppercase tracking-wider text-zinc-400">
                Live
              </span>
            </div>
          </div>

          {/* Summary Metrics */}
          <div className="min-w-0 flex-1 space-y-2.5">
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">
                Raw Attendance
              </h2>
              <p className="mt-0.5 text-xs text-zinc-400">
                {attended} of {totalLogged} logged sessions attended live (
                <span className="text-sky-300">{coveredPercent}%</span> total
                coverage incl. caught-up)
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-0.5">
              <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-2 text-center">
                <p className="text-sm font-bold tabular-nums text-emerald-300">
                  {attended}
                </p>
                <p className="text-[10px] font-medium text-zinc-400">
                  Attended
                </p>
              </div>
              <div className="rounded-xl border border-sky-500/20 bg-sky-500/10 px-2.5 py-2 text-center">
                <p className="text-sm font-bold tabular-nums text-sky-300">
                  {caughtUp}
                </p>
                <p className="text-[10px] font-medium text-zinc-400">
                  Caught Up
                </p>
              </div>
              <div className="rounded-xl border border-rose-500/20 bg-rose-500/10 px-2.5 py-2 text-center">
                <p className="text-sm font-bold tabular-nums text-rose-300">
                  {missed}
                </p>
                <p className="text-[10px] font-medium text-zinc-400">Missed</p>
              </div>
            </div>
          </div>
        </div>

        {/* Caught-Up Completion Rate bar */}
        <div className="mt-4 border-t border-white/[0.06] pt-3.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-zinc-300">
              Caught-Up Completion Rate
            </span>
            <span className="font-semibold tabular-nums text-sky-300">
              {catchUpCompletionPercent}%{" "}
              <span className="font-normal text-zinc-400">
                ({caughtUp}/{totalMissedOrCaughtUp} recovered)
              </span>
            </span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-zinc-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-sky-400 to-emerald-400 transition-all duration-500"
              style={{ width: `${catchUpCompletionPercent}%` }}
            />
          </div>
        </div>
      </section>

      {/* Breakdown by Session Type */}
      <section className="rounded-2xl border border-white/[0.08] bg-zinc-900/80 p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-zinc-100">
            By Session Type
          </h2>
          <div className="flex items-center gap-3 text-[11px] text-zinc-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              Live
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-sky-400" />
              Caught up
            </span>
          </div>
        </div>

        <div className="mt-4 space-y-3.5">
          {byType.map((item) => {
            const style = SESSION_TYPE_STYLES[item.type];
            return (
              <div key={item.type} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span
                      className={`h-2 w-2 rounded-full ${style.dot}`}
                      aria-hidden="true"
                    />
                    <span className="font-medium text-zinc-200">
                      {item.type}
                    </span>
                    {item.caughtUp > 0 && (
                      <span className="text-[10px] text-sky-300/90">
                        +{item.caughtUp} caught up
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 tabular-nums">
                    <span className="text-zinc-400">
                      {item.completed}/{item.total}
                    </span>
                    <span className="w-9 text-right font-semibold text-zinc-100">
                      {item.percent}%
                    </span>
                  </div>
                </div>
                <div className="flex h-2 overflow-hidden rounded-full bg-zinc-800">
                  {item.attendedWidth > 0 && (
                    <div
                      className="h-full bg-emerald-400 transition-all duration-500"
                      style={{ width: `${item.attendedWidth}%` }}
                    />
                  )}
                  {item.caughtUpWidth > 0 && (
                    <div
                      className="h-full bg-sky-400 transition-all duration-500"
                      style={{ width: `${item.caughtUpWidth}%` }}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Breakdown by Module / Course */}
      <section className="rounded-2xl border border-white/[0.08] bg-zinc-900/80 p-5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">
              By Module / Course
            </h2>
            <p className="mt-0.5 text-[11px] text-zinc-500">
              Tap a module to view its session type breakdown
            </p>
          </div>
          <span className="shrink-0 text-[11px] text-zinc-400">
            {byModule.length} module{byModule.length === 1 ? "" : "s"}
          </span>
        </div>

        <div className="mt-4 space-y-2.5">
          {byModule.map((mod) => {
            const isExpanded = expandedModuleCode === mod.code;

            return (
              <div
                key={mod.code}
                className={`rounded-xl border transition-colors ${
                  isExpanded
                    ? "border-indigo-400/30 bg-zinc-950/60"
                    : "border-white/[0.05] bg-zinc-950/30 hover:border-white/10"
                }`}
              >
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  onClick={() =>
                    setExpandedModuleCode((prev) =>
                      prev === mod.code ? null : mod.code
                    )
                  }
                  className="w-full space-y-1.5 p-3 text-left transition active:scale-[0.99]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center">
                      <span className="shrink-0 rounded bg-zinc-800 px-1.5 py-0.5 text-[11px] font-semibold text-zinc-200">
                        {mod.code}
                      </span>
                      <span className="ml-2 truncate text-xs font-medium text-zinc-300">
                        {mod.name}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span
                        className={`text-xs font-bold tabular-nums ${getHealthTextColor(
                          mod.percent
                        )}`}
                      >
                        {mod.percent}%
                      </span>
                      <ChevronDown
                        className={`h-3.5 w-3.5 text-zinc-500 transition-transform duration-200 ${
                          isExpanded ? "rotate-180 text-indigo-300" : ""
                        }`}
                      />
                    </div>
                  </div>

                  <div className="flex h-2 overflow-hidden rounded-full bg-zinc-800">
                    {mod.attendedWidth > 0 && (
                      <div
                        className="h-full bg-emerald-400 transition-all duration-500"
                        style={{ width: `${mod.attendedWidth}%` }}
                      />
                    )}
                    {mod.caughtUpWidth > 0 && (
                      <div
                        className="h-full bg-sky-400 transition-all duration-500"
                        style={{ width: `${mod.caughtUpWidth}%` }}
                      />
                    )}
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-zinc-400">
                    <span>
                      {mod.completed}/{mod.total} completed
                      {mod.caughtUp > 0
                        ? ` (${mod.attended} live · ${mod.caughtUp} caught up)`
                        : ""}
                    </span>
                    {mod.missed > 0 ? (
                      <span className="text-rose-300/90">
                        {mod.missed} in Catch-Up
                      </span>
                    ) : (
                      <span className="text-emerald-400/90">On track</span>
                    )}
                  </div>
                </button>

                {isExpanded && mod.typeBreakdown.length > 0 && (
                  <div className="border-t border-white/[0.06] px-3 pb-3 pt-2.5">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                        Session Type Breakdown
                      </span>
                      <div className="flex items-center gap-2.5 text-[10px] text-zinc-500">
                        <span className="inline-flex items-center gap-1">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                          Live
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />
                          Caught up
                        </span>
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      {mod.typeBreakdown.map((item) => {
                        const style = SESSION_TYPE_STYLES[item.type];
                        return (
                          <div key={item.type} className="space-y-1">
                            <div className="flex items-center justify-between text-[11px]">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`h-1.5 w-1.5 rounded-full ${style.dot}`}
                                  aria-hidden="true"
                                />
                                <span className="font-medium text-zinc-300">
                                  {item.type}
                                </span>
                                {item.caughtUp > 0 && (
                                  <span className="text-[10px] text-sky-300/90">
                                    +{item.caughtUp} caught up
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-2 tabular-nums">
                                <span className="text-zinc-400">
                                  {item.completed}/{item.total}
                                </span>
                                <span className="w-8 text-right font-semibold text-zinc-200">
                                  {item.percent}%
                                </span>
                              </div>
                            </div>
                            <div className="flex h-1.5 overflow-hidden rounded-full bg-zinc-800">
                              {item.attendedWidth > 0 && (
                                <div
                                  className="h-full bg-emerald-400 transition-all duration-500"
                                  style={{ width: `${item.attendedWidth}%` }}
                                />
                              )}
                              {item.caughtUpWidth > 0 && (
                                <div
                                  className="h-full bg-sky-400 transition-all duration-500"
                                  style={{ width: `${item.caughtUpWidth}%` }}
                                />
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
