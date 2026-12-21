"use client";

import Link from "next/link";
import { Suspense } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { LoadingState } from "@/components/shared/LoadingState";
import { EmptyState } from "@/components/shared/EmptyState";
import { MetricTrendView } from "@/v3/components/History/MetricTrendView";
import { useCurrentChild } from "@/v3/context/ChildProvider";
import { useHistory } from "@/v3/hooks/useHistory";
import { metricById, type HistoryMetric } from "@/v3/lib/history/metrics";
import { DEFAULT_RANGE, isRangePreset, type RangePreset } from "@/v3/lib/history/series";
import styles from "./page.module.css";

function BackLink() {
  return (
    <Link href="/history" className={styles.backLink}>
      ← History
    </Link>
  );
}

function Trend({ metric, preset }: { metric: HistoryMetric; preset: RangePreset }) {
  const childId = useCurrentChild().id;
  const router = useRouter();
  const result = useHistory(childId, preset);

  if (result.status === "loading") return <LoadingState label="Loading history" />;
  if (result.status === "error") {
    return (
      <EmptyState title="Couldn’t load history" body="Could not load history. Please try again." />
    );
  }
  if (result.status === "empty") {
    return <EmptyState title="No past days yet" body="Archived days will appear here." />;
  }
  return (
    <MetricTrendView
      metric={metric}
      preset={preset}
      // The period lives in the URL so Back from a day returns to the same view.
      onPresetChange={(next) =>
        router.replace(`/history/trends/${metric.id}?range=${next}`, { scroll: false })
      }
      history={result.history}
      stale={result.stale}
    />
  );
}

function TrendRoute() {
  const params = useParams<{ metric: string }>();
  const search = useSearchParams();
  const metric = metricById(params?.metric ?? "");
  const requested = search?.get("range");
  const preset = isRangePreset(requested) ? requested : DEFAULT_RANGE;

  if (!metric) {
    return (
      <div className={styles.page}>
        <BackLink />
        <EmptyState title="No such field" body="Pick a field from the History page." />
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <BackLink />
      <h1 className={styles.heading}>{metric.label}</h1>
      <Trend metric={metric} preset={preset} />
    </div>
  );
}

export default function TrendPage() {
  // useSearchParams needs a Suspense boundary for the route to prerender.
  return (
    <Suspense fallback={<LoadingState label="Loading history" />}>
      <TrendRoute />
    </Suspense>
  );
}
