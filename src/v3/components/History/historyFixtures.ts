/** Shared fixtures for History component tests. */

import type { DaySummary } from "@/v3/lib/history/daySummary";
import { addDays } from "@/v3/lib/history/series";

export function aSummary(date: string, overrides: Partial<DaySummary> = {}): DaySummary {
  return {
    dayId: `day-${date}`,
    date,
    wakeTime: 6 * 60 + 45,
    bottleCount: 5,
    bottleOz: 24,
    napCount: 3,
    napMinutes: 180,
    naps: [
      { start: 9 * 60, end: 10 * 60 + 30 },
      { start: 13 * 60, end: 14 * 60 + 30 },
    ],
    bedtime: 19 * 60 + 15,
    nightSleepMinutes: 11 * 60,
    pumpCount: 4,
    pumpOz: 18,
    ...overrides,
  };
}

/** `count` consecutive logged days ending on `to`, newest first. */
export function summariesEnding(to: string, count: number): DaySummary[] {
  return Array.from({ length: count }, (_, i) =>
    aSummary(addDays(to, -i), { bottleOz: 20 + i, napMinutes: 150 + i * 10 }),
  );
}
