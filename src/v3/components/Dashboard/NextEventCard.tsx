"use client";

import type { Event, EventType, OwnersConfig, TimeMin } from "@/v3/schemas";
import { formatStartDelta, formatTimeForDisplay } from "@/v3/ui/time";
import { putdownStartFor } from "@/v3/lib/putdownStart";
import { OwnerPill } from "./OwnerPill";
import styles from "./NextEventCard.module.css";

export type NextEventCardProps = {
  event: Event | undefined;
  nowMinutes: TimeMin;
  owners: OwnersConfig;
  putdownLeadMinutes: number;
  onRecord: (event: Event) => void;
};

const RECORD_NOUN: Partial<Record<EventType, string>> = {
  bottle: "bottle",
  pump: "pump",
  nap: "nap",
  bedtime: "bedtime",
};

/** The next event, large, with the one button that records it. */
export function NextEventCard({
  event,
  nowMinutes,
  owners,
  putdownLeadMinutes,
  onRecord,
}: NextEventCardProps) {
  if (!event) {
    return (
      <div className={styles.empty} role="status">
        <p>No more events — have a good night.</p>
      </div>
    );
  }

  const delta = formatStartDelta(event.startTime - nowMinutes).text;
  const showPutdown = event.type === "nap" || event.type === "bedtime";
  const putdownTime = putdownStartFor(event, putdownLeadMinutes);
  const [clock, period] = formatTimeForDisplay(event.startTime).split(" ");

  return (
    <article className={styles.hero} aria-label="Next event">
      <h2 className={styles.label}>{event.label} at</h2>
      <p className={styles.time}>
        {clock} <span className={styles.period}>{period}</span>
      </p>
      <p className={styles.meta}>
        <span className={styles.delta}>{delta}</span>
        <OwnerPill owner={event.owner} owners={owners} />
      </p>
      {showPutdown && <p className={styles.putdown}>Putdown {formatTimeForDisplay(putdownTime)}</p>}
      <button type="button" className={styles.record} onClick={() => onRecord(event)}>
        Record {RECORD_NOUN[event.type] ?? event.label}
      </button>
    </article>
  );
}
