import Link from "next/link";
import type { DaySummary } from "@/v3/lib/history/daySummary";
import type { HistoryMetric } from "@/v3/lib/history/metrics";
import { buildSeries, seriesStats, type DateRange } from "@/v3/lib/history/series";
import { Sparkline } from "./Sparkline";
import tone from "./historyTone.module.css";
import styles from "./MetricTile.module.css";

export type MetricTileProps = {
  metric: HistoryMetric;
  summaries: DaySummary[];
  range: DateRange;
};

/** One field's average over the range, with a strip of its days. Opens the field's trend. */
export function MetricTile({ metric, summaries, range }: MetricTileProps) {
  const stats = seriesStats(summaries, range, metric);
  const { points } = buildSeries(summaries, range, metric);
  return (
    <Link
      href={`/history/trends/${metric.id}`}
      className={`${styles.tile} ${tone.tone}`}
      data-tone={metric.tone}
    >
      <span className={styles.label}>{metric.label}</span>
      {stats ? (
        <>
          <span className={styles.value}>{metric.format(stats.average)}</span>
          <span className={styles.caption}>
            {metric.kind === "clock" ? "avg time" : "avg per day"}
          </span>
        </>
      ) : (
        <>
          <span className={`${styles.value} ${styles.empty}`}>No data</span>
          <span className={styles.caption}>nothing logged</span>
        </>
      )}
      <Sparkline values={points.map((p) => p.value)} kind={metric.kind} />
    </Link>
  );
}
