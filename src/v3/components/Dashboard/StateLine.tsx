"use client";

import type { Event, TimeMin } from "@/v3/schemas";
import { currentLocalMinutes, formatHoursMinutes } from "@/v3/ui/time";
import styles from "./StateLine.module.css";

export type StateLineProps = {
  inProgressNap?: Event | undefined;
  inProgressBedtime?: Event | undefined;
  /** Absent before the day's wake time. */
  awakeSince?: TimeMin | undefined;
  nowMinutes: TimeMin;
  onEndNap: (nap: Event, endTime: TimeMin) => Promise<void> | void;
};

/** What the baby is doing now and for how long. The night wins over a nap. */
export function StateLine({
  inProgressNap,
  inProgressBedtime,
  awakeSince,
  nowMinutes,
  onEndNap,
}: StateLineProps) {
  const asleep = inProgressBedtime ?? inProgressNap;
  const since = asleep?.startTime ?? awakeSince;
  if (since === undefined) return null;

  const state = inProgressBedtime ? "Asleep for the night" : inProgressNap ? "Napping" : "Awake";
  const nap = inProgressBedtime ? undefined : inProgressNap;

  return (
    <div className={styles.row}>
      <p className={styles.state}>
        <span className={styles.dot} aria-hidden="true" />
        <span>
          {/* Live on the state alone: the minutes change all day and would be read out each time. */}
          <span aria-live="polite">{state}</span>{" "}
          {formatHoursMinutes(Math.max(0, nowMinutes - since))}
        </span>
      </p>
      {nap && (
        <button
          type="button"
          className={styles.end}
          onClick={() => void onEndNap(nap, currentLocalMinutes())}
        >
          End nap
        </button>
      )}
    </div>
  );
}
