"use client";

import styles from "./NowBar.module.css";
import type { TimeMin } from "../../schemas";
import { formatTimeShort } from "../../ui/time";

export type NowBarProps = {
  topPx: number;
  axisWidthPx: number;
  nowMinutes: TimeMin;
  /** What the baby is doing and for how long, placed by `layoutLane`. */
  status?: { text: string; topPx: number; leftPx: number };
};

/** "Now" line, the time on the axis, and how long the baby has been awake or asleep. */
export function NowBar({ topPx, axisWidthPx, nowMinutes, status }: NowBarProps) {
  return (
    <>
      <div
        data-testid="now-line"
        className={styles.line}
        style={{ left: `${axisWidthPx}px`, right: 0, top: `${topPx}px` }}
      />
      <div
        data-testid="now-pill"
        className={styles.pill}
        style={{ left: 0, top: `${topPx - 9}px` }}
      >
        {formatTimeShort(nowMinutes)}
      </div>
      {status && (
        <div
          data-testid="now-status"
          className={styles.status}
          style={{ left: `${status.leftPx}px`, top: `${status.topPx}px` }}
        >
          {status.text}
        </div>
      )}
    </>
  );
}
