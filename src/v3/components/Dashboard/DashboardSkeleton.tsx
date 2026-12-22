/** Loading skeleton in the dashboard's shape: totals strip, state line, next event, record button, list. */
import styles from "./DashboardSkeleton.module.css";

export function DashboardSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Loading dashboard">
      <div className={`${styles.block} ${styles.strip}`} />
      <div className={styles.page}>
        <div className={`${styles.block} ${styles.state}`} />
        <div className={`${styles.block} ${styles.next}`} />
        <div className={`${styles.block} ${styles.button}`} />
        <div className={`${styles.block} ${styles.list}`} />
      </div>
    </div>
  );
}
