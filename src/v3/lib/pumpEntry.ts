/**
 * Which `settings.pumpTimes` entry a logged pump fills (ENGINE_SPEC §R9.4). Decided once,
 * when the pump is saved, and stored as `Event.pumpEntry`.
 */

import type { Day, Event, PumpSession, Settings, TimeMin } from "../schemas";
import { isEngineEmittedId } from "./eventConventions";

/** Fitted to this household: all but 4 of 794 pumps logged within 90 min, nearest extra at 120. */
const MAX_MINUTES_FROM_ENTRY = 90;

export type OpenPumpEntry = { entry: number; startTime: TimeMin };

/** `pump_HH:MM`, zero-padded, 24-hour (R9.2). */
export function pumpEventKey(time: TimeMin): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `pump_${pad(Math.floor(time / 60))}:${pad(time % 60)}`;
}

const TIME_KEY = /^pump_\d{2}:\d{2}$/;

/** The day's schedule in entry order, the first entry moved to wake (R9.3). */
export function pumpScheduleFor(day: Day, settings: Settings): PumpSession[] {
  return settings.pumpTimes.map((s, i) =>
    i === 0 && day.wakeTime !== undefined ? { ...s, time: day.wakeTime } : s,
  );
}

/** The open entry nearest `startTime`, or null when none is close enough: an extra pump. */
function nearestOpenEntry(startTime: TimeMin, open: readonly OpenPumpEntry[]): number | null {
  const gap = (o: OpenPumpEntry) => Math.abs(o.startTime - startTime);
  const [nearest] = [...open].sort((a, b) => gap(a) - gap(b) || a.entry - b.entry);
  return nearest && gap(nearest) <= MAX_MINUTES_FROM_ENTRY ? nearest.entry : null;
}

/** Stamps a pump added with the + button, against the pumps still forecast on screen. */
export function withPumpEntry(saved: Event, projection: readonly Event[]): Event {
  const open = projection.flatMap((e) =>
    isEngineEmittedId(e.id) && typeof e.pumpEntry === "number"
      ? [{ entry: e.pumpEntry, startTime: e.startTime }]
      : [],
  );
  return { ...saved, pumpEntry: nearestOpenEntry(saved.startTime, open) };
}

/**
 * Stamps pumps stored before `pumpEntry` existed. A `pump_HH:MM` key was written by tapping
 * a forecast, and only the first entry's key moved with wake, so an unmatched one is entry 0.
 */
export function withLegacyPumpEntries(
  actuals: readonly Event[],
  day: Day,
  settings: Settings,
): Event[] {
  const isLegacy = (e: Event) => e.type === "pump" && e.pumpEntry === undefined;
  if (settings.pumpTimes.length === 0 || !actuals.some(isLegacy)) return [...actuals];

  const entryKeys = settings.pumpTimes.map((s) => pumpEventKey(s.time));
  const legacy = actuals.filter(isLegacy);
  const stamps = new Map<string, number | null>();
  for (const e of legacy) {
    if (TIME_KEY.test(e.eventKey)) stamps.set(e.id, Math.max(0, entryKeys.indexOf(e.eventKey)));
  }

  const filled = new Set([...actuals.map((e) => e.pumpEntry), ...stamps.values()]);
  const schedule = pumpScheduleFor(day, settings);
  const unkeyed = legacy.filter((e) => !stamps.has(e.id));
  for (const e of unkeyed.sort((a, b) => a.startTime - b.startTime)) {
    const open = schedule.flatMap((s, entry) =>
      filled.has(entry) ? [] : [{ entry, startTime: s.time }],
    );
    const entry = nearestOpenEntry(e.startTime, open);
    stamps.set(e.id, entry);
    filled.add(entry);
  }
  return actuals.map((e) => {
    const entry = stamps.get(e.id);
    return entry === undefined ? e : { ...e, pumpEntry: entry };
  });
}
