/**
 * When in the day naps happen, as a date by time-of-day grid. Pure.
 *
 * Each cell is the share of a NAP_STEP_MIN slot spent asleep: on a daily
 * column that is one day's coverage, on a weekly column the mean over the
 * days that logged a nap. A column with no logged nap is null, a gap.
 */

import type { DaySummary } from "./daySummary";
import { addDays, daysInclusive, MAX_DAILY_POINTS, type DateRange } from "./series";

export const NAP_STEP_MIN = 30;

/** Shown when the period holds no nap to size the window from. */
const DEFAULT_WINDOW = { startMin: 7 * 60, endMin: 19 * 60 };

export type NapColumn = {
  from: string;
  to: string;
  /** Days in the column that logged at least one nap. */
  loggedDays: number;
  /** One value in [0, 1] per row, top row first; null when nothing was logged. */
  cells: number[] | null;
};

export type NapGrid = {
  granularity: "day" | "week";
  startMin: number;
  endMin: number;
  columns: NapColumn[];
};

type Nap = DaySummary["naps"][number];

function windowFor(naps: Nap[]): { startMin: number; endMin: number } {
  if (naps.length === 0) return DEFAULT_WINDOW;
  const first = Math.min(...naps.map((n) => n.start));
  const last = Math.max(...naps.map((n) => n.end));
  return { startMin: Math.floor(first / 60) * 60, endMin: Math.ceil(last / 60) * 60 };
}

function dayCells(naps: Nap[], startMin: number, rows: number): number[] {
  const cells = new Array<number>(rows).fill(0);
  for (const nap of naps) {
    for (let r = 0; r < rows; r++) {
      const slotStart = startMin + r * NAP_STEP_MIN;
      const overlap = Math.min(nap.end, slotStart + NAP_STEP_MIN) - Math.max(nap.start, slotStart);
      if (overlap > 0) cells[r] = Math.min(1, cells[r]! + overlap / NAP_STEP_MIN);
    }
  }
  return cells;
}

export function buildNapGrid(summaries: DaySummary[], range: DateRange): NapGrid {
  const byDate = new Map(summaries.map((s) => [s.date, s]));
  const total = daysInclusive(range.from, range.to);
  const dates = Array.from({ length: total }, (_, i) => addDays(range.from, i));
  const inRange = dates.flatMap((d) => byDate.get(d)?.naps ?? []);
  const { startMin, endMin } = windowFor(inRange);
  const rows = (endMin - startMin) / NAP_STEP_MIN;

  const daily: NapColumn[] = dates.map((date) => {
    const naps = byDate.get(date)?.naps ?? [];
    return naps.length === 0
      ? { from: date, to: date, loggedDays: 0, cells: null }
      : { from: date, to: date, loggedDays: 1, cells: dayCells(naps, startMin, rows) };
  });
  if (daily.length <= MAX_DAILY_POINTS) {
    return { granularity: "day", startMin, endMin, columns: daily };
  }

  // Seven-day buckets aligned to the range end, matching the trend chart's weeks.
  const weeks: NapColumn[] = [];
  for (let end = daily.length; end > 0; end -= 7) {
    const chunk = daily.slice(Math.max(0, end - 7), end);
    const logged = chunk.flatMap((c) => (c.cells === null ? [] : [c.cells]));
    weeks.unshift({
      from: chunk[0]!.from,
      to: chunk.at(-1)!.to,
      loggedDays: logged.length,
      cells:
        logged.length === 0
          ? null
          : Array.from(
              { length: rows },
              (_, r) => logged.reduce((sum, cells) => sum + cells[r]!, 0) / logged.length,
            ),
    });
  }
  return { granularity: "week", startMin, endMin, columns: weeks };
}
