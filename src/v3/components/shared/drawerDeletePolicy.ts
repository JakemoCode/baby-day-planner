/** Drawer destructive-action policy (delete / reset / none), extracted for testability. */

import type { Event } from "../../schemas";
import { isRecorded } from "../../schemas";
import {
  isDreamFeed,
  isEngineEmittedId,
  isSkippableNap,
  recordedIdFor,
} from "../../lib/eventConventions";

/** True when the destructive action routes to a per-day suppression rather than a Firestore delete. */
export function hasSuppressionDelete(event: Event): boolean {
  return (
    event.type === "daily_recurring" ||
    event.type === "daycare_dropoff" ||
    event.type === "daycare_pickup" ||
    (event.type === "bottle" && isDreamFeed(event)) ||
    isSkippableNap(event)
  );
}

/**
 * What the drawer's destructive button does for this event:
 *
 * - `"reset"`: a recorded nap or bedtime goes back to its forecast, because deleting its
 *   `recorded_*` doc lets the engine forecast the slot again.
 * - `"delete"`: the event goes and stays gone. A bottle, logged or a forecast that has passed, a
 *   one-off (uuid id), a pump, an extra, or a skip (including a doc-less nap slot, R3.11).
 * - `"none"`: create mode, no handler, or a forecast with no doc and nothing to skip.
 */
export type DrawerDestructiveAction = "delete" | "reset" | "none";

export function drawerDestructiveAction(
  event: Event,
  opts: { mode: "edit" | "create"; hasOnDelete: boolean },
): DrawerDestructiveAction {
  if (opts.mode !== "edit" || !opts.hasOnDelete) return "none";
  // Suppression types skip-for-the-day rather than delete a doc — valid even while
  // projected (proj_ id), so this must precede the engine-emitted short-circuit.
  if (hasSuppressionDelete(event)) return "delete";
  if (!isRecorded(event.lifecycle)) return "none";
  // A bottle that has passed can always be deleted: the save that deletes it stores it first.
  if (event.type === "bottle") return "delete";
  // Engine-emitted ids have no persisted doc: acting would be a visual no-op.
  if (isEngineEmittedId(event.id)) return "none";
  const isRhythmSlot =
    (event.type === "nap" || event.type === "bedtime") &&
    event.id === recordedIdFor(event.eventKey);
  return isRhythmSlot ? "reset" : "delete";
}

/** True when the drawer should render a destructive affordance (delete OR reset). */
export function canDeleteEvent(
  event: Event,
  opts: { mode: "edit" | "create"; hasOnDelete: boolean },
): boolean {
  return drawerDestructiveAction(event, opts) !== "none";
}
