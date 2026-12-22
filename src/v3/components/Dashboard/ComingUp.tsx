import type { Event, TimeMin } from "@/v3/schemas";
import { formatStartDelta, formatTimeForDisplay } from "@/v3/ui/time";
import { putdownStartFor } from "@/v3/lib/putdownStart";
import styles from "./ComingUp.module.css";

export type ComingUpProps = {
  events: Event[];
  nowMinutes: TimeMin;
  putdownLeadMinutes: number;
};

/** The rest of the day after the next event, one quiet row each. */
export function ComingUp({ events, nowMinutes, putdownLeadMinutes }: ComingUpProps) {
  if (events.length === 0) return null;
  return (
    <ul className={styles.list} aria-label="Coming up">
      {events.map((e) => (
        <li key={e.id} className={styles.row}>
          <span className={styles.time}>{formatTimeForDisplay(e.startTime)}</span>
          <span className={styles.dot} data-type={e.type} aria-hidden="true" />
          <span className={styles.name}>
            {e.label}
            {(e.type === "nap" || e.type === "bedtime") && (
              <span className={styles.putdown}>
                Putdown {formatTimeForDisplay(putdownStartFor(e, putdownLeadMinutes))}
              </span>
            )}
          </span>
          <span className={styles.delta}>{formatStartDelta(e.startTime - nowMinutes)}</span>
        </li>
      ))}
    </ul>
  );
}
