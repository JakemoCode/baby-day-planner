/**
 * V3 Event defensive defaults. Fills `hasPutdown` (default `false`) and
 * derives `kind` if missing. Also delegates a one-time lifecycle migration
 * (PR-#166): `started`/`overridden` → `recorded`. Applied only at
 * `v3EventConverter.fromFirestore` — the single canonical seam.
 */

import { NO_OWNER, type Event, type EventKind, type EventType } from "../schemas";
import { migrateLegacyLifecycle, projectedLifecycle } from "../lifecycle";

function deriveKind(input: Partial<Event>): EventKind {
  if (input.kind) return input.kind;
  if (input.type === "nap" || input.type === "bedtime" || input.type === "wake_window") {
    return "block";
  }
  if (input.type === "extra" && input.endTime !== undefined) return "block";
  return "instant";
}

export function withV3EventDefaults(input: Partial<Event>): Event {
  const migratedLifecycle = migrateLegacyLifecycle(input.lifecycle, input.startTime ?? 0);
  const out: Event = {
    id: input.id ?? "",
    dayId: input.dayId ?? "",
    eventKey: input.eventKey ?? "",
    type: (input.type ?? "extra") as EventType,
    kind: deriveKind(input),
    // Events logged from decimal settings can hold fractions, which the next forecast inherits.
    startTime: Math.round(input.startTime ?? 0),
    label: input.label ?? "",
    hasPutdown: input.hasPutdown ?? false,
    // owner is required; pre-existing docs missing the field migrate to NO_OWNER on read.
    owner: input.owner ?? NO_OWNER,
    lifecycle: migratedLifecycle ?? input.lifecycle ?? projectedLifecycle(),
  };

  if (input.endTime !== undefined) {
    // A block stored under half a minute must not round to zero length, which cannot be saved.
    const least = input.endTime > (input.startTime ?? 0) ? out.startTime + 1 : out.startTime;
    out.endTime = Math.max(least, Math.round(input.endTime));
  }
  if (input.amountOz !== undefined) out.amountOz = input.amountOz;
  if (input.realizedForecast !== undefined) out.realizedForecast = input.realizedForecast;
  if (input.passedForecast !== undefined) out.passedForecast = input.passedForecast;
  if (input.reforecast !== undefined) out.reforecast = input.reforecast;
  if (input.movedFrom !== undefined) out.movedFrom = input.movedFrom;
  if (input.pumpVolumeOz !== undefined) out.pumpVolumeOz = input.pumpVolumeOz;
  if (input.pumpEntry !== undefined) out.pumpEntry = input.pumpEntry;

  return out;
}
