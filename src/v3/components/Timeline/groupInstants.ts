import type { Event, TimeMin } from "../../schemas";

export type InstantGroup = {
  /** Earliest startTime in the group — used to anchor on the time axis. */
  startMinutes: TimeMin;
  /** Latest startTime in the group; equals startMinutes for single-time groups, spans the range for merged clusters. */
  endMinutes: TimeMin;
  /** Stable React key. Single-time groups use a different shape than merged. */
  key: string;
  items: Event[];
};

/** Groups instants by startTime; same-time events fan horizontally, never stack vertically. Blocks excluded. */
export function groupInstants(events: Event[]): InstantGroup[] {
  const buckets = new Map<TimeMin, Event[]>();
  for (const e of events) {
    if (e.kind !== "instant") continue;
    const list = buckets.get(e.startTime) ?? [];
    list.push(e);
    buckets.set(e.startTime, list);
  }

  return Array.from(buckets.entries())
    .map(([startMinutes, items]) => ({
      startMinutes,
      endMinutes: startMinutes,
      key: `instant-group-${startMinutes}`,
      items,
    }))
    .sort((a, b) => a.startMinutes - b.startMinutes);
}

/** Most lines a merged cluster draws; the last becomes "+N more" when there are extra events. */
export const MAX_CLUSTER_ROWS = 4;

/**
 * Merges groups whose chips would overlap on the y-axis into a single collapsed cluster.
 * Strict less-than gap comparison: exact-threshold is "just clears."
 * A cluster is centered on its time, so each row past the first adds half of
 * `extraRowMinutes` to the room it needs on either side. Growing can bring it within
 * reach of the group above, so every merge is rechecked against the one before.
 */
export function mergeNearbyGroups(
  groups: InstantGroup[],
  collisionMinutes: number,
  extraRowMinutes = 0,
): InstantGroup[] {
  const extraRows = (g: InstantGroup) => Math.min(g.items.length, MAX_CLUSTER_ROWS) - 1;
  const collide = (a: InstantGroup, b: InstantGroup) =>
    b.startMinutes - a.endMinutes <
    collisionMinutes + ((extraRows(a) + extraRows(b)) * extraRowMinutes) / 2;

  const out: InstantGroup[] = [];
  for (const group of groups) {
    let last = group;
    for (let prev = out.at(-1); prev && collide(prev, last); prev = out.at(-1)) {
      out.pop();
      const endMinutes = Math.max(prev.endMinutes, last.endMinutes);
      last = {
        startMinutes: prev.startMinutes,
        endMinutes,
        // Distinguishes a merged group from any single-time donor.
        key: `instant-cluster-${prev.startMinutes}-${endMinutes}`,
        items: [...prev.items, ...last.items],
      };
    }
    out.push(last);
  }
  return out;
}
