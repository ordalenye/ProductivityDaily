import type { SessionType } from "@/types/timetable";

export const SESSION_TYPE_ORDER: SessionType[] = [
  "Lecture",
  "Tutorial",
  "Workshop",
  "Lab",
  "Other",
];

export const SESSION_TYPE_STYLES: Record<
  SessionType,
  {
    badge: string;
    bar: string;
    dot: string;
  }
> = {
  Lecture: {
    badge: "bg-indigo-500/15 text-indigo-300 border-indigo-400/25",
    bar: "bg-indigo-400",
    dot: "bg-indigo-400",
  },
  Tutorial: {
    badge: "bg-sky-500/15 text-sky-300 border-sky-400/25",
    bar: "bg-sky-400",
    dot: "bg-sky-400",
  },
  Workshop: {
    badge: "bg-amber-500/15 text-amber-300 border-amber-400/25",
    bar: "bg-amber-400",
    dot: "bg-amber-400",
  },
  Lab: {
    badge: "bg-emerald-500/15 text-emerald-300 border-emerald-400/25",
    bar: "bg-emerald-400",
    dot: "bg-emerald-400",
  },
  Other: {
    badge: "bg-zinc-500/20 text-zinc-300 border-zinc-400/25",
    bar: "bg-zinc-400",
    dot: "bg-zinc-400",
  },
};
