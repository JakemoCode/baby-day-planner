import type { Event, TimeMin } from "../schemas";

// ENGINE_SPEC R6.2: the putdown lasts the whole lead, so no clamp at midnight.
export function putdownStartFor(event: Pick<Event, "startTime">, leadMinutes: TimeMin): TimeMin {
  return event.startTime - leadMinutes;
}
