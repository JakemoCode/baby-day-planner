/**
 * §F66 Slice 4 — day-close history snapshot.
 *
 * Projections are ephemeral during the active day (never persisted on view — that
 * was the zombie/flicker root). But archived days read STATIC docs with no recompute,
 * so to preserve the forecast-that-happened in history we freeze it ONCE at day-close:
 * the closing day's engine-emitted (`proj_`) bottles become recorded docs.
 *
 * Bottle-scoped (matches the retired auto-promote hook): naps/bedtime have explicit
 * confirmation flows and are persisted when recorded; the dream-feed is excluded.
 */

import type { Event } from "../schemas";
import { frozenIdOf, isDreamFeed, isEngineEmittedId, recordedIdForEvent } from "./eventConventions";
import { recordedLifecycle } from "../lifecycle";

/**
 * The recorded docs to write for the closing day so its forecast survives in history.
 * Takes the closing day's projection; returns its not-yet-persisted bottles as
 * recorded events (deterministic id, recorded lifecycle, re-homed to the closing day).
 */
export function forecastSnapshotDocs(projected: Event[], closingDayId: string): Event[] {
  // A feed replaces the forecast it was saved from (DOMAIN.md §2). One after the feed was
  // forecast from it (R5.1), so it is another feed even at the same time.
  const isReplaced = (frozen: Event) =>
    projected.some((e) => frozenIdOf(e.id) === frozen.id && e.startTime >= frozen.startTime);
  return (
    projected
      .filter((e) => e.type === "bottle" && isEngineEmittedId(e.id) && !isDreamFeed(e))
      // An interval can hold half a minute, and the rules refuse a fractional start time.
      .map((e) => ({ ...e, startTime: Math.round(e.startTime) }))
      .map((e) => ({
        ...e,
        id: recordedIdForEvent(e),
        dayId: closingDayId,
        lifecycle: recordedLifecycle(e.startTime),
      }))
      .filter((e) => !isReplaced(e))
  );
}
