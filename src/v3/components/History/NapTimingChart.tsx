import type { NapGrid } from "@/v3/lib/history/napTiming";
import { formatDay } from "@/v3/lib/history/series";
import { formatTimeShort } from "@/v3/ui/time";
import tone from "./historyTone.module.css";
import styles from "./NapTimingChart.module.css";

export type NapTimingChartProps = {
  grid: NapGrid;
  /** Accessible name: what is charted and over which dates. */
  label: string;
};

// Drawn in a fixed coordinate space and scaled to the column width.
const WIDTH = 360;
const HEIGHT = 240;
const PLOT = { left: 40, right: WIDTH - 10, top: 6, bottom: HEIGHT - 24 };
// Even a sliver of nap stays visible; a full slot reaches full strength.
const MIN_OPACITY = 0.2;

/** Dates across, time of day down: where in the day each nap fell. */
export function NapTimingChart({ grid, label }: NapTimingChartProps) {
  const { columns, startMin, endMin } = grid;
  const rows = columns.find((c) => c.cells !== null)?.cells?.length ?? 0;
  const plotWidth = PLOT.right - PLOT.left;
  const plotHeight = PLOT.bottom - PLOT.top;
  const colWidth = plotWidth / Math.max(columns.length, 1);
  const y = (minute: number) => PLOT.top + ((minute - startMin) / (endMin - startMin)) * plotHeight;
  const rowHeight = rows > 0 ? plotHeight / rows : 0;
  // Columns touch on long periods; a hairline keeps short ones readable.
  const gutter = colWidth >= 8 ? 1 : 0;

  const hourStep = endMin - startMin <= 6 * 60 ? 60 : 120;
  const hourTicks: number[] = [];
  for (let m = Math.ceil(startMin / hourStep) * hourStep; m <= endMin; m += hourStep) {
    hourTicks.push(m);
  }

  const last = columns.length - 1;
  const dateLabels =
    columns.length <= 1 ? [0] : columns.length < 5 ? [0, last] : [0, Math.floor(last / 2), last];

  return (
    <svg
      className={`${styles.svg} ${tone.tone}`}
      data-tone="sleep"
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      role="img"
      aria-label={label}
    >
      {columns.map((column, c) =>
        column.cells === null ? null : (
          <g key={column.from}>
            <rect
              className={styles.logged}
              data-mark="logged"
              x={PLOT.left + c * colWidth + gutter / 2}
              y={PLOT.top}
              width={colWidth - gutter}
              height={plotHeight}
            />
            {column.cells.map((share, r) =>
              share > 0 ? (
                <rect
                  key={r}
                  className={styles.nap}
                  data-mark="nap"
                  x={PLOT.left + c * colWidth + gutter / 2}
                  y={PLOT.top + r * rowHeight}
                  width={colWidth - gutter}
                  height={rowHeight}
                  fillOpacity={MIN_OPACITY + (1 - MIN_OPACITY) * share}
                />
              ) : null,
            )}
          </g>
        ),
      )}

      {hourTicks.map((minute) => (
        <g key={minute}>
          <line
            className={styles.grid}
            x1={PLOT.left}
            x2={PLOT.right}
            y1={y(minute)}
            y2={y(minute)}
          />
          <text
            className={styles.tick}
            x={PLOT.left - 6}
            y={y(minute)}
            dy="0.32em"
            textAnchor="end"
          >
            {formatTimeShort(minute)}
          </text>
        </g>
      ))}

      {dateLabels.map((i, position) =>
        columns[i] ? (
          <text
            key={i}
            className={styles.tick}
            x={
              position === 0
                ? PLOT.left
                : i === last
                  ? PLOT.right
                  : PLOT.left + (i + 0.5) * colWidth
            }
            y={HEIGHT - 6}
            textAnchor={position === 0 ? "start" : i === last ? "end" : "middle"}
          >
            {/* The right edge names the last day covered, as the trend chart does. */}
            {formatDay(i === last && position > 0 ? columns[i].to : columns[i].from)}
          </text>
        ) : null,
      )}
    </svg>
  );
}
