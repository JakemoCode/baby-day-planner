/** Canonical magic strings for event naming shared across engine, drawer, and persistence. */

import { newEventId } from "./newEventId";

/** Prefix on engine-emitted projected event ids; replaced by `recorded_*` only on persistence. */
export const ENGINE_PROJECTED_ID_PREFIX = "proj_";

export function isEngineEmittedId(id: string): boolean {
  return id.startsWith(ENGINE_PROJECTED_ID_PREFIX);
}

/** A nap slot with no doc behind it (projected or auto-promoted); R3.11 lets it be skipped for the day. */
export function isSkippableNap(e: { type: string; id: string }): boolean {
  return e.type === "nap" && isEngineEmittedId(e.id);
}

/** Dream-feed sentinel: type "bottle" but skipped by the cascade (fixed post-bedtime slot, not an anchor). */
export const DREAM_FEED_EVENT_KEY = "bottle_dream";

export function isDreamFeed(e: { eventKey: string }): boolean {
  return e.eventKey === DREAM_FEED_EVENT_KEY;
}

/** A logged dream feed is an ordinary bottle. Bedtime decides what it is called (`dreamFeedLabel.ts`). */
export function asOrdinaryBottle<T extends { eventKey: string }>(e: T): T {
  return isDreamFeed(e) ? { ...e, eventKey: "bottle_logged_dream" } : e;
}

/** True for a dream feed forecast, and for the ordinary bottle a save turned one into. */
export function beganAsDreamFeed(e: { id: string; eventKey: string }): boolean {
  return isDreamFeed(e) || e.id.startsWith(recordedIdFor(DREAM_FEED_EVENT_KEY));
}

/** The first bottle after bedtime is the dream feed (DOMAIN.md §5). An ordinary forecast that
 * passed untouched is not: nobody fed him then, so tonight's is still to come. */
export function canBeDreamFeed(e: { id: string; eventKey: string; passedForecast?: boolean }) {
  return e.passedForecast !== true || beganAsDreamFeed(e);
}

/** Deterministic Firestore doc id for a recorded event; idempotent re-saves overwrite the same doc. */
export function recordedIdFor(eventKey: string): string {
  return `recorded_${eventKey}`;
}

/**
 * A bottle whose slot renumbers (ADR-0007) — every bottle except the fixed-slot
 * dream-feed. Such bottles must key their doc id + owner state off something
 * other than the renumbering `eventKey`.
 */
function isRenumberableBottle(event: { type: string; eventKey: string }): boolean {
  return event.type === "bottle" && event.eventKey !== DREAM_FEED_EVENT_KEY;
}

/** Parse the R5.4 label ("Bottle N") → 1-based chronological position; null for unrecognized labels. */
const BOTTLE_POSITION_LABEL = /^Bottle (\d+)$/;
export function bottlePositionFromLabel(label: string): number | null {
  const match = BOTTLE_POSITION_LABEL.exec(label);
  return match ? Number(match[1]) : null;
}

/**
 * Doc id for a bottle the day-close freeze records, keyed off its (post-promotion, fixed)
 * startTime — mirrors the projected `proj_bottle_t<startTime>` id. ADR-0007:
 * the bottle `eventKey` (`bottle_N`) renumbers and diverges across unsynced
 * clients, so deriving a doc id from it orphaned docs (the zombie). startTime is
 * client-deterministic, so concurrent auto-promotes of the same feed converge.
 */
function recordedBottleIdFor(startTime: number): string {
  // An older day can hold a decimal wake time. Its forecasts are stored on the whole minute.
  return `recorded_bottle_t${Math.round(startTime)}`;
}

/** True for the doc id of a bottle that began as a forecast, whatever its live startTime. */
const RECORDED_BOTTLE_ID = /^recorded_bottle_t\d+(_[\da-f-]+)?$/;
export function isRecordedBottleId(id: string): boolean {
  return RECORDED_BOTTLE_ID.test(id);
}

/**
 * The deterministic recorded doc id for an event by create-mode (ADR-0007):
 * a forecast bottle keys off its own slot, since a nap can change the time it
 * shows at while a drawer is open; naps/bedtime (and the fixed-slot
 * dream-feed) keep `recorded_<eventKey>` because their keys don't renumber.
 * A user's save goes through `docIdForSave` instead.
 */
export function recordedIdForEvent(event: {
  type: string;
  eventKey: string;
  startTime: number;
  forecastSlot?: number;
}): string {
  if (isRenumberableBottle(event)) {
    return recordedBottleIdFor(event.forecastSlot ?? event.startTime);
  }
  return recordedIdFor(event.eventKey);
}

/** The doc id every save of this event writes; undefined for a forecast bottle, whose saves
 * each get their own (`docIdForSave`). */
export function fixedDocId(event: {
  id: string;
  type: string;
  eventKey: string;
}): string | undefined {
  if (!isEngineEmittedId(event.id)) return event.id;
  return event.type === "bottle" ? undefined : recordedIdFor(event.eventKey);
}

/** The doc id a save writes. A bottle keeps its id when its time is edited, on a phone this one may
 * not have heard from, so an id made from the time alone can replace another feed (R5.9, ADR-0007). */
export function docIdForSave(
  sourceId: string,
  saved: { id: string; type: string; eventKey: string; startTime: number },
): string {
  if (!isEngineEmittedId(sourceId)) return saved.id;
  return fixedDocId({ ...saved, id: sourceId }) ?? newEventId(recordedIdForEvent(saved));
}

/**
 * Key for a per-day owner override (`Day.ownerOverrides`). Bottles key off
 * **chronological position** (`bottle_pos_N`, from the R5.4 label) because their
 * `eventKey` slot renumbers and diverges across clients under the full-day
 * cascade (§F66); naps/wake/bedtime keep their position-stable `eventKey`.
 * Position-keyed overrides follow "the Nth bottle of the day", matching how
 * template `bottleOwners` map in R12.6.
 */
export function ownerOverrideKeyFor(event: {
  type: string;
  eventKey: string;
  label: string;
}): string {
  if (isRenumberableBottle(event)) {
    const pos = bottlePositionFromLabel(event.label);
    if (pos !== null) return `bottle_pos_${pos}`;
  }
  return event.eventKey;
}

/** Daycare singleton eventKeys; eventKey equals the EventType discriminant. Locked here to prevent drift between the daycare rule and drawer delete-suppression. */
export const DAYCARE_DROPOFF_EVENT_KEY = "daycare_dropoff";
export const DAYCARE_PICKUP_EVENT_KEY = "daycare_pickup";

/** Prefix that marks a cascade projection as coming from a recurring template; stripped by the drawer delete path to write `Day.suppressedRecurringIds`. */
export const RECURRING_KEY_PREFIX = "recurring:";

export function recurringEventKeyFor(id: string): string {
  return `${RECURRING_KEY_PREFIX}${id}`;
}

export function recurringIdFromEventKey(eventKey: string): string {
  return eventKey.startsWith(RECURRING_KEY_PREFIX)
    ? eventKey.slice(RECURRING_KEY_PREFIX.length)
    : eventKey;
}
