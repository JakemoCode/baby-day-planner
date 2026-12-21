/** Value-axis bounds and ticks for a History chart. Pure. */

import type { MetricKind } from "./metrics";

export type Axis = { min: number; max: number; ticks: number[] };

const MAX_INTERVALS = 4;
const DURATION_STEPS = [30, 60, 120, 180, 240, 360, 720];
const CLOCK_STEPS = [30, 60, 120, 180, 360];

function ticksBetween(min: number, max: number, step: number): number[] {
  const ticks: number[] = [];
  for (let t = min; t <= max + step / 1000; t += step) ticks.push(Math.round(t * 1000) / 1000);
  return ticks;
}

/** Smallest 1-2-5 step that covers `max` in at most MAX_INTERVALS intervals. */
function amountStep(max: number): number {
  let magnitude = 10 ** Math.floor(Math.log10(max / MAX_INTERVALS));
  for (;;) {
    for (const base of [1, 2, 5]) {
      const step = base * magnitude;
      if (Math.ceil(max / step) <= MAX_INTERVALS) return step;
    }
    magnitude *= 10;
  }
}

function zeroBased(max: number, step: number): Axis {
  const top = Math.max(step, Math.ceil(max / step) * step);
  return { min: 0, max: top, ticks: ticksBetween(0, top, step) };
}

function clockAxis(values: number[]): Axis {
  const lowest = Math.min(...values);
  const highest = Math.max(...values);
  for (const step of CLOCK_STEPS) {
    let min = Math.floor(lowest / step) * step;
    let max = Math.ceil(highest / step) * step;
    // Keep at least two intervals so a flat series does not sit on the frame.
    if (max - min < 2 * step) min -= step;
    if (max - min < 2 * step) max += step;
    if ((max - min) / step <= MAX_INTERVALS)
      return { min, max, ticks: ticksBetween(min, max, step) };
  }
  const step = CLOCK_STEPS.at(-1)!;
  const min = Math.floor(lowest / step) * step;
  const max = Math.ceil(highest / step) * step;
  return { min, max, ticks: ticksBetween(min, max, step) };
}

/**
 * Amounts and durations start at zero, because bar length is the encoding.
 * Clock times frame the data: a wake-up chart starting at midnight would be flat.
 */
export function axisFor(kind: MetricKind, values: number[]): Axis {
  if (values.length === 0) {
    return kind === "amount"
      ? { min: 0, max: 1, ticks: [0, 1] }
      : { min: 0, max: 60, ticks: [0, 60] };
  }
  if (kind === "clock") return clockAxis(values);
  const max = Math.max(...values);
  if (kind === "duration") {
    const step =
      DURATION_STEPS.find((s) => Math.ceil(max / s) <= MAX_INTERVALS) ?? DURATION_STEPS.at(-1)!;
    return zeroBased(max, step);
  }
  return max <= 0 ? { min: 0, max: 1, ticks: [0, 1] } : zeroBased(max, amountStep(max));
}
