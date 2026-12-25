/**
 * R5 — Bottle cascade: anchor → forward-walk → snap-out-of-nap, bedtime-capped.
 * R5.4 — Chronological renumber of bottle labels (recorded + projected).
 * R5.5 — Dream-feed emission.
 */

import type { Context, Event } from "../../schemas";
import type { Rule } from "../evaluator";
import { forecastIntervalMinutes, intervalForAmount } from "../bottleIntervalRules";
import { isBedtime, isBottle, isProjected, projectedEvent } from "../helpers";
import { MINUTES_PER_DAY } from "../../ui/time";
import {
  beganAsDreamFeed,
  canBeDreamFeed,
  DREAM_FEED_EVENT_KEY,
  isDreamFeed,
} from "../../lib/eventConventions";
import { napRegions, snapBottleTime } from "./bottleSnap";

const MIDNIGHT = MINUTES_PER_DAY;

/** Parse `bottle_N` → N; returns null for non-numbered keys (e.g. `bottle_dream`). */
function bottleIndexFromKey(eventKey: string): number | null {
  const match = /^bottle_(\d+)$/.exec(eventKey);
  return match ? parseInt(match[1]!, 10) : null;
}

/**
 * Upper bound for the forward cascade: bedtime.startTime if present, else
 * midnight. Bottles outside [wakeTime, cap) are day members but never
 * anchor the cascade.
 */
function forwardCapFor(events: Event[]): number {
  const bedtime = events.find(isBedtime);
  if (!bedtime) return MIDNIGHT;
  return Math.min(MIDNIGHT, bedtime.startTime);
}

// ID keyed to startTime so it stays stable across R5.4 renumber passes;
// slot-keyed ids would change each pass and defeat the fixed-point check.
function buildBottleProjection(
  ctx: Context,
  id: string,
  eventKey: string,
  label: string,
  startTime: number,
): Event {
  return projectedEvent({
    ctx,
    id,
    eventKey,
    type: "bottle",
    kind: "instant",
    startTime,
    label,
    amountOz: ctx.settings.defaultBottleAmountOz,
  });
}

function buildProjectedBottle(ctx: Context, n: number, startTime: number): Event {
  return buildBottleProjection(
    ctx,
    `proj_bottle_t${startTime}`,
    `bottle_${n}`,
    `Bottle ${n}`,
    startTime,
  );
}

/** Projected dream-feed bottle; distinct eventKey keeps it out of cascade dedup logic. */
function buildProjectedDreamFeed(ctx: Context, startTime: number): Event {
  return buildBottleProjection(
    ctx,
    `proj_${DREAM_FEED_EVENT_KEY}`,
    DREAM_FEED_EVENT_KEY,
    "Dream Feed",
    startTime,
  );
}

// ---------------------------------------------------------------------------
// R5 — Sequential bottle cascade (unified)
// ---------------------------------------------------------------------------

const RuleSequentialBottleCascade: Rule = {
  id: "R5",
  description:
    "Sequential bottle cascade: anchor → propose → snap-out-of-nap → advance, bidirectional, midnight-capped",
  // No hard dependsOn R3.1 — some bottle tests run without nap rules.
  matches: (events, ctx) => {
    if (ctx.day.wakeTime === undefined) return false;
    return canCascade(events, ctx);
  },
  produces: (events, ctx) => projectBottleChain(events, ctx),
};

/** `at` is where the forecast shows, `slot` where the chain put it before a nap moved it. */
type Slot = { at: number; slot: number };

/** R5.11: when the first bottle is due. A feed before waking does not delay it (DOMAIN.md §2). */
export function firstBottleAt(day: Context["day"], settings: Context["settings"]): number {
  return day.wakeTime! + settings.bottleChain.bufferAfterWakeMinutes;
}

type CascadeInputs = {
  wakeTime: number;
  cap: number;
  seedTime: number;
  /** Recorded chain bottles in [wakeTime, cap), sorted ascending. */
  anchors: Event[];
  /** Forecasts moved later, including past bedtime. */
  moved: Event[];
  snap: (proposed: number) => number;
};

/** Shared setup so canCascade + projectBottleChain compute the identical schedule. */
function bottleCascadeInputs(events: Event[], ctx: Context): CascadeInputs | null {
  const wakeTime = ctx.day.wakeTime;
  if (wakeTime === undefined) return null;
  const cap = forwardCapFor(events);
  const regions = napRegions(events);

  const snap = (proposed: number) =>
    snapBottleTime(proposed, {
      events,
      regions,
      putdownLeadMinutes: ctx.settings.putdownLeadMinutes,
      defaultNapLengthMinutes: ctx.settings.defaultNapLengthMinutes,
      nowMinutes: ctx.nowMinutes,
    });

  const anchors = events
    .filter(
      (b) =>
        isBottle(b) &&
        !isProjected(b) &&
        !isDreamFeed(b) &&
        b.startTime >= wakeTime &&
        b.startTime < cap,
    )
    .sort((a, b) => a.startTime - b.startTime);

  const seedTime = firstBottleAt(ctx.day, ctx.settings);
  const moved = events
    .filter((b) => isBottle(b) && !isProjected(b) && b.movedFrom !== undefined)
    .filter((b) => !beganAsDreamFeed(b));
  return { wakeTime, cap, seedTime, anchors, moved, snap };
}

/**
 * The forecast bottle times for the whole day: wake + buffer, then every interval up to the cap,
 * starting over from each recorded bottle it reaches (R5.1). Nothing is placed at or before
 * `day.pastFixedUntil`, except the next bottle: it has not been given, so it is kept even when a
 * nap has held it past its own time.
 */
function computeBottleProjectionTimes(inputs: CascadeInputs, ctx: Context): Slot[] {
  const { wakeTime, cap, seedTime, anchors, moved, snap } = inputs;
  const defaultInterval = ctx.settings.defaultBottleIntervalMinutes;
  const rules = ctx.settings.bottleIntervalRules;
  const projInterval = forecastIntervalMinutes(ctx.settings);

  // The cursor has reached this recorded bottle → re-seed the forecast forward from
  // it. NO look-ahead absorption: a recorded feed never deletes an earlier forecast
  // slot (ENGINE_SPEC §R5.1/5.9 — the #300 absorption window was a rejected deviation).
  const anchorReached = (t: number, anchor: Event | undefined): boolean =>
    anchor !== undefined && anchor.startTime <= t;

  const fixedUntil = ctx.day.pastFixedUntil ?? -1;
  const kept = ctx.day.nextBottleAt;
  const given = anchors.some((a) => a.startTime >= (kept ?? 0) && a.startTime <= fixedUntil);
  const next = given ? undefined : kept;
  const times: Slot[] = [];
  // The first bottle was deleted before its time came round again: the day goes on from the next one.
  const firstDeleted = seedTime > fixedUntil && (ctx.day.forecastDeletedAt ?? -1) >= wakeTime;
  let cursor = firstDeleted ? Math.max(seedTime, next ?? 0) : seedTime;
  let anchorIdx = 0;
  let lastPlaced = wakeTime - 1;
  // Re-seed the cascade forward from a consumed anchor (re-flow at its amount's interval).
  const consume = (a: Event): void => {
    cursor = a.startTime + intervalForAmount(rules, a.amountOz, defaultInterval);
    lastPlaced = a.startTime;
    anchorIdx++;
  };
  for (let guard = 0; cursor < cap && guard < 64; guard++) {
    const anchor = anchors[anchorIdx];
    if (anchorReached(cursor, anchor)) {
      consume(anchor!);
      continue;
    }
    // The past is fixed: step over it. Nothing from the next bottle's own time on has happened yet.
    if (cursor <= fixedUntil && !(next !== undefined && cursor >= next)) {
      cursor = next ?? cursor + projInterval;
      continue;
    }
    const nudged = snap(cursor);
    const placed = cursor > fixedUntil && nudged <= fixedUntil ? cursor : nudged;
    if (placed >= cap || placed < wakeTime || placed <= lastPlaced) break;
    if (anchorReached(placed, anchor)) {
      consume(anchor!);
      continue;
    }
    // Tagged by the version before `movedFrom`. Still on the day that was open when it shipped.
    if (anchor?.realizedForecast === true && placed >= anchor.startTime - projInterval) {
      consume(anchor);
      continue;
    }
    // A forecast moved later: its own slot, and any up to its new time, give way. One the version
    // before moved reaches back as its tag did, since `movedFrom` is not where it began.
    const inReach = (b: Event) =>
      b.realizedForecast
        ? placed >= b.movedFrom! - projInterval
        : placed > b.movedFrom! - projInterval / 2;
    const over = moved.find((b) => inReach(b) && placed < b.startTime);
    if (over) {
      cursor = over.startTime;
      if (anchorReached(cursor, anchor)) continue;
      cursor += intervalForAmount(rules, over.amountOz, defaultInterval);
      continue;
    }
    times.push({ at: placed, slot: cursor });
    lastPlaced = placed;
    cursor = placed + projInterval;
  }
  return times;
}

/**
 * Fires when materialized bottle projections differ from the full-day schedule
 * (something to add, remove, or re-place); false at the fixed point.
 */
function canCascade(events: Event[], ctx: Context): boolean {
  const inputs = bottleCascadeInputs(events, ctx);
  if (inputs === null) return false;
  const { wakeTime, cap } = inputs;
  // Any projected non-dream bottle outside the window is stale → recompute.
  const hasStale = events.some(
    (b) =>
      isBottle(b) &&
      isProjected(b) &&
      !isDreamFeed(b) &&
      (b.startTime < wakeTime || b.startTime >= cap),
  );
  if (hasStale) return true;
  const want = computeBottleProjectionTimes(inputs, ctx).sort((a, b) => a.at - b.at);
  const current = events
    .filter((b) => isBottle(b) && isProjected(b) && !isDreamFeed(b))
    .sort((a, b) => a.startTime - b.startTime);
  if (current.length !== want.length) return true;
  return current.some((b, i) => b.startTime !== want[i]!.at || b.forecastSlot !== want[i]!.slot);
}

function projectBottleChain(events: Event[], ctx: Context): Event[] {
  const inputs = bottleCascadeInputs(events, ctx);
  if (inputs === null) return events;

  // Recompute ALL projected non-dream bottles from the anchors (pure ⇒ idempotent).
  // Recorded bottles, dream-feed, and non-bottle events pass through untouched.
  const kept = events.filter((e) => !(isBottle(e) && isProjected(e) && !isDreamFeed(e)));
  const times = computeBottleProjectionTimes(inputs, ctx);

  // Stable initial key index; R5.4 renumbers the final set chronologically.
  const maxIndex = kept.filter(isBottle).reduce((m, b) => {
    const idx = bottleIndexFromKey(b.eventKey);
    return idx !== null ? Math.max(m, idx) : m;
  }, 0);
  let nextIndex = maxIndex + 1;

  const projections = times.map((t) => ({
    ...buildProjectedBottle(ctx, nextIndex++, t.at),
    forecastSlot: t.slot,
  }));
  return [...kept, ...projections];
}

// ---------------------------------------------------------------------------
// R5.4 — Renumber bottles chronologically
// ---------------------------------------------------------------------------

/**
 * Renumbers bottle DISPLAY LABELS chronologically — the Nth bottle of the day
 * (by startTime) is "Bottle N", whether recorded or projected (DOMAIN.md §2,
 * EC-B3/EC-B4). Firestore eventKeys stay stable: recorded bottles keep their
 * pinned eventKey; projected bottles fill the slots after the highest recorded
 * number (so the owner-by-index mapping in R12.6 is unaffected). Engine-side
 * only. The label is a render concept; a bottle's identity is its doc id (ADR-0007).
 */
const RuleRenumberBottlesChronologically: Rule = {
  id: "R5.4",
  description:
    "Renumber bottle labels chronologically (all bottles); projected eventKeys fill after max recorded, recorded eventKeys frozen",
  dependsOn: ["R5"],
  matches: (events) => {
    const target = computeRenumber(events);
    for (const b of bottlesByStartTime(events)) {
      const next = target.get(b.id);
      if (!next) continue;
      if (b.label !== next.label) return true;
      if (b.lifecycle.state === "projected" && b.eventKey !== next.eventKey) return true;
    }
    return false;
  },
  produces: (events) => {
    const target = computeRenumber(events);
    return events.map((e) => {
      if (!isBottle(e)) return e;
      if (isDreamFeed(e)) return e; // stable eventKey/label; renumber would break R5.5 identity check
      const next = target.get(e.id);
      if (!next) return e;
      if (e.lifecycle.state === "projected") {
        if (e.eventKey === next.eventKey && e.label === next.label) return e;
        return { ...e, eventKey: next.eventKey, label: next.label };
      }
      // Recorded: the stored eventKey never changes (R5.5) but is not unique across
      // clients; identity is the doc id (ADR-0007). Only the display label renumbers.
      if (e.label === next.label) return e;
      return { ...e, label: next.label };
    });
  },
};

/**
 * Maps bottle id → { eventKey, label }. Label is the 1-based chronological
 * position for every bottle. eventKey is the projected slot (after the highest
 * recorded number) for projected bottles, or the unchanged pinned key for
 * recorded bottles.
 */
function computeRenumber(events: Event[]): Map<string, { eventKey: string; label: string }> {
  const all = bottlesByStartTime(events);
  let maxRecorded = 0;
  for (const b of all) {
    if (b.lifecycle.state === "projected") continue;
    const idx = bottleIndexFromKey(b.eventKey);
    if (idx !== null && idx > maxRecorded) maxRecorded = idx;
  }
  let slot = maxRecorded + 1; // projected eventKeys start above every recorded number
  const result = new Map<string, { eventKey: string; label: string }>();
  let position = 1;
  for (const b of all) {
    const label = `Bottle ${position}`;
    if (b.lifecycle.state === "projected") {
      result.set(b.id, { eventKey: `bottle_${slot}`, label });
      slot++;
    } else {
      result.set(b.id, { eventKey: b.eventKey, label });
    }
    position++;
  }
  return result;
}

function bottlesByStartTime(events: Event[]): Event[] {
  // Exclude dream-feed; including it would shift rhythm-chain indices when its position changes.
  return events
    .filter(isBottle)
    .filter((b) => !isDreamFeed(b))
    .sort((a, b) => a.startTime - b.startTime);
}

// ---------------------------------------------------------------------------
// R5.5 — Dream-feed emission
// ---------------------------------------------------------------------------

/** True when a recorded post-bedtime bottle exists (suppresses the projected dream-feed slot). */
function hasRecordedPostBedtimeBottle(events: Event[]): boolean {
  const bedtime = events.find(isBedtime);
  if (!bedtime) return false;
  return events.some(
    (e) => isBottle(e) && !isProjected(e) && e.startTime > bedtime.startTime && canBeDreamFeed(e),
  );
}

/** Emits the projected dream-feed slot; suppressed when a recorded post-bedtime bottle exists. */
const RuleDreamFeedEmit: Rule = {
  id: "R5.5",
  description: "Emit projected dream-feed bottle at settings.dreamFeedTime",
  dependsOn: ["R5"],
  matches: (events, ctx) => {
    if (!ctx.settings.dreamFeedEnabled) return false;
    if (ctx.day.suppressedDreamFeed) return false; // drawer "delete" writes this field
    if (events.some((e) => isBottle(e) && isDreamFeed(e))) return false;
    if (hasRecordedPostBedtimeBottle(events)) return false;
    if (ctx.settings.dreamFeedTime <= (ctx.day.pastFixedUntil ?? -1)) return false; // stored, or deleted
    return true;
  },
  produces: (events, ctx) => [...events, buildProjectedDreamFeed(ctx, ctx.settings.dreamFeedTime)],
};

export const RULES: Rule[] = [
  RuleSequentialBottleCascade,
  RuleRenumberBottlesChronologically,
  RuleDreamFeedEmit,
];
