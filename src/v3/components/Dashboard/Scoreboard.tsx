import styles from "./Scoreboard.module.css";

type Totals = { count: number; oz: number };

export type ScoreboardProps = {
  fed: Totals;
  /** Absent on a day with no pumps, which leaves the fed total the full width. */
  pumped?: Totals | undefined;
};

function counted(n: number, noun: string): string {
  return `${n} ${noun}${n === 1 ? "" : "s"}`;
}

/** Today's ounces fed and pumped, pinned under the header. */
export function Scoreboard({ fed, pumped }: ScoreboardProps) {
  return (
    <section className={styles.board} aria-label="Today's totals">
      <dl className={styles.cells}>
        <div className={styles.cell}>
          <dt className={styles.label}>
            <span className={`${styles.dot} ${styles.fed}`} aria-hidden="true" />
            Fed today
          </dt>
          <dd className={styles.value}>
            {fed.oz} <span className={styles.unit}>oz</span>
          </dd>
          <dd className={styles.count}>{counted(fed.count, "bottle")}</dd>
        </div>
        {pumped && (
          <div className={styles.cell}>
            <dt className={styles.label}>
              <span className={`${styles.dot} ${styles.pumped}`} aria-hidden="true" />
              Pumped today
            </dt>
            <dd className={styles.value}>
              {pumped.oz} <span className={styles.unit}>oz</span>
            </dd>
            <dd className={styles.count}>{counted(pumped.count, "pump")}</dd>
          </div>
        )}
      </dl>
    </section>
  );
}
