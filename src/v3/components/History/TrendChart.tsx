"use client";

import { useRef, type KeyboardEvent } from "react";
import { axisFor } from "@/v3/lib/history/chartAxis";
import type { HistoryMetric, MetricKind } from "@/v3/lib/history/metrics";
import { formatDay, type Series } from "@/v3/lib/history/series";
import { formatTimeShort } from "@/v3/ui/time";
import tone from "./historyTone.module.css";
import styles from "./TrendChart.module.css";

export type TrendChartProps = {
  series: Series;
  metric: HistoryMetric;
  /** Per-day average over the range; draws the reference line. */
  average: number | null;
  /** Accessible name: what is charted and over which dates. */
  label: string;
  /** Index into `series.points`, or null. */
  selected: number | null;
  onSelect: (index: number | null) => void;
};

// Drawn in a fixed coordinate space and scaled to the column width.
const WIDTH = 360;
const HEIGHT = 210;
// The strip above `top` holds the average legend, so it never sits on data.
const PLOT = { left: 40, right: WIDTH - 10, top: 30, bottom: HEIGHT - 24 };
const LEGEND_Y = 12;
const SWATCH = 18;
const MAX_BAR = 24;
const BAR_RADIUS = 4;

function tickLabel(kind: MetricKind, value: number): string {
  if (kind === "clock") return formatTimeShort(value);
  if (kind === "duration") return value % 60 === 0 ? `${value / 60}h` : `${value}m`;
  return String(value);
}

/** A column with a rounded data end and a square foot on the baseline. */
function barPath(x: number, top: number, width: number, baseline: number): string {
  const r = Math.min(BAR_RADIUS, width / 2, baseline - top);
  return [
    `M${x},${baseline}`,
    `V${top + r}`,
    `Q${x},${top} ${x + r},${top}`,
    `H${x + width - r}`,
    `Q${x + width},${top} ${x + width},${top + r}`,
    `V${baseline}`,
    "Z",
  ].join(" ");
}

export function TrendChart({
  series,
  metric,
  average,
  label,
  selected,
  onSelect,
}: TrendChartProps) {
  const { points } = series;
  const values = points.flatMap((p) => (p.value === null ? [] : [p.value]));
  const axis = axisFor(metric.kind, average === null ? values : [...values, average]);
  const plotWidth = PLOT.right - PLOT.left;
  const plotHeight = PLOT.bottom - PLOT.top;
  const slot = plotWidth / Math.max(points.length, 1);
  const cx = (i: number) => PLOT.left + slot * (i + 0.5);
  const y = (v: number) => PLOT.bottom - ((v - axis.min) / (axis.max - axis.min)) * plotHeight;
  const isLine = metric.kind === "clock";
  const hasSelection = selected !== null;
  // A mouse click pins its slot, so the pointer can leave the chart to reach the
  // readout's "View day" link without hover or pointer-leave clearing it.
  const pinned = useRef(false);
  const lastPointer = useRef<string | null>(null);

  const lineRuns: string[] = [];
  if (isLine) {
    let run: string[] = [];
    points.forEach((p, i) => {
      if (p.value === null) {
        if (run.length > 1) lineRuns.push(run.join(" "));
        run = [];
        return;
      }
      run.push(`${cx(i)},${y(p.value)}`);
    });
    if (run.length > 1) lineRuns.push(run.join(" "));
  }

  const last = points.length - 1;
  const labelled =
    points.length <= 1 ? [0] : points.length < 5 ? [0, last] : [0, Math.floor(last / 2), last];
  const barWidth = Math.max(1, Math.min(MAX_BAR, slot - 2));
  const dotRadius = slot >= 12 ? 4 : 2.5;
  const averageY = average === null ? null : y(average);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (points.length === 0) return;
    if (event.key === "Escape") {
      pinned.current = false;
      onSelect(null);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      onSelect(selected === null ? last : Math.max(0, selected - 1));
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      onSelect(selected === null ? 0 : Math.min(last, selected + 1));
    }
  }

  return (
    <div
      className={`${styles.chart} ${tone.tone}`}
      data-tone={metric.tone}
      role="group"
      aria-label={`${label}. Use the left and right arrow keys to step through values.`}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onPointerLeave={(event) => {
        if (event.pointerType === "mouse" && !pinned.current) onSelect(null);
      }}
    >
      <svg className={styles.svg} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden="true">
        {axis.ticks.map((tick) => (
          <g key={tick}>
            <line
              className={styles.grid}
              x1={PLOT.left}
              x2={PLOT.right}
              y1={y(tick)}
              y2={y(tick)}
            />
            <text
              className={styles.tick}
              x={PLOT.left - 6}
              y={y(tick)}
              dy="0.32em"
              textAnchor="end"
            >
              {tickLabel(metric.kind, tick)}
            </text>
          </g>
        ))}

        {hasSelection && (
          <rect
            className={styles.band}
            x={PLOT.left + slot * selected}
            y={PLOT.top}
            width={slot}
            height={plotHeight}
          />
        )}

        {isLine
          ? lineRuns.map((run) => (
              <polyline key={run} className={styles.line} data-mark="line" points={run} />
            ))
          : points.map((p, i) =>
              p.value === null ? null : (
                <path
                  key={p.from}
                  className={styles.bar}
                  data-mark="bar"
                  data-dim={hasSelection && selected !== i ? "true" : undefined}
                  d={barPath(
                    cx(i) - barWidth / 2,
                    Math.min(y(p.value), PLOT.bottom - 1),
                    barWidth,
                    PLOT.bottom,
                  )}
                />
              ),
            )}

        {averageY !== null && average !== null && (
          <g>
            <line
              className={styles.average}
              x1={PLOT.left}
              x2={PLOT.right}
              y1={averageY}
              y2={averageY}
            />
            <text
              className={styles.averageLabel}
              x={PLOT.right - SWATCH - 6}
              y={LEGEND_Y}
              dy="0.32em"
              textAnchor="end"
            >
              {`Avg ${metric.format(average)}`}
            </text>
            <line
              className={styles.average}
              x1={PLOT.right - SWATCH}
              x2={PLOT.right}
              y1={LEGEND_Y}
              y2={LEGEND_Y}
            />
          </g>
        )}

        {isLine &&
          points.map((p, i) =>
            p.value === null ? null : (
              <circle
                key={p.from}
                className={styles.point}
                data-mark="point"
                data-ring={dotRadius >= 4 ? "true" : undefined}
                cx={cx(i)}
                cy={y(p.value)}
                r={selected === i ? dotRadius + 1.5 : dotRadius}
              />
            ),
          )}

        {labelled.map((i, position) =>
          points[i] ? (
            <text
              key={i}
              className={styles.tick}
              x={position === 0 ? PLOT.left : i === last ? PLOT.right : cx(i)}
              y={HEIGHT - 6}
              textAnchor={position === 0 ? "start" : i === last ? "end" : "middle"}
            >
              {/* The right edge names the last day covered, not the last week's start. */}
              {formatDay(i === last && position > 0 ? points[i].to : points[i].from)}
            </text>
          ) : null,
        )}

        {points.map((p, i) => (
          <rect
            key={p.from}
            className={styles.slot}
            data-slot={i}
            data-selected={selected === i ? "true" : undefined}
            x={PLOT.left + slot * i}
            y={0}
            width={slot}
            height={PLOT.bottom}
            onPointerDown={(event) => {
              lastPointer.current = event.pointerType;
            }}
            onClick={() => {
              const toggleOff =
                selected === i && (pinned.current || lastPointer.current !== "mouse");
              pinned.current = !toggleOff && lastPointer.current === "mouse";
              onSelect(toggleOff ? null : i);
            }}
            onPointerMove={(event) => {
              if (event.pointerType === "mouse" && !pinned.current && selected !== i) onSelect(i);
            }}
          />
        ))}
      </svg>
    </div>
  );
}
