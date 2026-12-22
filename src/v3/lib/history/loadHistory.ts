/**
 * Loads a child's archived days over a range and reduces each to a DaySummary.
 *
 * Costs one query for the day docs plus one per day for its events. Days before
 * yesterday have no edit path, so their summaries are memoized for the session;
 * widening the range only reads the days not seen yet. Yesterday is reread, because
 * editing today's wake time still moves its bedtime.
 */

import type { Firestore } from "firebase/firestore";
import { getFirstArchivedDate, listArchivedDaysInRange } from "../../repositories/days";
import { listEvents } from "../../repositories/events";
import type { Day } from "../../schemas";
import { summarizeDay, type DaySummary } from "./daySummary";
import { addDays, resolveRange, type DateRange, type RangePreset } from "./series";

export type History = {
  range: DateRange;
  /** Date of the child's first archived day. */
  firstDate: string;
  /** Newest first; only days that have an archived doc. */
  summaries: DaySummary[];
};

const MAX_CONCURRENT_READS = 8;

const firstDateByChild = new Map<string, string>();
const summaryByDay = new Map<string, DaySummary>();

/** Test hook: the caches are module state. */
export function clearHistoryCache(): void {
  firstDateByChild.clear();
  summaryByDay.clear();
}

async function firstDateFor(db: Firestore, childId: string): Promise<string | null> {
  const cached = firstDateByChild.get(childId);
  if (cached !== undefined) return cached;
  const first = await getFirstArchivedDate(db, childId);
  // Null is not cached: the first rollover can happen while the app stays open.
  if (first !== null) firstDateByChild.set(childId, first);
  return first;
}

async function summariesFor(
  db: Firestore,
  childId: string,
  days: Day[],
  today: string,
): Promise<DaySummary[]> {
  const yesterday = addDays(today, -1);
  const results = new Array<DaySummary>(days.length);
  let next = 0;
  async function worker(): Promise<void> {
    while (next < days.length) {
      const index = next++;
      const day = days[index]!;
      const key = `${childId}/${day.id}`;
      let summary = summaryByDay.get(key);
      if (!summary) {
        summary = summarizeDay(day, await listEvents(db, childId, day.id));
        if (day.date < yesterday) summaryByDay.set(key, summary);
      }
      results[index] = summary;
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(MAX_CONCURRENT_READS, days.length) }, () => worker()),
  );
  return results;
}

/** Null when the child has no archived day before `today`. */
export async function loadHistory(
  db: Firestore,
  childId: string,
  preset: RangePreset,
  today: string,
): Promise<History | null> {
  const firstDate = await firstDateFor(db, childId);
  const range = resolveRange(preset, today, firstDate);
  if (range === null || firstDate === null) return null;
  const days = await listArchivedDaysInRange(db, childId, range);
  return { range, firstDate, summaries: await summariesFor(db, childId, days, today) };
}
