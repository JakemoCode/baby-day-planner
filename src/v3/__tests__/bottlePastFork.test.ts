/**
 * Jake's test (BOTTLE_IDENTITY_SCOPE.md section 8). Fed at 10:00 and nobody logged it, the 10:10
 * forecast has passed, 10:00 is added with +. "A as long as the 10:10 bottle can be deleted
 * without zombifying."
 */

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { at, clock, everyHours, nap, openDay } from "./bottleDay";

beforeAll(() => void vi.useFakeTimers({ toFake: ["Date"] }));
afterAll(() => void vi.useRealTimers());

it("at 10:30, adding 10:00 with + leaves the 10:10 beside it", async () => {
  const day = openDay({ now: at(10, 30) });
  await day.plus(at(10));
  expect(day.past()).toBe("7:10 10:00 10:10");
});

const PHONES = ["one phone", "a second phone deletes", "a second phone saves later"] as const;
const MORNINGS = [
  { morning: "no nap logged", seeds: [] },
  { morning: "a morning nap logged", seeds: [nap(1, at(8, 30), at(9, 30))] },
];

describe.each(MORNINGS)("$morning", ({ seeds }) => {
  describe.each(PHONES)("%s", (who) => {
    // Every 10th minute here. FULL_FORK=1 runs every minute from 10:11 to 12:40.
    const step = process.env.FULL_FORK ? 1 : 30;
    it.each([0, 1, 45])("deleted %i minutes later, nothing comes back", async (wait) => {
      for (let tap = at(10, 11); tap <= at(12, 40); tap += step) {
        const day = openDay({ now: tap, seeds });
        const oldScreen = day.phone();
        const forecast = day.bottles().find((e) => e.startTime > at(9, 20) && e.startTime <= tap)!;
        const gone = forecast.startTime;
        const fed = gone - 10;
        const countBefore = day.times().filter((t) => t <= tap).length;
        const check = (when: string, times: number[]) =>
          expect(
            times.filter((t) => Math.abs(t - gone) <= 30).map(clock),
            `+ at ${clock(tap)}, ${when}: ${times.map(clock).join(" ")}`,
          ).toEqual([clock(fed)]);
        const checkCount = () =>
          expect(day.times().filter((t) => t <= tap)).toHaveLength(countBefore);

        await day.plus(fed);
        expect(day.times().filter((t) => Math.abs(t - gone) <= 30)).toEqual([fed, gone]);
        const screenWithBoth = day.phone();
        day.tick(tap + wait);
        await day.del(gone, who === "a second phone deletes" ? screenWithBoth : undefined);
        check("right away", day.times());
        checkCount();
        day.reload();
        check("after a reload", day.times());
        checkCount();

        day.tick(Math.max(day.now(), at(13, 20)));
        check("later", day.times());
        await day.plus(at(13, 15), who === "a second phone saves later" ? oldScreen : undefined);
        check("another feed", day.times());
        day.set(everyHours(150));
        check("interval 2:30", day.times());
        day.set({ defaultNapLengthMinutes: 90 });
        check("nap length", day.times());
        day.tick(at(19));
        for (const bedtime of [at(18, 30), at(19, 15), at(18)]) {
          day.bed(bedtime);
          check(`bedtime ${clock(bedtime)}`, day.times());
        }
        day.tick(at(23, 50));
        check("end of the day", day.times());
        check("in History", day.history());
        expect(day.history()).toEqual(day.times(at(23, 59)));
      }
    });
  });
});
