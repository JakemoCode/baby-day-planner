import type { Event, TimeMin } from "@/v3/schemas";
import { formatStartDelta, formatTimeForDisplay } from "@/v3/ui/time";
import styles from "./ComingUp.module.css";

export type ComingUpProps = {
  events: Event[];
  nowMinutes: TimeMin;
};

/** The rest of the day after the next event, one quiet row each. */
export function ComingUp({ events, nowMinutes }: ComingUpProps) {
  if (events.length === 0) return null;
  return (
    <ul className={styles.list} aria-label="Coming up">
      {events.map((e) => (
        <li key={e.id} className={styles.row}>
          <span className={styles.time}>{formatTimeForDisplay(e.startTime)}</span>
          <span className={styles.dot} data-type={e.type} aria-hidden="true" />
          <span className={styles.name}>{e.label}</span>
          <span className={styles.delta}>{formatStartDelta(e.startTime - nowMinutes).text}</span>
        </li>
      ))}
    </ul>
  );
}
