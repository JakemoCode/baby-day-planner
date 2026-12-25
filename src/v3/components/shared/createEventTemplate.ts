/**
 * Seed-event factory for the FAB "add event" flow. Returns a projected Event;
 * formToEvent decides the final lifecycle at save time.
 */

import { newEventId } from "../../lib/newEventId";
import { nextFreeSlot } from "../../lib/nextFreeSlot";
import { projectedLifecycle } from "../../lifecycle";
import { NO_OWNER } from "../../schemas";
import type { Event, Settings, TimeMin } from "../../schemas";

export type CreatableType = "nap" | "bottle" | "pump" | "extra";

export type BuildTemplateInput = {
  type: CreatableType;
  dayId: string;
  actuals: Event[];
  settings: Settings;
  /** Current time as TimeMin so the form opens with a sensible default. */
  nowMinutes: TimeMin;
  /**
   * Engine projections for slot collision avoidance. Without this, the builder could
   * claim an eventKey already occupied by a projection. Omit on /tomorrow (no cascade).
   */
  projected?: Event[];
};

export function buildCreateTemplate({
  type,
  dayId,
  actuals,
  settings,
  nowMinutes,
  projected,
}: BuildTemplateInput): Event {
  if (type === "bottle") {
    const nextN = nextFreeSlot("bottle", actuals, projected);
    return {
      id: newEventId("bottle"),
      dayId,
      eventKey: `bottle_${nextN}`,
      type: "bottle",
      kind: "instant",
      label: `Bottle ${nextN}`,
      startTime: nowMinutes,
      amountOz: settings.defaultBottleAmountOz,
      hasPutdown: false,
      owner: NO_OWNER, // owner required; new events start unassigned
      lifecycle: projectedLifecycle(),
    };
  }

  if (type === "nap") {
    // A nap logged by hand. The FAB mints the next slot; the save re-keys it into the
    // first projected slot that ends after its start (R3.12).
    const nextN = nextFreeSlot("nap", actuals, projected);
    return {
      id: newEventId("nap"),
      dayId,
      eventKey: `nap_${nextN}`,
      type: "nap",
      kind: "block",
      label: `Nap ${nextN}`,
      startTime: nowMinutes,
      endTime: nowMinutes + settings.defaultNapLengthMinutes,
      hasPutdown: false,
      owner: NO_OWNER,
      lifecycle: projectedLifecycle(),
    };
  }

  if (type === "pump") {
    const pumpId = newEventId("pump");
    return {
      id: pumpId,
      dayId,
      eventKey: pumpId,
      type: "pump",
      kind: "block",
      label: "Pump",
      startTime: nowMinutes,
      endTime: nowMinutes + settings.defaultPumpDurationMinutes,
      hasPutdown: false,
      owner: NO_OWNER, // owner required
      lifecycle: projectedLifecycle(),
    };
  }

  if (type === "extra") {
    // Custom events default to instant; formToEvent upgrades to block if the user adds an endTime.
    const extraId = newEventId("extra");
    return {
      id: extraId,
      dayId,
      eventKey: extraId,
      type: "extra",
      kind: "instant",
      label: "",
      startTime: nowMinutes,
      hasPutdown: false,
      owner: NO_OWNER, // owner required
      lifecycle: projectedLifecycle(),
    };
  }

  // CreatableType is exhaustive; this guards against stray callers passing an unsupported type.
  throw new Error(`buildCreateTemplate: unsupported type ${String(type)}`);
}
