/**
 * Where text goes in the block lane, so no two labels land on each other.
 * Pure geometry: `yOf` maps minutes to px. Every row height here must cover the
 * matching line-height in Block.module.css and NowBar.module.css.
 */

import type { Event, TimeMin } from "../../schemas";
import { isRenderSynthetic } from "../../lib/syntheticEvents";

const ROW_PX = 18;
const TWO_ROWS_PX = 32;
const GAP_PX = 3;
const LABEL_INSET_PX = 5;
// Below this height a sleep shows one row, with the owner beside the name (R3.13).
const TWO_ROW_MIN_PX = 50;
/** No tappable block is drawn shorter than this. */
export const MIN_BLOCK_PX = 24;
// Text moved further than this no longer reads as belonging to its time.
const MAX_SHIFT_PX = 96;

type Band = { top: number; bottom: number };

export type LaneStatus = { eventId: string; asleep: boolean; minutes: number };

export type LaneLabel = { top: number; rows: 0 | 1 | 2 };

export type LaneLayout = {
  /** Px from the timeline's top; undefined without a clock. */
  statusTop: number | undefined;
  /** By event id: px from the top of its own block, and how many rows fit (0 hides it). */
  labels: Map<string, LaneLabel>;
};

const isSleep = (e: Event) => (e.type === "nap" || e.type === "bedtime") && !isRenderSynthetic(e);

/** What the baby is doing now and for how long; null when no block covers now. */
export function laneStatus(events: Event[], now: TimeMin): LaneStatus | null {
  const covers = (e: Event) => e.startTime <= now && now < (e.endTime ?? e.startTime);
  const current =
    events.find((e) => isSleep(e) && covers(e)) ??
    events.find((e) => e.type === "wake_window" && covers(e));
  if (!current) return null;
  return { eventId: current.id, asleep: isSleep(current), minutes: now - current.startTime };
}

const overlaps = (a: Band, b: Band) => a.top < b.bottom && b.top < a.bottom;
const band = (top: number, height: number): Band => ({ top, bottom: top + height });

/** First position at or below `top` where a row of `height` touches no obstacle. */
export function clearOf(top: number, height: number, obstacles: Band[]): number {
  return obstacles
    .slice()
    .sort((a, b) => a.top - b.top)
    .reduce((at, o) => (overlaps(band(at, height), o) ? o.bottom + GAP_PX : at), top);
}

/** Last position at or above `top` where a row of `height` touches no obstacle. */
function clearAbove(top: number, height: number, obstacles: Band[]): number {
  return obstacles
    .slice()
    .sort((a, b) => b.bottom - a.bottom)
    .reduce((at, o) => (overlaps(band(at, height), o) ? o.top - GAP_PX - height : at), top);
}

function layoutStatus(
  line: Band,
  covers: Band[],
  sleepEdges: Band[],
  putdowns: Band[],
  marker?: Band,
): number {
  const below = line.bottom + 2;
  const above = line.top - 2 - ROW_PX;
  const obstacles = [...covers, ...sleepEdges];
  const isFree = (top: number, bands: Band[]) =>
    top >= 0 && !bands.some((b) => overlaps(b, band(top, ROW_PX)));
  // A putdown about to start, or one the line runs through, needs the room below more.
  const crowded = putdowns.some((p) => overlaps(p, { top: line.top, bottom: below + ROW_PX }));
  if (!crowded && isFree(below, obstacles)) return below;
  if (isFree(above, marker ? [...obstacles, marker] : obstacles)) return above;
  const cleared = clearOf(below, ROW_PX, covers);
  // Past a sleep's edge it would describe the wrong stretch.
  const sameStretch = !sleepEdges.some((e) =>
    overlaps(e, { top: line.bottom, bottom: cleared + ROW_PX }),
  );
  return sameStretch && cleared - below <= MAX_SHIFT_PX ? cleared : below;
}

export function layoutLane(
  events: Event[],
  yOf: (minutes: TimeMin) => number,
  now: TimeMin | undefined,
  /** The wake marker, which the status must not cover. */
  marker?: Band,
): LaneLayout {
  // Pumps and recurring blocks paint over the lane, so labels go below them.
  const covers: Band[] = events
    .filter((e) => e.kind === "block" && (e.type === "pump" || e.type === "daily_recurring"))
    .map((e) => {
      const top = yOf(e.startTime);
      return { top, bottom: Math.max(top + MIN_BLOCK_PX, yOf(e.endTime ?? e.startTime)) };
    });
  const sleeps: Band[] = events.filter(isSleep).map((e) => {
    const top = yOf(e.startTime);
    return { top, bottom: Math.max(top + MIN_BLOCK_PX, yOf(e.endTime ?? e.startTime)) };
  });
  const sleepEdges = sleeps.flatMap((s) => [band(s.top - 1, 2), band(s.bottom - 1, 2)]);
  const putdowns = events.filter(isRenderSynthetic);
  const labels = new Map<string, LaneLabel>();

  // Text already placed. Nothing may land on these, whereas a cover only hides what is under it.
  const placed: Band[] = [];
  let statusTop: number | undefined;
  if (now !== undefined) {
    const line = band(yOf(now) - 2, 4);
    statusTop = layoutStatus(
      line,
      covers,
      sleepEdges,
      putdowns.map((p) => band(yOf(p.startTime), ROW_PX)),
      marker,
    );
    placed.push(line, band(statusTop, ROW_PX));
  }

  for (const p of putdowns) {
    const start = yOf(p.startTime);
    const obstacles = [...covers, ...placed];
    let top = clearOf(start, ROW_PX, obstacles);
    // Below its lead time is the sleep itself, so try above before landing there.
    if (top + ROW_PX > yOf(p.endTime ?? p.startTime)) {
      const above = clearAbove(start, ROW_PX, [
        ...obstacles,
        ...sleeps,
        ...(marker ? [marker] : []),
      ]);
      top = above >= 0 && start - above <= MAX_SHIFT_PX ? above : clearOf(start, ROW_PX, placed);
    }
    labels.set(p.id, { top: top - start, rows: 1 });
    placed.push(band(top, ROW_PX));
  }

  for (const e of events) {
    if (e.type !== "wake_window" && !isSleep(e)) continue;
    const start = yOf(e.startTime);
    const natural = yOf(e.endTime ?? e.startTime) - start;
    // Sleep paints over awake time, so an awake label needs room that is really its own.
    const height = isSleep(e) ? Math.max(MIN_BLOCK_PX, natural) : natural;
    const fixed = isSleep(e) ? placed : [...placed, ...sleeps];
    const choices: { rows: 1 | 2; obstacles: Band[] }[] = [];
    for (const obstacles of [[...covers, ...fixed], fixed]) {
      if (isSleep(e) && height >= TWO_ROW_MIN_PX) choices.push({ rows: 2, obstacles });
      choices.push({ rows: 1, obstacles });
    }
    let label: LaneLabel = { top: 0, rows: 0 };
    for (const { rows, obstacles } of choices) {
      const rowsPx = rows === 2 ? TWO_ROWS_PX : ROW_PX;
      const top = clearOf(start + LABEL_INSET_PX, rowsPx, obstacles) - start;
      if (top + rowsPx <= height && top - LABEL_INSET_PX <= MAX_SHIFT_PX) {
        label = { top, rows };
        break;
      }
    }
    labels.set(e.id, label);
  }
  return { statusTop, labels };
}
