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

  const bedtimeReached = (time: number) =>
    manualBedtime !== undefined && time >= manualBedtime.startTime;

  const skipped = new Set(ctx.day.suppressedNapKeys);

  const endOfLogged = (nap: Event) => nap.endTime ?? nap.startTime + napLen;
  // Parents can log naps out of slot order. The earliest logged nap by the clock stands in the
  // lowest logged slot, so the walk below meets them in the order they happened.
  const byClock = [...existingNapByKey.values()].sort(
    (a, b) => a.startTime - b.startTime || slotOf(a) - slotOf(b),
  );
  const logged = byClock
    .map(slotOf)
    .sort((a, b) => a - b)
    .map((slot, i) => ({ slot, nap: byClock[i]! }));

  const projected: Event[] = [];
  // The latest-ending sleep so far, the night first. One logged nap can end inside another,
  // so the nap just walked may not hold it.
  let lastSleep = { end: wakeTime, short: false };
  let cursor = wakeTime;
  // R3.11: set while skipped slots are open. The emitted wake window keeps the real
  // previous sleep's end and slot number; `cursor` still advances through the
  // skipped nap's span so later naps keep their times, while bedtime anchors to ww.start.
  let openWw: { n: number; start: number } | undefined;

  // Defensive cap against pathological inputs (threshold misconfigured beyond day length).
  const HARD_CAP = 48;

  for (let n = 1; n <= HARD_CAP; n++) {
    // Repeat the last configured WW beyond wws.length — physiology ends the day, not config.
    const baseWw = wws[Math.min(n - 1, wws.length - 1)]!;
    // R3.7: only the window right after the short nap shrinks, so not across a skipped slot.
    const wwMinutes =
      lastSleep.short && !openWw
        ? Math.max(0, baseWw - ctx.settings.shortNapAdjustmentMinutes)
        : baseWw;

    const wwStart = cursor;
    const occupied = logged[0]?.slot === n;
    // R3.4: the window before a logged nap carries that nap's number, unless it opened at a
    // slot that emitted no nap (R3.1, R3.11).
    const ww = openWw ?? { n: occupied ? slotOf(logged[0]!.nap) : n, start: wwStart };

    // R7.7: a logged bedtime ends the walk. The window still open closes at it, though a nap
    // may be logged after it.
    if (bedtimeReached(wwStart) || (occupied && bedtimeReached(logged[0]!.nap.startTime))) {
      if (!bedtimeReached(ww.start)) {
        projected.push(buildWakeWindow(ctx, ww.n, ww.start, manualBedtime!.startTime));
      }
      break;
    }

    if (!occupied) {
      // Cascade terminator (DOMAIN §1/§3): a PROJECTED nap ends the day —
      // becoming bedtime — when it would either end after bedtimeThreshold
      // (the next sleep IS bedtime), or leave no room for a proper wake
      // window before an authoritative manual bedtime (gap < the following
      // WW's configured length; subsumes the old "extends INTO bedtime"
      // suppression). Both run whether bedtime is projected or manual — a
      // manual bedtime only changes WHERE the terminator lands. Recorded
      // naps pass through (reality wins).
      const napStart = wwStart + wwMinutes;
      const napEnd = napStart + napLen;
      const followingWw = wws[Math.min(n, wws.length - 1)]!;
      const crowdsManualBedtime =
        manualBedtime !== undefined && manualBedtime.startTime - napEnd < followingWw;
      const endsDay = napEnd > threshold || crowdsManualBedtime;
      // R3.1: the next logged nap is the sleep that happened, so a forecast that would run into
      // it, or end the day before it, gives way. A nap over before this window opened, or logged
      // after a logged bedtime, does not count.
      const next = logged.find(({ nap }) => endOfLogged(nap) > ww.start);
      const loggedNapFirst =
        next !== undefined &&
        !bedtimeReached(next.nap.startTime) &&
        (endsDay || napEnd > next.nap.startTime);

      if (!loggedNapFirst) {
        if (endsDay) {
          // Bedtime counts the wake window from the real last sleep (ww.start), not from a
          // skipped slot's projected end, so skipping the last nap brings bedtime earlier (R3.11).
          projected.push(...terminateCascade(ctx, ww, ww.start + wwMinutes, manualBedtime));
          break;
        }
        cursor = napEnd;
        if (skipped.has(`nap_${n}`)) {
          openWw = ww;
          continue;
        }
        projected.push(
          buildWakeWindow(ctx, ww.n, ww.start, napStart),
          projectedEvent({
            ctx,
            id: `proj_nap_${n}`,
            eventKey: `nap_${n}`,
            type: "nap",
            kind: "block",
            startTime: napStart,
            endTime: napEnd,
            label: `Nap ${n}`,
          }),
        );
        openWw = undefined;
        lastSleep = { end: napEnd, short: false };
        continue;
      }
      while (logged[0] !== next) logged.shift();
      n = next.slot;
    }

    const { nap } = logged.shift()!;
    // R3.6: a nap that starts before the last sleep ends leaves a zero-length window.
    projected.push(buildWakeWindow(ctx, ww.n, ww.start, Math.max(ww.start, nap.startTime)));
    openWw = undefined;
    // Use raw endTime (not render-time effectiveEndOf) so past naps don't stretch future WWs.
    const end = endOfLogged(nap);
    if (end > lastSleep.end) lastSleep = { end, short: isShortRecordedNap(nap, ctx) };
    cursor = lastSleep.end;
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

function slotOf(nap: Event): number {
  return Number(nap.eventKey.slice("nap_".length));
}

function isShortRecordedNap(nap: Event, ctx: Context): boolean {
  if (nap.lifecycle.state !== "completed") return false;
  if (nap.endTime === undefined) return false;
  const duration = nap.endTime - nap.startTime;
  return duration < ctx.settings.shortNapThresholdMinutes;
}

export const RULES: Rule[] = [RuleSleepCascade];
