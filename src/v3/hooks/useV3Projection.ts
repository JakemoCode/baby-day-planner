"use client";

/**
 * Composes engine + nowMinutes + day/settings/actuals into a sorted Event[] for the timeline.
 * Not memoized: engine is pure and sub-millisecond; the 30s tick drives delta refreshes.
 */

import { useNowMinutes } from "../../hooks/useNowMinutes";
import { projectDay } from "../engine/projectDay";
import type { Day, Event, OwnershipTemplate, Settings } from "../schemas";
import { renderProjection } from "../ui/renderProjection";
import { currentLocalDate, minutesOnDay } from "../ui/time";

export type UseV3ProjectionInput = {
  day: Day | null;
  settings: Settings | null;
  actuals: Event[];
  template?: OwnershipTemplate;
  /** A real day's date, which can be ahead of this phone's, or last night's just after midnight.
   * Omit for a preview, whose date means nothing. */
  onDate?: string;
};

export function useV3Projection(input: UseV3ProjectionInput): Event[] {
  const minutes = useNowMinutes();
  if (input.day === null || input.settings === null) {
    return [];
  }
  const nowMinutes = input.onDate
    ? minutesOnDay(input.onDate, { date: currentLocalDate(), minutes })
    : minutes;
  const events = projectDay({
    day: input.day,
    settings: input.settings,
    actuals: input.actuals,
    nowMinutes,
    ...(input.template !== undefined ? { template: input.template } : {}),
  });
  return renderProjection(events, input.settings, nowMinutes);
}
