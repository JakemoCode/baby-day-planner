/** Pure data helpers for dashboard panels; all inputs TimeMin, all outputs plain numbers/Events. */

import type { Event, TimeMin } from "@/v3/schemas";
import { isRecorded } from "@/v3/schemas";
import { isRenderSynthetic } from "@/v3/lib/syntheticEvents";

const DASHBOARD_NEXT_TYPES = new Set<Event["type"]>(["bottle", "nap", "bedtime", "pump"]);

/**
 * Pumps the clock has reached that have ounces recorded, and the sum of their left + right.
 * The drawer writes 0 and 0 on every pump save, so a stored volume alone does not mean a
 * pump happened.
 */
export function pumpTotals(events: Event[], now: TimeMin): { count: number; oz: number } {
  let count = 0;
  let oz = 0;
  for (const e of events) {
    if (e.type !== "pump" || e.pumpVolumeOz === undefined || e.startTime > now) continue;
    const total = e.pumpVolumeOz.left + e.pumpVolumeOz.right;
    if (total <= 0) continue;
    count += 1;
    oz += total;
  }
  return { count, oz: Math.round(oz * 100) / 100 };
}

// Filter out recorded events back-edited to a future time (prevents "0 min ago" on future times).
export function bottleTotals(events: Event[], now: TimeMin): { count: number; oz: number } {
  let count = 0;
  let oz = 0;
  for (const e of events) {
    if (e.type !== "bottle") continue;
    if (!isRecorded(e.lifecycle)) continue;
    if (e.startTime > now) continue;
    count += 1;
    oz += e.amountOz ?? 0;
  }
  return { count, oz: Math.round(oz * 100) / 100 };
}

export function napTotals(events: Event[], now: TimeMin): { count: number; totalMinutes: number } {
  let count = 0;
  let totalMinutes = 0;
  for (const e of events) {
    // A putdown block carries its nap's type and lifecycle.
    if (e.type !== "nap" || isRenderSynthetic(e)) continue;
    if (!isRecorded(e.lifecycle)) continue;
    if (e.endTime === undefined) continue;
    // Skip back-edited future naps.
    if (e.startTime > now) continue;
    // In-progress nap contributes elapsed time only, not placeholder duration.
    const effectiveEnd = e.endTime > now ? now : e.endTime;
    count += 1;
    totalMinutes += effectiveEnd - e.startTime;
  }
  return { count, totalMinutes };
}

export function lastBottle(events: Event[], now: TimeMin): Event | undefined {
  let best: Event | undefined;
  for (const e of events) {
    if (e.type !== "bottle") continue;
    if (!isRecorded(e.lifecycle)) continue;
    if (e.startTime > now) continue;
    if (!best || e.startTime > best.startTime) best = e;
  }
  return best;
}

export function lastCompletedNap(events: Event[], now: TimeMin): Event | undefined {
  let best: Event | undefined;
  for (const e of events) {
    if (e.type !== "nap") continue;
    if (!isRecorded(e.lifecycle)) continue;
    if (e.endTime === undefined) continue;
    // Exclude naps back-edited to a future endTime (prevents "0 min ago" with future clock string).
    if (e.endTime > now) continue;
    if (!best || (best.endTime !== undefined && e.endTime > best.endTime)) best = e;
  }
  return best;
}

/** When the baby last woke: the end of the last finished nap, else the day's wake time. */
export function awakeSince(events: Event[], wakeTime: TimeMin, now: TimeMin): TimeMin | undefined {
  if (now < wakeTime) return undefined;
  return Math.max(wakeTime, lastCompletedNap(events, now)?.endTime ?? wakeTime);
}

/**
 * Every real event still ahead, earliest first. One starting this minute is not ahead: the
 * projection has already promoted it to recorded (ADR-0006).
 */
export function comingUp(events: Event[], now: TimeMin): Event[] {
  return events
    .filter((e) => !isRenderSynthetic(e) && e.type !== "wake_window" && e.startTime > now)
    .sort((a, b) => a.startTime - b.startTime);
}

/** The next bottle, nap, bedtime or pump: the event the dashboard leads with. */
export function nextDashboardEvent(events: Event[], now: TimeMin): Event | undefined {
  return comingUp(events, now).find((e) => DASHBOARD_NEXT_TYPES.has(e.type));
}
