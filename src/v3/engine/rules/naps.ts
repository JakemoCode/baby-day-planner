/**
 * R3.1 — Sleep cascade: alternates wake_window/nap from wakeTime, substitutes
 * bedtime when the next projected nap would exceed bedtimeThreshold.
 * Recorded naps anchor their slot; a recorded bedtime terminates the cascade.
 * R3.11: a skipped slot (`Day.suppressedNapKeys`) emits no nap; its wake window runs on.
 */

import type { Context, Event, Settings } from "../../schemas";
import type { Rule } from "../evaluator";
import { isBedtime, isNap, isProjected, isWakeWindow, projectedEvent } from "../helpers";
import { nextDayAt } from "../../ui/time";

const RuleSleepCascade: Rule = {
  id: "R3.1",
  description: "Sleep cascade: alternate wake_window/nap, substitute bedtime at threshold",
  // Recorded wake_window docs are owner-annotation carriers (merged by R4.2), not cascade output;
  // only a projected wake_window means the cascade already ran.
  matches: (events, ctx) =>
    ctx.day.wakeTime !== undefined && !events.some((e) => isWakeWindow(e) && isProjected(e)),
  produces: (events, ctx) => projectSleepCascade(ctx, events),
};

function projectSleepCascade(ctx: Context, existing: Event[]): Event[] {
  const wakeTime = ctx.day.wakeTime;
  if (wakeTime === undefined) return existing;

  const wws = ctx.settings.wakeWindowsMinutes;
  const napLen = ctx.settings.defaultNapLengthMinutes;
  const threshold = ctx.settings.bedtimeThreshold;

  if (wws.length === 0) return existing;

  // Index existing naps by slot key; reality wins per DOMAIN.md §1.
  const existingNapByKey = new Map<string, Event>();
  for (const e of existing) {
    if (isNap(e) && /^nap_\d+$/.test(e.eventKey)) {
      existingNapByKey.set(e.eventKey, e);
    }
  }

  // Recorded bedtime pins the cascade terminator; no projected bedtime is emitted past it.
  const manualBedtime = existing.find((e) => isBedtime(e) && !isProjected(e));

  const skipped = new Set(ctx.day.suppressedNapKeys);

  const endOfLogged = (nap: Event) => nap.endTime ?? nap.startTime + napLen;
  const loggedNapAhead = (n: number, awakeSince: number) =>
    [...existingNapByKey].some(
      ([key, nap]) => Number(key.slice("nap_".length)) > n && endOfLogged(nap) > awakeSince,
    );

  const projected: Event[] = [];
  let cursor = wakeTime;
  // Slots can be logged out of clock order, so a later slot may end before an earlier one.
  let lastLogged: Event | undefined;
  // R3.11: set while slots that emit no nap are open. The emitted wake window keeps the real
  // previous sleep's end and slot number; `cursor` still advances through the
  // skipped nap's span so later naps keep their times, while bedtime anchors to ww.start.
  let openWw: { n: number; start: number } | undefined;

  // Defensive cap against pathological inputs (threshold misconfigured beyond day length).
  const HARD_CAP = 48;

  for (let n = 1; n <= HARD_CAP; n++) {
    // Repeat the last configured WW beyond wws.length — physiology ends the day, not config.
    const baseWw = wws[Math.min(n - 1, wws.length - 1)]!;
    // Short-nap adjustment: completed (measured) nap, not recorded annotation.
    const prevRecordedShort =
      existingNapByKey.has(`nap_${n - 1}`) && isShortRecordedNap(lastLogged, ctx);
    const wwMinutes = prevRecordedShort
      ? Math.max(0, baseWw - ctx.settings.shortNapAdjustmentMinutes)
      : baseWw;

    const wwStart = cursor;
    const ww = openWw ?? { n, start: wwStart };

    // No orphan WWs past recorded bedtime; an open skipped-slot WW closes at it.
    if (manualBedtime && wwStart >= manualBedtime.startTime) {
      if (openWw) projected.push(buildWakeWindow(ctx, ww.n, ww.start, manualBedtime.startTime));
      break;
    }

    const napKey = `nap_${n}`;
    const existingNap = existingNapByKey.get(napKey);

    // Clamp recorded nap start to wwStart (R3.6 inversion guard: user may have shifted nap before WW end).
    const napStart = existingNap ? Math.max(ww.start, existingNap.startTime) : wwStart + wwMinutes;

    // Cascade terminator (DOMAIN §1/§3): a PROJECTED nap ends the day —
    // becoming bedtime — when it would either end after bedtimeThreshold
    // (the next sleep IS bedtime), or leave no room for a proper wake
    // window before an authoritative manual bedtime (gap < the following
    // WW's configured length; subsumes the old "extends INTO bedtime"
    // suppression). Both run whether bedtime is projected or manual — a
    // manual bedtime only changes WHERE the terminator lands. Recorded
    // naps pass through (reality wins).
    const projectedNapEnd = napStart + napLen;
    if (!existingNap) {
      const followingWw = wws[Math.min(n, wws.length - 1)]!;
      const crowdsManualBedtime =
        manualBedtime !== undefined && manualBedtime.startTime - projectedNapEnd < followingWw;
      const endsDay = projectedNapEnd > threshold || crowdsManualBedtime;
      // A forecast bedtime waits for every logged nap: awake time runs from the last real sleep.
      const loggedNapFirst = endsDay && !manualBedtime && loggedNapAhead(n, ww.start);
      if (endsDay && !loggedNapFirst) {
        // Bedtime counts the wake window from the real last sleep (ww.start), not from a
        // skipped slot's projected end, so skipping the last nap brings bedtime earlier (R3.11).
        projected.push(...terminateCascade(ctx, ww, ww.start + wwMinutes, manualBedtime));
        break;
      }
      if (loggedNapFirst || skipped.has(napKey)) {
        openWw = ww;
        cursor = projectedNapEnd;
        continue;
      }
    }

    projected.push(buildWakeWindow(ctx, ww.n, ww.start, napStart));
    openWw = undefined;

    if (existingNap) {
      // Use raw endTime (not render-time effectiveEndOf) so past naps don't stretch future WWs.
      if (!lastLogged || endOfLogged(existingNap) > endOfLogged(lastLogged)) {
        lastLogged = existingNap;
      }
      cursor = Math.max(wakeTime, endOfLogged(lastLogged));
    } else {
      const napEnd = napStart + napLen;
      projected.push(
        projectedEvent({
          ctx,
          id: `proj_nap_${n}`,
          eventKey: napKey,
          type: "nap",
          kind: "block",
          startTime: napStart,
          endTime: napEnd,
          label: `Nap ${n}`,
        }),
      );
      cursor = napEnd;
    }
  }

  return [...existing, ...projected];
}

/**
 * Emits the closing wake-window + projected bedtime (if no manual bedtime).
 * Bedtime anchor = manualBedtime.startTime ?? max(earliestBedtime, wwEnd).
 */
function terminateCascade(
  ctx: Context,
  ww: { n: number; start: number },
  wwEnd: number,
  manualBedtime: Event | undefined,
): Event[] {
  const anchor = manualBedtime
    ? manualBedtime.startTime
    : Math.max(ctx.settings.earliestBedtime, wwEnd);
  const out: Event[] = [buildWakeWindow(ctx, ww.n, ww.start, anchor)];
  if (!manualBedtime) {
    out.push(buildProjectedBedtime(ctx, anchor, ctx.settings));
  }
  return out;
}

function buildWakeWindow(ctx: Context, n: number, start: number, end: number): Event {
  return projectedEvent({
    ctx,
    id: `proj_wake_window_${n}`,
    eventKey: `wake_window_${n}`,
    type: "wake_window",
    kind: "block",
    startTime: start,
    endTime: end,
    label: `Wake window ${n}`,
  });
}

function buildProjectedBedtime(ctx: Context, start: number, settings: Settings): Event {
  // endTime = next morning's defaultWakeTime in cross-day notation.
  return projectedEvent({
    ctx,
    id: "proj_bedtime",
    eventKey: "bedtime",
    type: "bedtime",
    kind: "block",
    startTime: start,
    endTime: nextDayAt(settings.defaultWakeTime),
    label: "Bedtime",
  });
}

function isShortRecordedNap(nap: Event | undefined, ctx: Context): boolean {
  if (!nap) return false;
  if (nap.lifecycle.state !== "completed") return false;
  if (nap.endTime === undefined) return false;
  const duration = nap.endTime - nap.startTime;
  return duration < ctx.settings.shortNapThresholdMinutes;
}

export const RULES: Rule[] = [RuleSleepCascade];
