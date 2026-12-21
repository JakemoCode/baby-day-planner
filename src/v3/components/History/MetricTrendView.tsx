"use client";

import Link from "next/link";
import { useState } from "react";
import type { History } from "@/v3/lib/history/loadHistory";
import type { HistoryMetric } from "@/v3/lib/history/metrics";
import {
  buildSeries,
  daysInclusive,
  formatDateRange,
  formatDay,
  formatWeekday,
  seriesStats,
  type RangePreset,
  type SeriesPoint,
} from "@/v3/lib/history/series";
import { buildNapGrid } from "@/v3/lib/history/napTiming";
import { NapTimingChart } from "./NapTimingChart";
import { PeriodPicker } from "./PeriodPicker";
import { TrendChart } from "./TrendChart";
import styles from "./MetricTrendView.module.css";

export type MetricTrendViewProps = {
  metric: HistoryMetric;
  preset: RangePreset;
  onPresetChange: (preset: RangePreset) => void;
  history: History;
  /** True while a newly picked period loads; the previous one stays on screen, dimmed. */
  stale: boolean;
};

/** One field over a period: average, chart, low and high, and the values as a table. */
export function MetricTrendView({
  metric,
  preset,
  onPresetChange,
  history,
  stale,
}: MetricTrendViewProps) {
  const { range } = history;
  return (
    <div className={styles.view}>
      <PeriodPicker value={preset} onChange={onPresetChange} />
      {/* Keyed by range so a tapped day does not carry over to another period. */}
      <TrendBody
        key={`${range.from}:${range.to}`}
        metric={metric}
        history={history}
        stale={stale}
      />
    </div>
  );
}

function pointLabel(point: SeriesPoint, weekly: boolean): string {
  return weekly ? formatDateRange(point.from, point.to) : formatWeekday(point.from);
}

function TrendBody({
  metric,
  history,
  stale,
}: Pick<MetricTrendViewProps, "metric" | "history" | "stale">) {
  const [selected, setSelected] = useState<number | null>(null);
  const { range, summaries } = history;
  const stats = seriesStats(summaries, range, metric);
  const series = buildSeries(summaries, range, metric);
  const weekly = series.granularity === "week";
  const rangeText = formatDateRange(range.from, range.to);
  const picked = selected === null ? undefined : series.points[selected];
  const isClock = metric.kind === "clock";

  return (
    <div className={styles.body} data-stale={stale ? "true" : undefined} aria-busy={stale}>
      <div className={styles.hero} data-testid="trend-hero">
        {stats ? (
          <>
            <p className={styles.heroValue}>{metric.format(stats.average)}</p>
            <p className={styles.heroCaption}>
              {isClock ? "Average" : "Average per day"} · {rangeText}
            </p>
          </>
        ) : (
          <>
            <p className={`${styles.heroValue} ${styles.muted}`}>No data</p>
            <p className={styles.heroCaption}>Nothing logged · {rangeText}</p>
          </>
        )}
      </div>

      {stats && (
        <>
          <section className={styles.card}>
            <TrendChart
              series={series}
              metric={metric}
              average={stats.average}
              label={`${metric.label}, ${rangeText}${weekly ? ", weekly averages" : ""}`}
              selected={selected}
              onSelect={setSelected}
            />
            <p className={styles.readout} role="status">
              {picked ? (
                <>
                  <span className={styles.readoutDate}>{pointLabel(picked, weekly)}</span>
                  <span className={styles.readoutValue}>
                    {picked.value === null ? "Not logged" : metric.format(picked.value)}
                  </span>
                  {weekly ? (
                    <span className={styles.readoutDetail}>
                      {picked.loggedDays === 0
                        ? ""
                        : `avg of ${picked.loggedDays} ${picked.loggedDays === 1 ? "day" : "days"}`}
                    </span>
                  ) : (
                    <>
                      {picked.summary && metric.detail(picked.summary) && (
                        <span className={styles.readoutDetail}>
                          {metric.detail(picked.summary)}
                        </span>
                      )}
                      {picked.summary && (
                        <Link className={styles.readoutLink} href={`/history/${picked.from}`}>
                          View day
                        </Link>
                      )}
                    </>
                  )}
                </>
              ) : (
                <span className={styles.hint}>
                  {weekly
                    ? `Each ${isClock ? "point" : "bar"} is a weekly average. Tap one to read it.`
                    : `Tap a ${isClock ? "point" : "bar"} to read that day.`}
                </span>
              )}
            </p>
          </section>

          <ul className={styles.stats} aria-label="Summary">
            <li className={styles.stat}>
              <span className={styles.statLabel}>{isClock ? "Earliest" : "Low"}</span>
              <span className={styles.statValue}>{metric.format(stats.low.value)}</span>
              <span className={styles.statNote}>{formatDay(stats.low.date)}</span>
            </li>
            <li className={styles.stat}>
              <span className={styles.statLabel}>{isClock ? "Latest" : "High"}</span>
              <span className={styles.statValue}>{metric.format(stats.high.value)}</span>
              <span className={styles.statNote}>{formatDay(stats.high.date)}</span>
            </li>
            <li className={styles.stat}>
              <span className={styles.statLabel}>Logged</span>
              <span className={styles.statValue}>
                {stats.loggedDays} of {stats.totalDays}
              </span>
              <span className={styles.statNote}>days</span>
            </li>
          </ul>

          {metric.id === "naps" && (
            <section className={styles.tableSection} aria-labelledby="nap-timing-heading">
              <h2 id="nap-timing-heading" className={styles.tableHeading}>
                When naps happen
              </h2>
              <div className={styles.card}>
                <NapTimingChart
                  grid={buildNapGrid(summaries, range)}
                  label={`Nap timing by time of day, ${rangeText}${weekly ? ", weekly" : ""}`}
                />
                <p className={styles.readout}>
                  <span className={styles.hint}>
                    {weekly
                      ? "Each column is a week. Darker means more of those days napped then."
                      : "Each column is a day. Darker means asleep for more of that half hour."}
                  </span>
                </p>
              </div>
            </section>
          )}

          <section className={styles.tableSection}>
            <h2 className={styles.tableHeading}>{weekly ? "By week" : "By day"}</h2>
            <table className={styles.table}>
              <thead className={styles.srOnly}>
                <tr>
                  <th scope="col">{weekly ? "Week" : "Day"}</th>
                  <th scope="col">{metric.label}</th>
                  <th scope="col">Detail</th>
                </tr>
              </thead>
              <tbody>
                {[...series.points].reverse().map((point) => (
                  <tr key={point.from} className={styles.row}>
                    <th scope="row" className={styles.rowDate}>
                      {!weekly && point.summary ? (
                        <Link className={styles.rowLink} href={`/history/${point.from}`}>
                          {pointLabel(point, weekly)}
                        </Link>
                      ) : (
                        pointLabel(point, weekly)
                      )}
                    </th>
                    <td className={styles.rowValue}>
                      {point.value === null ? (
                        <span className={styles.muted}>Not logged</span>
                      ) : (
                        metric.format(point.value)
                      )}
                    </td>
                    <td className={styles.rowDetail}>
                      {weekly
                        ? point.loggedDays > 0
                          ? `${point.loggedDays} of ${daysInclusive(point.from, point.to)} days`
                          : ""
                        : ((point.summary && metric.detail(point.summary)) ?? "")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
    </div>
  );
}
