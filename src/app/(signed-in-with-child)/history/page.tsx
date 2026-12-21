"use client";

import { useRouter } from "next/navigation";
import { LoadingState } from "@/components/shared/LoadingState";
import { EmptyState } from "@/components/shared/EmptyState";
import { HistoryList } from "@/v3/components/History/HistoryList";
import type { HistoryDayCardSummary } from "@/v3/components/History/HistoryDayCard";
import { MetricTile } from "@/v3/components/History/MetricTile";
import { useCurrentChild } from "@/v3/context/ChildProvider";
import { useHistory } from "@/v3/hooks/useHistory";
import { HISTORY_METRICS } from "@/v3/lib/history/metrics";
import { formatDateRange } from "@/v3/lib/history/series";
import styles from "./page.module.css";

export default function HistoryPage() {
  const childId = useCurrentChild().id;
  const router = useRouter();
  const result = useHistory(childId, "7");

  if (result.status === "loading") {
    return (
      <div className={styles.page}>
        <LoadingState label="Loading history" />
      </div>
    );
  }

  if (result.status === "error") {
    return (
      <div className={styles.page}>
        <h1 className={styles.heading}>History</h1>
        <EmptyState
          title="Couldn’t load history"
          body="Could not load history. Please try again."
        />
      </div>
    );
  }

  if (result.status === "empty") {
    return (
      <div className={styles.page}>
        <h1 className={styles.heading}>History</h1>
        <EmptyState title="No past days yet" body="Archived days will appear here." />
      </div>
    );
  }

  const { range, summaries } = result.history;
  const days = summaries.map((s) => ({ id: s.dayId, date: s.date }));
  const cardSummaries: Record<string, HistoryDayCardSummary> = Object.fromEntries(
    summaries.map((s) => [
      s.dayId,
      { bottles: s.bottleCount, naps: s.napCount, totalOz: s.bottleOz },
    ]),
  );

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.heading}>History</h1>
        <p className={styles.period}>Last 7 days · {formatDateRange(range.from, range.to)}</p>
      </header>

      <section className={styles.section} aria-labelledby="history-trends-heading">
        <h2 id="history-trends-heading" className={styles.sectionHeading}>
          Trends
        </h2>
        <div className={styles.tiles}>
          {HISTORY_METRICS.map((metric) => (
            <MetricTile key={metric.id} metric={metric} summaries={summaries} range={range} />
          ))}
        </div>
        <p className={styles.note}>Pick a field to see it over a longer period.</p>
      </section>

      <section className={styles.section} aria-labelledby="history-days-heading">
        <h2 id="history-days-heading" className={styles.sectionHeading}>
          Days
        </h2>
        {days.length === 0 ? (
          <EmptyState
            title="No days logged in the last 7 days"
            body="Pick a field above to look further back."
          />
        ) : (
          <div data-testid="history-days">
            <HistoryList
              days={days}
              summaries={cardSummaries}
              onSelect={(dayId) => {
                const day = days.find((d) => d.id === dayId);
                if (day) router.push(`/history/${day.date}`);
              }}
            />
          </div>
        )}
      </section>
    </div>
  );
}
