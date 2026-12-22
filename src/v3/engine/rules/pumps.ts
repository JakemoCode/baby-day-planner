/**
 * R9.1 — Project a pump block for each settings.pumpTimes entry no logged pump fills (R9.4).
 * First entry anchors to day.wakeTime (R9.3). Eventkey = pump_HH:MM (R9.2).
 */

import { pumpEventKey, pumpScheduleFor } from "../../lib/pumpEntry";
import type { Context, Event, TimeMin } from "../../schemas";
import type { Rule } from "../evaluator";
import { hasType, projectedEvent } from "../helpers";
import { missingScheduledEvents } from "./missingScheduledEvents";

const isPump = hasType("pump");

const RuleProjectPumps: Rule = {
  id: "R9.1",
  description: "Project a pump instant for each settings.pumpTimes entry",
  matches: (events, ctx) => missingPumps(events, ctx).length > 0,
  produces: (events, ctx) => {
    const missing = missingPumps(events, ctx);
    if (missing.length === 0) return events;
    return [...events, ...missing.map((t) => buildProjectedPump(ctx, t))];
  },
};

type PumpTarget = {
  entry: number;
  startTime: TimeMin;
  eventKey: string;
  durationMinutes?: number;
};

/** The entries still to forecast. */
function missingPumps(events: readonly Event[], ctx: Context): PumpTarget[] {
  const pumps = events.filter(isPump);
  const filled = new Set(pumps.map((p) => p.pumpEntry));
  // The key becomes the doc id on save, so two entries at one time forecast one pump.
  const seen = new Set<string>();
  const targets: PumpTarget[] = [];
  pumpScheduleFor(ctx.day, ctx.settings).forEach((s, entry) => {
    const eventKey = pumpEventKey(s.time);
    if (filled.has(entry) || seen.has(eventKey)) return;
    seen.add(eventKey);
    targets.push({
      entry,
      startTime: s.time,
      eventKey,
      ...(s.durationMinutes !== undefined ? { durationMinutes: s.durationMinutes } : {}),
    });
  });
  return missingScheduledEvents(targets, pumps);
}

function buildProjectedPump(ctx: Context, target: PumpTarget): Event {
  const { entry, startTime, eventKey } = target;
  const duration = target.durationMinutes ?? ctx.settings.defaultPumpDurationMinutes;
  const event = projectedEvent({
    ctx,
    id: `proj_${eventKey}`,
    eventKey,
    type: "pump",
    kind: "block",
    startTime,
    endTime: startTime + duration,
    label: "Pump",
    owner: { slot: ctx.settings.pumpOwnerSlot },
  });
  return { ...event, pumpEntry: entry };
}

export const RULES: Rule[] = [RuleProjectPumps];
