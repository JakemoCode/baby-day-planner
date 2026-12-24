/**
 * The forecast bottles that have passed, as docs. Every save to an open day stores them, and so
 * does closing the day (`fixPast.ts`). Never on view: that was the zombie and flicker root.
 *
 * Bottle-scoped (matches the retired auto-promote hook): naps/bedtime have explicit
 * confirmation flows and are persisted when recorded; the dream-feed is excluded.
 */

import type { Event } from "../schemas";
import { isDreamFeed, isEngineEmittedId, recordedIdForEvent } from "./eventConventions";
import { recordedLifecycle } from "../lifecycle";

/**
 * Takes a day's projection; returns its not-yet-persisted bottles as recorded events
 * (deterministic id, recorded lifecycle, re-homed to that day).
 */
export function forecastSnapshotDocs(projected: Event[], closingDayId: string): Event[] {
  return (
    projected
      .filter((e) => e.type === "bottle" && isEngineEmittedId(e.id) && !isDreamFeed(e))
      // A day opened before settings were whole minutes can still hold a decimal wake time, and
      // the rules refuse a fractional start time.
      .map((e) => ({ ...e, startTime: Math.round(e.startTime) }))
      .map((e) => ({
        ...e,
        id: recordedIdForEvent(e),
        dayId: closingDayId,
        lifecycle: recordedLifecycle(e.startTime),
      }))
  );
}
