/** The fields History charts: how each reads a day, and how its values print. */

import { formatHoursMinutes, formatTimeForDisplay } from "../../ui/time";
import type { DaySummary } from "./daySummary";

export type HistoryMetricId = "milk" | "naps" | "nightSleep" | "wakeTime" | "bedtime" | "pumped";

/** amount = ounces, duration = minutes, clock = time of day (TimeMin). */
export type MetricKind = "amount" | "duration" | "clock";

/** Which event family the metric belongs to; picks the mark color. */
export type MetricTone = "feed" | "sleep" | "pump";

export type HistoryMetric = {
  id: HistoryMetricId;
  label: string;
  kind: MetricKind;
  tone: MetricTone;
  /** The day's value, or null when nothing was logged for this field. */
  value: (summary: DaySummary) => number | null;
  format: (value: number) => string;
  /** A secondary count for the day ("5 bottles"), where one exists. */
  detail: (summary: DaySummary) => string | null;
};

function formatOz(value: number): string {
  return `${Math.round(value * 10) / 10} oz`;
}

function formatDuration(value: number): string {
  return formatHoursMinutes(Math.round(value));
}

function formatClock(value: number): string {
  return formatTimeForDisplay(Math.round(value));
}

function count(n: number, singular: string): string {
  return `${n} ${singular}${n === 1 ? "" : "s"}`;
}

const noDetail = () => null;

export const HISTORY_METRICS: readonly HistoryMetric[] = [
  {
    id: "milk",
    label: "Milk",
    kind: "amount",
    tone: "feed",
    value: (s) => (s.bottleCount > 0 ? s.bottleOz : null),
    format: formatOz,
    detail: (s) => (s.bottleCount > 0 ? count(s.bottleCount, "bottle") : null),
  },
  {
    id: "naps",
    label: "Nap time",
    kind: "duration",
    tone: "sleep",
    value: (s) => (s.napCount > 0 ? s.napMinutes : null),
    format: formatDuration,
    detail: (s) => (s.napCount > 0 ? count(s.napCount, "nap") : null),
  },
  {
    id: "nightSleep",
    label: "Night sleep",
    kind: "duration",
    tone: "sleep",
    value: (s) => s.nightSleepMinutes,
    format: formatDuration,
    detail: noDetail,
  },
  {
    id: "wakeTime",
    label: "Wake-up",
    kind: "clock",
    tone: "sleep",
    value: (s) => s.wakeTime,
    format: formatClock,
    detail: noDetail,
  },
  {
    id: "bedtime",
    label: "Bedtime",
    kind: "clock",
    tone: "sleep",
    value: (s) => s.bedtime,
    format: formatClock,
    detail: noDetail,
  },
  {
    id: "pumped",
    label: "Pumped",
    kind: "amount",
    tone: "pump",
    value: (s) => (s.pumpCount > 0 ? s.pumpOz : null),
    format: formatOz,
    detail: (s) => (s.pumpCount > 0 ? count(s.pumpCount, "session") : null),
  },
];

export function metricById(id: string): HistoryMetric | undefined {
  return HISTORY_METRICS.find((m) => m.id === id);
}
