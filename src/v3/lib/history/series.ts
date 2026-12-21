/** Date ranges and chart series over day summaries. Pure; dates are ISO "YYYY-MM-DD". */

import type { DaySummary } from "./daySummary";
import type { HistoryMetric } from "./metrics";

const MS_PER_DAY = 86_400_000;

// UTC arithmetic keeps calendar math clear of daylight-saving shifts.
function toUtc(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1);
}

function fromUtc(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  return fromUtc(toUtc(date) + days * MS_PER_DAY);
}

/** Number of calendar days from `from` to `to`, counting both ends. */
export function daysInclusive(from: string, to: string): number {
  return Math.round((toUtc(to) - toUtc(from)) / MS_PER_DAY) + 1;
}

const MONTH_DAY = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
const WEEKDAY_MONTH_DAY = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

export function formatDay(date: string): string {
  return MONTH_DAY.format(toUtc(date));
}

export function formatWeekday(date: string): string {
  return WEEKDAY_MONTH_DAY.format(toUtc(date));
}

/** "Dec 1 - 7", "Nov 28 - Dec 4", or with years when the range crosses one. */
export function formatDateRange(from: string, to: string): string {
  if (from === to) return formatDay(from);
  const [fromYear, fromMonth] = from.split("-");
  const [toYear, toMonth] = to.split("-");
  if (fromYear !== toYear) {
    return `${formatDay(from)}, ${fromYear} - ${formatDay(to)}, ${toYear}`;
  }
  if (fromMonth === toMonth) return `${formatDay(from)} - ${Number(to.slice(8))}`;
  return `${formatDay(from)} - ${formatDay(to)}`;
}

// ---------------------------------------------------------------------------
// Ranges
// ---------------------------------------------------------------------------

export type RangePreset = "7" | "14" | "30" | "90" | "all";

export const RANGE_PRESETS: readonly { id: RangePreset; label: string; name: string }[] = [
  { id: "7", label: "7D", name: "Last 7 days" },
  { id: "14", label: "14D", name: "Last 14 days" },
  { id: "30", label: "30D", name: "Last 30 days" },
  { id: "90", label: "90D", name: "Last 90 days" },
  { id: "all", label: "All", name: "All history" },
];

export const DEFAULT_RANGE: RangePreset = "7";

export function isRangePreset(value: string | null | undefined): value is RangePreset {
  return RANGE_PRESETS.some((p) => p.id === value);
}

export type DateRange = { from: string; to: string };

/**
 * The closed date range a preset covers. It ends yesterday (today is still in
 * progress) and never starts before the child's first recorded day. Null when
 * no recorded day falls before today.
 */
export function resolveRange(
  preset: RangePreset,
  today: string,
  firstDate: string | null,
): DateRange | null {
  if (firstDate === null) return null;
  const to = addDays(today, -1);
  if (firstDate > to) return null;
  if (preset === "all") return { from: firstDate, to };
  const wanted = addDays(to, -(Number(preset) - 1));
  return { from: wanted < firstDate ? firstDate : wanted, to };
}

// ---------------------------------------------------------------------------
// Series
// ---------------------------------------------------------------------------

export type SeriesPoint = {
  /** First and last date the point covers; equal for a daily point. */
  from: string;
  to: string;
  /** The day's value, or the mean of the logged days in a week. Null = nothing logged. */
  value: number | null;
  loggedDays: number;
  /** Present on a daily point that has a recorded day behind it. */
  summary?: DaySummary;
};

export type Series = { granularity: "day" | "week"; points: SeriesPoint[] };

/** Ranges longer than this chart weekly averages, so marks stay readable on a phone. */
export const MAX_DAILY_POINTS = 45;

function dailyPoints(
  summaries: DaySummary[],
  range: DateRange,
  metric: HistoryMetric,
): SeriesPoint[] {
  const byDate = new Map(summaries.map((s) => [s.date, s]));
  const total = daysInclusive(range.from, range.to);
  const points: SeriesPoint[] = [];
  for (let i = 0; i < total; i++) {
    const date = addDays(range.from, i);
    const summary = byDate.get(date);
    const value = summary ? metric.value(summary) : null;
    points.push({
      from: date,
      to: date,
      value,
      loggedDays: value === null ? 0 : 1,
      ...(summary ? { summary } : {}),
    });
  }
  return points;
}

function mean(values: number[]): number {
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

/** Seven-day buckets aligned to the range end, so only the oldest bucket can be short. */
function weeklyPoints(daily: SeriesPoint[]): SeriesPoint[] {
  const weeks: SeriesPoint[] = [];
  for (let end = daily.length; end > 0; end -= 7) {
    const chunk = daily.slice(Math.max(0, end - 7), end);
    const values = chunk.flatMap((p) => (p.value === null ? [] : [p.value]));
    weeks.unshift({
      from: chunk[0]!.from,
      to: chunk.at(-1)!.to,
      value: values.length > 0 ? mean(values) : null,
      loggedDays: values.length,
    });
  }
  return weeks;
}

export function buildSeries(
  summaries: DaySummary[],
  range: DateRange,
  metric: HistoryMetric,
): Series {
  const daily = dailyPoints(summaries, range, metric);
  if (daily.length <= MAX_DAILY_POINTS) return { granularity: "day", points: daily };
  return { granularity: "week", points: weeklyPoints(daily) };
}

export type SeriesStats = {
  average: number;
  low: { value: number; date: string };
  high: { value: number; date: string };
  loggedDays: number;
  totalDays: number;
};

/** Per-day statistics over the range, whatever granularity the chart uses. */
export function seriesStats(
  summaries: DaySummary[],
  range: DateRange,
  metric: HistoryMetric,
): SeriesStats | null {
  const logged = dailyPoints(summaries, range, metric).flatMap((p) =>
    p.value === null ? [] : [{ value: p.value, date: p.from }],
  );
  if (logged.length === 0) return null;
  let low = logged[0]!;
  let high = logged[0]!;
  for (const point of logged) {
    if (point.value < low.value) low = point;
    if (point.value > high.value) high = point;
  }
  return {
    average: mean(logged.map((p) => p.value)),
    low,
    high,
    loggedDays: logged.length,
    totalDays: daysInclusive(range.from, range.to),
  };
}
