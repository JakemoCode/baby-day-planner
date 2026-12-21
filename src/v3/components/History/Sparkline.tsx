import type { MetricKind } from "@/v3/lib/history/metrics";
import styles from "./Sparkline.module.css";

export type SparklineProps = {
  /** One entry per day, oldest first; null is an unlogged day. */
  values: (number | null)[];
  kind: MetricKind;
};

const WIDTH = 120;
const HEIGHT = 32;
const PAD = 4;

/** Decorative trend strip for a tile. The tile's text carries the number. */
export function Sparkline({ values, kind }: SparklineProps) {
  const logged = values.flatMap((v) => (v === null ? [] : [v]));
  if (logged.length === 0) {
    return <svg className={styles.spark} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden="true" />;
  }
  const slot = WIDTH / values.length;
  const top = Math.max(...logged);
  // Amounts and durations grow from zero; clock times span their own range.
  const bottom = kind === "clock" ? Math.min(...logged) : 0;
  const span = top - bottom || 1;
  const y = (v: number) => HEIGHT - PAD - ((v - bottom) / span) * (HEIGHT - 2 * PAD);

  if (kind === "clock") {
    const segments: string[] = [];
    let run: string[] = [];
    values.forEach((v, i) => {
      if (v === null) {
        if (run.length > 1) segments.push(run.join(" "));
        run = [];
        return;
      }
      run.push(`${slot * (i + 0.5)},${y(v)}`);
    });
    if (run.length > 1) segments.push(run.join(" "));
    return (
      <svg className={styles.spark} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden="true">
        {segments.map((points) => (
          <polyline key={points} className={styles.line} points={points} />
        ))}
        {values.map((v, i) =>
          v === null ? null : (
            <circle key={i} className={styles.dot} cx={slot * (i + 0.5)} cy={y(v)} r={2.5} />
          ),
        )}
      </svg>
    );
  }

  const barWidth = Math.min(10, slot - 2);
  return (
    <svg className={styles.spark} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden="true">
      {values.map((v, i) => {
        if (v === null) return null;
        const barTop = Math.min(y(v), HEIGHT - PAD - 1);
        return (
          <rect
            key={i}
            className={styles.bar}
            x={slot * (i + 0.5) - barWidth / 2}
            y={barTop}
            width={barWidth}
            height={HEIGHT - PAD - barTop}
            rx={1.5}
          />
        );
      })}
    </svg>
  );
}
