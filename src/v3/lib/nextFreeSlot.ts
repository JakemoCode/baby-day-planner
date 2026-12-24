import { isRecorded, type Event, type EventType } from "../schemas";

/**
 * Next free `<type>_N` slot index, scanning actuals and (when provided) projections.
 * Must scan projections: recorded-only count can collide with an existing cascade slot.
 */
export function nextFreeSlot(type: EventType, actuals: Event[], projected?: Event[]): number {
  if (!projected) {
    return actuals.filter((e) => e.type === type && isRecorded(e.lifecycle)).length + 1;
  }
  const re = new RegExp(`^${type}_(\\d+)$`);
  let maxN = 0;
  const scan = (events: Event[]) => {
    for (const e of events) {
      if (e.type !== type) continue;
      const m = re.exec(e.eventKey);
      if (m && m[1]) {
        const n = parseInt(m[1], 10);
        if (n > maxN) maxN = n;
      }
    }
  };
  scan(actuals);
  scan(projected);
  return maxN + 1;
}
