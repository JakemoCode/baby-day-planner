/**
 * Random days, checked after every action: the passed bottles on screen are what they were, plus
 * the one change asked for. Also for a second phone online, acting on an old screen.
 * SWEEP_DAYS=10000 SWEEP_SEED=3 runs more of them.
 */

import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { firstBottleAt } from "../engine/rules/bottles";
import { isRecordedBottleId, recordedIdForEvent } from "../lib/eventConventions";
import { EventDeletedError } from "../lib/saveRefusal";
import type { Event } from "../schemas";
import { at, bedtimeAt, clock, everyHours, isForecast, nap, openDay } from "./bottleDay";
import { aRecordedBottle } from "./factories";

const DAYS = Number(process.env.SWEEP_DAYS ?? 250);
const SEED = Number(process.env.SWEEP_SEED ?? 11);

beforeAll(() => void vi.useFakeTimers({ toFake: ["Date"] }));
afterAll(() => void vi.useRealTimers());

function randomFrom(seed: number) {
  let s = seed;
  const next = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const below = (n: number) => Math.floor(next() * n);
  return { next, below, pick: <T>(from: readonly T[]) => from[below(from.length)] as T };
}

const times = (es: Event[]) => es.map((e) => e.startTime);
const line = (ts: number[]) => ts.map(clock).join(" ");

/** What is in `a` and not in `b`, counting repeats. */
function minus(a: number[], b: number[]) {
  const rest = [...b];
  return a.filter((t) => {
    const i = rest.indexOf(t);
    if (i < 0) return true;
    rest.splice(i, 1);
    return false;
  });
}

async function sweep(phones: 1 | 2) {
  const { next, below, pick } = randomFrom(SEED);
  const count: Record<string, number> = {};
  const problems: string[] = [];
  const saw = (what: string) => void (count[what] = (count[what] ?? 0) + 1);

  for (let k = 0; k < DAYS; k++) {
    let wake = pick([390, 405, 420, 435, 450]);
    const opened = pick([425, 450, 470, 500, 540, 600, 780, 900, 1020, 1110, 1170, 1230, 1340]);
    const seeds: Event[] = [];
    let napNumber = 1;
    let napFrom = wake + 80 + below(50);
    for (const naps = below(5); napNumber <= naps && napFrom < opened - 100; napNumber++) {
      const length = 30 + below(90);
      seeds.push(nap(napNumber, napFrom, napFrom + length));
      napFrom += length + 90 + below(40);
    }
    const firstNap = seeds[0]?.startTime ?? Infinity;
    let bedtime = pick([0, 0, 1095, 1125, 1140, 1160]);
    if (bedtime <= napFrom - 60 || bedtime >= opened) bedtime = 0;
    if (bedtime) seeds.push(bedtimeAt(bedtime));
    if (next() < 0.25) seeds.push(aRecordedBottle({ id: "bottle_night", start: 90 + below(240) }));

    const day = openDay({
      now: opened,
      wake,
      seeds,
      settings: {
        ...pick([{}, {}, everyHours(150), everyHours(240)]),
        ...pick([{}, {}, { dreamFeedEnabled: true, dreamFeedTime: at(22) }]),
      },
    });
    const log = [`day ${k}, opened ${clock(opened)}, woke ${clock(wake)}: ${line(day.times())}`];
    const problem = (what: string) => {
      saw(`PROBLEM ${what}`);
      problems.push(`${what}\n  ${log.join("\n  ")}`);
    };
    const deleted: number[] = [];
    const takenByWake: number[] = [];

    /** The next bottle, when its own time has passed and it does not count yet: a nap holds it, or
     * bedtime hides it. A change that ends either makes it count (section 4, "nextBottleAt"). */
    const waitingSlot = (es: Event[], now: number) => {
      const next = es.find(
        (e) => isForecast(e) && e.startTime > now && e.forecastSlot !== undefined,
      );
      const { nextBottleAt } = day.server().day;
      if (next)
        return next.forecastSlot! <= now ? { slot: next.forecastSlot!, by: "a nap" } : undefined;
      return nextBottleAt === undefined ? undefined : { slot: nextBottleAt, by: "bedtime" };
    };
    const withoutWaiting = (extra: number[], waiting: ReturnType<typeof waitingSlot>) => {
      const [t] = extra;
      if (t === undefined || extra.length > 1 || !waiting) return extra;
      const stillAhead = day
        .bottles()
        .some((e) => e.startTime > day.now() && e.forecastSlot === waiting.slot);
      if (stillAhead || t < waiting.slot - 90 || t > waiting.slot + 50) return extra;
      saw(`${waiting.by} held the next bottle, and it came due`);
      return [];
    };
    const check = (
      who: string,
      want: number[],
      held: ReturnType<typeof waitingSlot>,
      asked: number[],
    ) => {
      const now = day.now();
      const passed = day.times().filter((t) => t <= now);
      log.push(`  -> ${line(day.times())}`);
      const extra = withoutWaiting(minus(passed, want), held);
      if (extra.length > 0) problem(`${who}: a passed bottle appeared (${line(extra)})`);
      const lost = minus(want, passed);
      if (lost.length > 0) problem(`${who}: a passed bottle went (${line(lost)})`);
      const back = deleted.filter((g) => extra.some((t) => Math.abs(t - g) <= 10));
      if (minus(back, asked).length > 0) problem(`${who}: a deleted bottle came back`);
    };

    for (let actions = 1 + below(5); actions > 0; actions--) {
      const now = day.now();
      const shown = day.bottles();
      const passed = shown.filter((e) => e.startTime <= now);
      const before = times(passed);
      const untouched = passed.filter((e) => isForecast(e) || e.passedForecast);
      const held = waitingSlot(shown, now);
      const oldScreen = day.phone();
      // The drawer refuses a time within 10 minutes of a logged bottle.
      const free = (t: number, id = "") =>
        t >= wake - 60 &&
        t < at(23, 59) &&
        !shown.some(
          (e) =>
            e.id !== id &&
            !untouched.includes(e) &&
            !isForecast(e) &&
            Math.abs(e.startTime - t) < 10,
        );
      let want = before;
      let asked: number[] = [];
      const kind = pick([
        ...["edit", "edit", "edit", "plus", "plus", "ahead", "plusAhead", "delete", "delete"],
        ...["bedtime", "nap", "skipNap", "settings", "wake"],
      ]);

      if (kind === "edit" || kind === "ahead") {
        const ahead = shown.filter((e) => e.startTime > now);
        const often = next() < 0.6 && untouched.length > 0 ? untouched : passed;
        const bottle = pick(kind === "edit" ? often : ahead);
        if (!bottle) continue;
        const to =
          bottle.startTime + pick([-90, -30, -20, -10, 0, 5, 10, 15, 30, 60, 110, 200, 290]);
        if (!free(to, bottle.id) || (kind === "ahead" && to === bottle.startTime)) continue;
        log.push(`${clock(now)} edit ${clock(bottle.startTime)} to ${clock(to)}`);
        await day.edit(bottle, to);
        asked = to <= now ? [to] : [];
        want = [...(kind === "edit" ? minus(before, [bottle.startTime]) : before), ...asked];
        const interval = day.interval();
        const earlier = ahead.filter(
          (e) => e !== bottle && e.startTime < to && e.startTime <= bottle.startTime - interval / 2,
        );
        if (kind === "ahead" && minus(times(earlier), day.times()).length > 0) {
          problem("a forecast before the one moved went");
        }
      } else if (kind === "plus" || kind === "plusAhead") {
        const t = kind === "plus" ? wake + below(now - wake) : now + 1 + below(90);
        if (now <= wake || !free(t)) continue;
        log.push(`${clock(now)} + ${clock(t)}`);
        await day.plus(t);
        asked = t <= now ? [t] : [];
        want = [...before, ...asked];
      } else if (kind === "delete") {
        const bottle = pick(shown.filter((e) => !isForecast(e) || e.startTime <= now));
        if (!bottle) continue;
        log.push(`${clock(now)} delete ${clock(bottle.startTime)}`);
        await day.del(bottle);
        if (bottle.startTime <= now) {
          want = minus(before, [bottle.startTime]);
          deleted.push(bottle.startTime);
        }
      } else if (kind === "bedtime") {
        if (!bedtime) continue;
        bedtime += pick([-30, -15, 15, 45, 90]);
        log.push(`${clock(now)} bedtime ${clock(bedtime)}`);
        day.bed(bedtime);
      } else if (kind === "nap") {
        if (napNumber > 5 || now - 60 < napFrom) continue;
        const end = napFrom + 30 + below(Math.min(90, now - napFrom - 30));
        log.push(`${clock(now)} nap ${clock(napFrom)} to ${clock(end)}`);
        day.nap(napNumber++, napFrom, end);
        napFrom = end + 90;
      } else if (kind === "skipNap") {
        log.push(`${clock(now)} skip nap ${napNumber}`);
        day.skipNap(napNumber);
      } else if (kind === "settings") {
        const change = pick([
          ...[150, 180, 210, 240].map(everyHours),
          ...[30, 60, 90, 150].map((defaultNapLengthMinutes) => ({ defaultNapLengthMinutes })),
        ]);
        log.push(`${clock(now)} ${JSON.stringify(change)}`);
        day.set(change);
      } else {
        const to = wake + pick([-45, -20, -10, -5, 5, 10, 15, 30, 45, 60, 120]);
        if (to > now || to > firstNap - 30 || to < 300) continue;
        day.touch();
        const fixed = day.times().filter((t) => t <= now);
        const undo = day.server();
        for (const wrong of [to, to + 60, now].filter((t) => t <= now)) {
          day.wake(wrong);
          day.wake(wake);
          saw("wake time set back");
          if (line(day.times().filter((t) => t <= now)) !== line(fixed)) {
            saw("wake time set back: the past changed");
          }
          day.restore(undo);
        }

        log.push(`${clock(now)} woke ${clock(to)}`);
        day.wake(to);
        saw("wake time");
        const after = day.times().filter((t) => t <= now);
        const went = minus(fixed, after);
        const came = withoutWaiting(minus(after, fixed), held);
        // A bottle that an earlier correction took can return. Nothing else can appear.
        if (minus(came, takenByWake).length > 0) problem(`a wake time added ${line(came)}`);
        if (went.length > 1) problem(`a wake time took ${line(went)}`);
        const [took] = went;
        if (took !== undefined) {
          saw("wake time took a bottle");
          takenByWake.push(took);
          if (!untouched.some((e) => e.startTime === took))
            problem("a wake time took a logged bottle");
          const counts = passed.some(
            (e) =>
              e.startTime >= to &&
              (isForecast(e) || isRecordedBottleId(e.id)) &&
              e.startTime !== took,
          );
          if (counts) problem("a wake time took a bottle though a later forecast counts");
          const since = after.some((t) => t >= to);
          if (!since && !day.times().some((t) => t > now)) {
            problem("a wake time took a bottle and nothing took its place");
          }
        }
        const due = Math.max(firstBottleAt(day.server().day, day.server().settings), now + 10);
        const ahead = day.times().find((t) => t > now);
        if (!after.some((t) => t >= to) && deleted.length === 0) {
          saw("first bottle due");
          if (ahead === undefined) problem(`no first bottle ahead, due ${clock(due)}`);
        }
        wake = to;
        want = after;
      }
      saw("actions");
      saw(kind);
      check(kind, want, held, asked);

      if (phones === 2 && next() < 0.6) {
        if (next() < 0.6) day.tick(Math.min(at(23, 50), now + 60 + below(150)));
        const later = day.now();
        const screen = day.bottles().filter((e) => e.startTime <= later);
        const standing = times(screen);
        const heldLater = waitingSlot(day.bottles(), later);
        const theirs = pick(["plus", "edit", "delete"]);
        let expected = standing;
        let typed: number[] = [];
        if (theirs === "plus") {
          const t = wake + below(Math.max(1, later - wake));
          log.push(`${clock(later)} the other phone + ${clock(t)}`);
          await day.plus(t, oldScreen);
          typed = t <= later ? [t] : [];
          expected = [...standing, ...typed];
        } else {
          const bottle = pick(passed);
          if (!bottle) continue;
          const id = isForecast(bottle) ? recordedIdForEvent(bottle) : bottle.id;
          const now0 = screen.find((e) => (isForecast(e) ? recordedIdForEvent(e) : e.id) === id);
          const without = now0 ? minus(standing, [now0.startTime]) : standing;
          if (theirs === "delete") {
            log.push(`${clock(later)} the other phone deletes ${clock(bottle.startTime)}`);
            await day.del(bottle, oldScreen);
            expected = without;
            if (now0) deleted.push(now0.startTime);
          } else {
            const to = bottle.startTime + pick([-20, 10, 15, 30]);
            if (to > later) continue;
            log.push(
              `${clock(later)} the other phone edits ${clock(bottle.startTime)} to ${clock(to)}`,
            );
            try {
              await day.edit(bottle, to, oldScreen);
              typed = [to];
              expected = [...without, to];
            } catch (error) {
              if (!(error instanceof EventDeletedError)) throw error;
              saw("edit refused");
              const counts = day.server().stored.some((e) => e.id === id && !e.reforecast);
              if (counts) problem("an edit was refused though the bottle is on the day");
            }
          }
        }
        saw(`the other phone: ${theirs}`);
        check("the other phone", expected, heldLater, typed);
      }

      const kept = day.bottles().filter((e) => e.startTime <= day.now());
      const forward = day.now() < at(9) ? 1 + below(25) : 15 + below(120);
      day.tick(Math.min(at(23, 50), day.now() + forward));
      const moved = kept.filter((e) => minus([e.startTime], day.times()).length > 0);
      // Due the minute a nap ends, it can settle at its own time a tick later. Main does this too.
      if (moved.some((e) => !isForecast(e) || e.forecastSlot === e.startTime)) {
        problem("the clock moved a passed bottle");
      } else if (moved.length > 0) {
        saw("the clock moved a bottle that a nap had nudged");
        const passedNow = day.times().filter((t) => t <= day.now());
        if (passedNow.length < kept.length) problem("the clock removed a passed bottle");
      }
    }

    const screen = day.times(at(23, 59));
    if (line(screen) !== line(day.history())) {
      log.push(`  history ${line(day.history())}, screen ${line(screen)}`);
      problem("History differs from the screen");
    }
    saw("days");
  }
  if (process.env.SWEEP_DAYS) console.log(phones, count);
  return problems;
}

it("one phone: no bottle in the past appears, moves or goes unless asked", async () => {
  const problems = await sweep(1);
  expect(problems.slice(0, 5).join("\n\n")).toBe("");
});

it("a second phone online, acting on an old screen: the same", async () => {
  const problems = await sweep(2);
  expect(problems.slice(0, 5).join("\n\n")).toBe("");
});
