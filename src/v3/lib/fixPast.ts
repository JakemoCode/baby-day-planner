/**
 * The one step every save to an open day goes through (BOTTLE_IDENTITY_SCOPE.md §4). It stores
 * the forecast bottles that have passed, then makes the change. After it, no save can move, bring
 * back or add a bottle in the past. Pure: `repositories/daySave.ts` reads and writes the database.
 */

import { firstBottleAt } from "../engine/rules/bottles";
import { standing } from "../engine/helpers";
import { projectDay } from "../engine/projectDay";
import { recordedLifecycle } from "../lifecycle";
import type { Day, Event, OwnershipTemplate, Settings, TimeMin } from "../schemas";
import { applyDreamFeedLabel } from "../ui/dreamFeedLabel";
import { MINUTES_PER_DAY } from "../ui/time";
import {
  asOrdinaryBottle,
  isDreamFeed,
  isEngineEmittedId,
  isRecordedBottleId,
  recordedIdForEvent,
} from "./eventConventions";
import { forecastSnapshotDocs } from "./forecastSnapshot";
import { nextFreeSlot } from "./nextFreeSlot";
import { intoFirstProjectedSlot } from "./realizeForecast";
import { EventDeletedError } from "./saveRefusal";

export type DayState = {
  day: Day;
  stored: Event[];
  settings: Settings;
  template?: OwnershipTemplate;
};

export type DayChange =
  /** `source` is the event the drawer was opened on. Absent for a new event. */
  | { kind: "save"; event: Event; source?: Event }
  | { kind: "delete"; ids: string[] }
  | { kind: "wake"; wakeTime: TimeMin }
  | { kind: "skip"; field: "suppressedNapKeys" | "suppressedRecurringIds"; value: string }
  | { kind: "skip"; field: "suppressedDaycareDay" | "suppressedDreamFeed" }
  | { kind: "settings"; settings: Settings };

/** The day after a save at `now`. */
export function applyChange(state: DayState, change: DayChange, now: TimeMin): DayState {
  const fixed = fixPast(state, now);
  const { day } = fixed;
  switch (change.kind) {
    case "save":
      return { ...fixed, stored: withSaved(fixed, change, now, state.day.pastFixedUntil) };
    case "delete":
      return withDeleted(fixed, change.ids, now);
    case "wake":
      return withWakeTime(fixed, change.wakeTime, now);
    case "skip":
      return { ...fixed, day: { ...day, ...skipped(day, change) } };
    case "settings":
      return { ...fixed, settings: change.settings };
  }
}

/** The day as it closes. History counts every stored bottle and shows its stored label, so one a
 * wake time took goes, and the rest get the numbers on screen. */
export function closeDay(state: DayState): DayState {
  const end = MINUTES_PER_DAY - 1;
  const fixed = fixPast(state, end);
  const labels = new Map(
    applyDreamFeedLabel(project(fixed, end), state.settings).map((e) => [e.id, e.label]),
  );
  const relabelled = (e: Event) => {
    const label = labels.get(e.id) ?? e.label;
    return e.type !== "bottle" || label === e.label ? e : { ...e, label };
  };
  return { ...fixed, stored: standing(fixed.stored).map(relabelled) };
}

function project({ day, settings, stored, template }: DayState, now: TimeMin): Event[] {
  return projectDay({
    day,
    settings,
    actuals: stored,
    nowMinutes: now,
    ...(template ? { template } : {}),
  });
}

function fixPast(state: DayState, now: TimeMin): DayState {
  const { day, stored } = state;
  const shown = project(state, now);
  const held = new Set(stored.map((e) => e.id));
  const passed = passedForecastDocs(shown, day.id, now).filter((e) => !held.has(e.id));
  return {
    ...state,
    stored: [...stored, ...passed],
    day: {
      ...withNextBottle(day, nextBottleAt(shown, now, day.nextBottleAt)),
      pastFixedUntil: Math.max(day.pastFixedUntil ?? 0, now),
      saveCount: (day.saveCount ?? 0) + 1,
    },
  };
}

function passedForecastDocs(shown: Event[], dayId: string, now: TimeMin): Event[] {
  const passed = shown.filter((e) => e.startTime <= now);
  const dreamFeed = passed
    .filter((e) => e.type === "bottle" && isDreamFeed(e) && isEngineEmittedId(e.id))
    .map((e) => ({
      ...asOrdinaryBottle(e),
      id: recordedIdForEvent(e),
      dayId,
      lifecycle: recordedLifecycle(e.startTime),
    }));
  return [...forecastSnapshotDocs(passed, dayId), ...dreamFeed].map(
    ({ forecastSlot: _engineOnly, ...e }) => ({ ...e, passedForecast: true }),
  );
}

function withNextBottle(day: Day, at: TimeMin | undefined): Day {
  const { nextBottleAt: _was, ...rest } = day;
  return at === undefined ? rest : { ...rest, nextBottleAt: at };
}

/** The next bottle by its own time, before a nap nudged it. One still ahead is never moved later,
 * so undoing a feed brings it back, and one that bedtime hides is kept. */
function nextBottleAt(shown: Event[], now: TimeMin, was: TimeMin | undefined): TimeMin | undefined {
  const next = shown
    .filter((e) => e.type === "bottle" && !isDreamFeed(e) && isEngineEmittedId(e.id))
    .filter((e) => e.startTime > now)
    .sort((a, b) => a.startTime - b.startTime)[0];
  if (next) {
    const slot = next.forecastSlot ?? next.startTime;
    return was !== undefined && was > now ? Math.min(was, slot) : slot;
  }
  const bedtime = shown.find((e) => e.type === "bedtime");
  return was !== undefined && bedtime && bedtime.startTime <= was ? was : undefined;
}

// ---------------------------------------------------------------------------
// Saving and deleting an event
// ---------------------------------------------------------------------------

/** The doc of a forecast that has passed, whether or not a save has stored it yet. */
export function passedForecastId(event: Event, now: TimeMin): string | undefined {
  const passed = event.type === "bottle" && isEngineEmittedId(event.id) && event.startTime <= now;
  return passed ? recordedIdForEvent(event) : undefined;
}

/** A bottle as a save stores it: touched, ordinary, and carrying `movedFrom` only if it is a
 * forecast set for later. A + bottle never was one, so moving it makes no forecast give way. */
export function bottleToStore(saved: Event, source: Event | undefined, now: TimeMin): Event {
  const {
    forecastSlot: _engineOnly,
    passedForecast: _untouched,
    reforecast: _taken,
    realizedForecast: tagged,
    movedFrom,
    ...bottle
  } = asOrdinaryBottle(saved);
  if (!source || saved.startTime <= now) return bottle;
  const wasForecast = isEngineEmittedId(source.id) || beganAsForecast(source);
  const from = movedFrom ?? (wasForecast ? source.startTime : undefined);
  if (from === undefined) return bottle;
  return {
    ...bottle,
    // Moved later by the version before, which did not store from when. The engine reads both.
    ...(tagged ? { realizedForecast: true as const } : {}),
    movedFrom: from,
    lifecycle: recordedLifecycle(now),
  };
}

/** The drawer picks a new nap's slot from the screen, which can be a save behind. If a nap already
 * has that slot, this is the stored nap at the same time, or else a new one in the next slot. */
function inFreeSlot(state: DayState, nap: Event, now: TimeMin): Event {
  const naps = state.stored.filter((s) => s.type === "nap");
  if (!naps.some((s) => s.eventKey === nap.eventKey)) return nap;
  const end = (e: Event) => e.endTime ?? e.startTime + state.settings.defaultNapLengthMinutes;
  const apart = (e: Event) => Math.abs(e.startTime - nap.startTime);
  const same = naps
    .filter((s) => s.startTime < end(nap) && nap.startTime < end(s))
    .sort((a, b) => apart(a) - apart(b))[0];
  if (same) return { ...nap, id: same.id, eventKey: same.eventKey, label: same.label };
  const projection = project(state, now);
  const n = nextFreeSlot("nap", state.stored, projection);
  const added = { ...nap, eventKey: `nap_${n}`, label: `Nap ${n}` };
  return intoFirstProjectedSlot({
    saved: { ...added, id: recordedIdForEvent(added) },
    projection,
  });
}

function withSaved(
  state: DayState,
  { event, source }: Extract<DayChange, { kind: "save" }>,
  now: TimeMin,
  fixedBefore = -1,
): Event[] {
  const { day, stored } = state;
  const put = (e: Event) => [...stored.filter((s) => s.id !== e.id), e];
  if (event.type !== "bottle") {
    const edited = source && !isEngineEmittedId(source.id) ? source.id : undefined;
    if (edited && !stored.some((s) => s.id === edited)) {
      throw new EventDeletedError(event.type === "extra" ? "event" : event.type);
    }
    const kept = source || event.type !== "nap" ? event : inFreeSlot(state, event, now);
    return put({ ...stored.find((s) => s.id === kept.id), ...kept });
  }
  const bottle = bottleToStore(event, source, now);
  const forecast = source && isEngineEmittedId(source.id);
  // The dream feed can be deleted while it is ahead, which leaves no doc to miss.
  if (forecast && isDreamFeed(source) && day.suppressedDreamFeed) {
    throw new EventDeletedError("bottle");
  }
  const id = forecast ? passedForecastId(source, now) : source?.id;
  // A nap can hold the next bottle back past the time the drawer opened on. It is still ahead.
  const slot = forecast ? source.forecastSlot : undefined;
  const stillAhead = slot !== undefined && slot === day.nextBottleAt;
  if (id === undefined || (stillAhead && !stored.some((s) => s.id === id))) return put(bottle);
  if (!stored.some((s) => s.id === id)) {
    // No save since it passed, so it was never stored for anyone to delete: a feed moved it.
    if (forecast && source.startTime > fixedBefore) return put(bottle);
    throw new EventDeletedError("bottle");
  }
  return put({ ...bottle, id });
}

function withDeleted(state: DayState, ids: string[], now: TimeMin): DayState {
  const { day, stored } = state;
  const deleted = stored.filter((e) => ids.includes(e.id));
  const gone = new Set(ids);
  let latest = day.forecastDeletedAt;
  for (const at of deleted.map((e) => forecastTimeOf(e, now))) {
    if (at === undefined) continue;
    latest = Math.max(latest ?? 0, at);
    // Deleting his first bottle also deletes the one that gave way to it.
    if (day.wakeTime !== undefined && at >= day.wakeTime) {
      for (const e of stored) if (e.reforecast) gone.add(e.id);
    }
  }
  return {
    ...state,
    stored: stored.filter((e) => !gone.has(e.id)),
    day: latest === undefined ? day : { ...day, forecastDeletedAt: latest },
  };
}

/** When a bottle that began as a forecast counted, or would have. A + never was one. */
function forecastTimeOf(e: Event, now: TimeMin): TimeMin | undefined {
  if (!beganAsForecast(e)) return undefined;
  const at = e.startTime <= now ? e.startTime : e.movedFrom;
  return at !== undefined && at <= now ? at : undefined;
}

const beganAsForecast = (e: Event) => e.type === "bottle" && isRecordedBottleId(e.id);

function skipped(day: Day, change: Extract<DayChange, { kind: "skip" }>): Partial<Day> {
  if (!("value" in change)) return { [change.field]: true };
  const { field, value } = change;
  return { [field]: [...new Set([...day[field], value])] };
}

// ---------------------------------------------------------------------------
// Correcting the wake time
// ---------------------------------------------------------------------------

function withWakeTime(state: DayState, wakeTime: TimeMin, now: TimeMin): DayState {
  const day = { ...state.day, wakeTime };
  if (state.day.wakeTime === undefined) return { ...state, day };
  const { take, restore, drop, next } = afterWake(state, state.day.wakeTime, day, now);
  return {
    ...state,
    day: withNextBottle(day, next),
    stored: state.stored
      .filter((e) => !drop.includes(e.id))
      .map((e) => {
        if (e.id === take) return { ...e, reforecast: true };
        if (!restore.includes(e.id)) return e;
        const { reforecast: _taken, ...back } = e;
        return back;
      }),
  };
}

type WakeMoves = { take?: string; restore: string[]; drop: string[]; next?: TimeMin };

/**
 * The latest bottle nobody touched, from before he woke, gives way to his first one (`take`). A
 * bottle an earlier correction took comes back when it fits the new wake time (`restore`), unless
 * a forecast has counted since (`drop`). If a forecast since he woke counts already, nothing moves.
 */
function afterWake(
  { stored, settings }: DayState,
  oldWake: TimeMin,
  day: Day & { wakeTime?: TimeMin },
  now: TimeMin,
): WakeMoves {
  const wake = day.wakeTime!;
  const buffer = settings.bottleChain.bufferAfterWakeMinutes;
  const chain = stored.filter((e) => e.type === "bottle" && !isDreamFeed(e) && e.startTime <= now);
  const taken = chain.filter((e) => e.reforecast);
  const sinceOld = standing(chain).filter((e) => e.startTime >= oldWake);
  const given = sinceOld.some(beganAsForecast);
  const back = given ? [] : taken.filter((e) => e.startTime >= wake);
  const moves = { restore: back.map((e) => e.id), drop: given ? taken.map((e) => e.id) : [] };
  const kept = day.nextBottleAt;
  const nextAt = (at: TimeMin | undefined): WakeMoves =>
    at === undefined ? moves : { ...moves, next: at };

  if ((day.forecastDeletedAt ?? -1) >= wake) return nextAt(kept);
  const since = [...standing(chain), ...back].filter((e) => e.startTime >= wake);
  if (since.some(beganAsForecast)) {
    return nextAt(sinceOld.length > 0 && back.length === 0 ? kept : undefined);
  }
  const usual = firstBottleAt(day, settings);
  const keptAhead = kept !== undefined && kept > now ? kept : Infinity;
  const first = usual > now ? usual : Math.min(keptAhead, now + buffer);
  const latest = sinceOld
    .filter((e) => e.passedForecast)
    .sort((a, b) => b.startTime - a.startTime)[0];
  return { ...nextAt(first), ...(latest ? { take: latest.id } : {}) };
}
