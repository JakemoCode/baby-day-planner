/**
 * Render-only "Dream Feed" label (SIMPLIFICATION_SCOPE.md §3 — zero engine logic).
 * Relabels the first bottle (by startTime) after bedtime when `dreamFeedEnabled`.
 * A recorded post-bedtime bottle IS the dream feed, unless it is an ordinary forecast that passed
 * untouched (`canBeDreamFeed`).
 */

import type { Event, Settings } from "../schemas";
import { hasType } from "../engine/helpers";
import { canBeDreamFeed } from "../lib/eventConventions";

const isBedtime = hasType("bedtime");
const isBottle = hasType("bottle");

/** A drawer save starts from the shown event, so the render-only label comes off here. */
export function withoutDreamFeedLabel(event: Event): Event {
  const { labelBeforeDreamFeed, ...stored } = event;
  return labelBeforeDreamFeed === undefined ? event : { ...stored, label: labelBeforeDreamFeed };
}

export function applyDreamFeedLabel(events: Event[], settings: Settings): Event[] {
  if (!settings.dreamFeedEnabled) return events;
  const bedtime = events.find(isBedtime);
  if (!bedtime) return events;

  // events array isn't time-sorted, so pick the earliest post-bedtime bottle explicitly.
  const target = events
    .filter((e) => isBottle(e) && e.startTime > bedtime.startTime && canBeDreamFeed(e))
    .reduce<
      Event | undefined
    >((earliest, e) => (earliest === undefined || e.startTime < earliest.startTime ? e : earliest), undefined);
  if (!target) return events;

  return events.map((e) =>
    e.id === target.id ? { ...e, labelBeforeDreamFeed: e.label, label: "Dream Feed" } : e,
  );
}
