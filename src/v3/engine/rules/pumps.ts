/**
 * R9.1 — Project a pump block for each settings.pumpTimes entry no logged pump fills or
 * overlaps (R9.4).
 * First entry anchors to day.wakeTime (R9.3). Eventkey = pump_HH:MM (R9.2).
 */

import type { Context, Event, PumpSession, TimeMin } from "../../schemas";
import { isRecorded } from "../../schemas";
import type { Rule } from "../evaluator";
import { hasType, projectedEvent } from "../helpers";
import { missingScheduledEvents } from "./missingScheduledEvents";

const isPump = hasType("pump");

/** Fitted to this household's data; see the replay in the PR that added it. */
const MAX_MINUTES_FROM_ENTRY = 90;

const RuleProjectPumps: Rule = {
  id: "R9.1",
  description: "Project a pump instant for each settings.pumpTimes entry",
  matches: (events, ctx) => missingPumps(events, ctx).length > 0,
  produces: (events, ctx) => {
    const missing = missingPumps(events, ctx);
    if (missing.length === 0) return events;
    return [...events, ...missing.map((entry) => buildProjectedPump(ctx, entry))];
  },
};

type PumpEntry = Required<PumpSession> & { index: number };

/** The day's schedule: the first entry moved to wake (R9.3), entries at one time as one. */
function pumpEntries(ctx: Context): PumpEntry[] {
  const { wakeTime } = ctx.day;
  const entries = ctx.settings.pumpTimes.map((s, index) => ({
    index,
    time: index === 0 && wakeTime !== undefined ? wakeTime : s.time,
    durationMinutes: s.durationMinutes ?? ctx.settings.defaultPumpDurationMinutes,
  }));
  return entries.filter((e, i) => entries.findIndex((o) => o.time === e.time) === i);
}

/**
 * R9.4 matching: which entry does a pump fill? A tapped forecast stored its entry, a fact. Any
 * other pump is matched afresh each time, because correcting wake or a pump changes the answer.
 */
function filledEntries(entries: readonly PumpEntry[], pumps: readonly Event[]): Set<number> {
  const filled = new Set(pumps.flatMap((p) => p.pumpEntry ?? []));
  for (const { startTime, pumpEntry } of pumps) {
    if (pumpEntry !== undefined) continue;
    const gap = (e: PumpEntry) => Math.abs(e.time - startTime);
    const [nearest] = [...entries].sort((a, b) => gap(a) - gap(b) || a.time - b.time);
    if (nearest && gap(nearest) <= MAX_MINUTES_FROM_ENTRY) filled.add(nearest.index);
  }
  return filled;
}

function missingPumps(events: readonly Event[], ctx: Context): PumpEntry[] {
  const pumps = events.filter(isPump);
  const entries = pumpEntries(ctx);
  const filled = filledEntries(entries, pumps);
  const open = entries
    .filter((e) => !filled.has(e.index))
    .map((e) => ({ ...e, eventKey: pumpEventKey(e.time) }));
  const committed = pumps.filter((p) => isRecorded(p.lifecycle));
  const { defaultPumpDurationMinutes } = ctx.settings;
  // The key becomes the doc id on save, so one already stored must not be offered again.
  return missingScheduledEvents(open, pumps).filter(
    (e) => !overlapsCommittedPump(e, committed, defaultPumpDurationMinutes),
  );
}

/** R9.4 guard: would this forecast be drawn over a pump that happened? It has no delete button. */
function overlapsCommittedPump(
  entry: PumpEntry,
  committed: readonly Event[],
  defaultDuration: number,
): boolean {
  const end = entry.time + entry.durationMinutes;
  return committed.some(
    (p) => entry.time < (p.endTime ?? p.startTime + defaultDuration) && p.startTime < end,
  );
}

/** Format a TimeMin as `pump_HH:MM` (zero-padded, 24-hour, cross-day safe). */
function pumpEventKey(time: TimeMin): string {
  const hours = Math.floor(time / 60);
  const minutes = time % 60;
  return `pump_${pad2(hours)}:${pad2(minutes)}`;
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function buildProjectedPump(ctx: Context, entry: PumpEntry): Event {
  const eventKey = pumpEventKey(entry.time);
  const event = projectedEvent({
    ctx,
    id: `proj_${eventKey}`,
    eventKey,
    type: "pump",
    kind: "block",
    startTime: entry.time,
    endTime: entry.time + entry.durationMinutes,
    label: "Pump",
    owner: { slot: ctx.settings.pumpOwnerSlot },
  });
  return { ...event, pumpEntry: entry.index };
}

export const RULES: Rule[] = [RuleProjectPumps];
