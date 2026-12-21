/** One archived day reduced to the numbers History charts. Pure; recorded events only. */

import type { Day, Event, TimeMin } from "../../schemas";
import { isRecorded } from "../../schemas";
import { dedupBySlotKey } from "../dedupBySlotKey";

export type DaySummary = {
  dayId: string;
  /** ISO "YYYY-MM-DD", from `Day.date`. */
  date: string;
  wakeTime: TimeMin | null;
  bottleCount: number;
  bottleOz: number;
  napCount: number;
  napMinutes: number;
  /** Recorded naps as [start, end) in the day's frame, earliest first. */
  naps: { start: TimeMin; end: TimeMin }[];
  /** Start of the recorded bedtime block, in the day's frame (may exceed 1440). */
  bedtime: TimeMin | null;
  nightSleepMinutes: number | null;
  /** Pump sessions that carry a recorded volume. */
  pumpCount: number;
  pumpOz: number;
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function summarizeDay(day: Day, events: Event[]): DaySummary {
  let bottleCount = 0;
  let bottleOz = 0;
  let napCount = 0;
  let napMinutes = 0;
  const naps: { start: TimeMin; end: TimeMin }[] = [];
  let bedtime: TimeMin | null = null;
  let nightSleepMinutes: number | null = null;
  let pumpCount = 0;
  let pumpOz = 0;

  // Duplicate docs for one slot survive on archived days; count each slot once, as the timeline shows it.
  for (const e of dedupBySlotKey(events)) {
    if (!isRecorded(e.lifecycle)) continue;
    if (e.type === "bottle") {
      bottleCount += 1;
      bottleOz += e.amountOz ?? 0;
    } else if (e.type === "nap") {
      if (e.endTime === undefined || e.endTime <= e.startTime) continue;
      napCount += 1;
      napMinutes += e.endTime - e.startTime;
      naps.push({ start: e.startTime, end: e.endTime });
    } else if (e.type === "bedtime") {
      // A day has one bedtime; if stale duplicates exist, the earliest start wins.
      if (bedtime !== null && e.startTime >= bedtime) continue;
      bedtime = e.startTime;
      nightSleepMinutes =
        e.endTime !== undefined && e.endTime > e.startTime ? e.endTime - e.startTime : null;
    } else if (e.type === "pump" && e.pumpVolumeOz !== undefined) {
      pumpCount += 1;
      pumpOz += e.pumpVolumeOz.left + e.pumpVolumeOz.right;
    }
  }

  return {
    dayId: day.id,
    date: day.date,
    wakeTime: day.wakeTime ?? null,
    bottleCount,
    bottleOz: round2(bottleOz),
    napCount,
    napMinutes,
    naps: naps.sort((a, b) => a.start - b.start),
    bedtime,
    nightSleepMinutes,
    pumpCount,
    pumpOz: round2(pumpOz),
  };
}
