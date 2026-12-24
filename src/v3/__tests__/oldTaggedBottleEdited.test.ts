/**
 * The day that is open when `movedFrom` ships can hold a forecast the version before moved to
 * later: tagged `realizedForecast`, with no `movedFrom`. Editing it must not bring back the
 * forecast it replaced (BOTTLE_IDENTITY_SCOPE.md §7).
 */

import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { at, bedtimeAt, openDay } from "./bottleDay";
import { aRecordedBottle } from "./factories";

beforeAll(() => void vi.useFakeTimers({ toFake: ["Date"] }));
afterAll(() => void vi.useRealTimers());

/** The 4:05 PM forecast, moved to 6:00 PM by the version before. */
const movedByOldVersion = () =>
  aRecordedBottle({
    id: `recorded_bottle_t${at(18)}_11111111-1111-4111-8111-111111111111`,
    start: at(18),
    realizedForecast: true,
  });

it("correcting only the amount leaves the bottles ahead as they were", async () => {
  const day = openDay({ now: at(14), seeds: [movedByOldVersion()] });
  expect(day.ahead()).toBe("18:00");
  await day.edit(at(18), at(18), undefined, 4);
  expect(day.ahead(), "the 16:05 it replaced came back").toBe("18:00");
});

it("the forecast it replaced does not reach History", async () => {
  // No afternoon nap, so nothing nudges the forecast when its time comes.
  const day = openDay({ now: at(14), seeds: [movedByOldVersion()] });
  for (const n of [1, 2, 3, 4, 5, 6]) day.skipNap(n);
  day.bed(at(19, 30));
  expect(day.ahead(), "before the edit").toBe("18:00");
  await day.edit(at(18), at(18), undefined, 4);
  day.tick(at(16, 30));
  day.touch();
  expect(day.historyShown(), "after the edit").toBe("7:10 10:10 13:10 18:00");
});

it("the 16:05 the old version moved to 18:00 does not come back when it is moved to 19:30", async () => {
  const day = openDay({ now: at(14), seeds: [movedByOldVersion(), bedtimeAt(at(20))] });
  expect(day.ahead(), "before the edit").toBe("18:00");
  await day.edit(at(18), at(19, 30));
  expect(day.ahead(), "the forecast it replaced came back").toBe("19:30");
});

it("a + bottle never was a forecast, so moving it later removes none", async () => {
  const plus = aRecordedBottle({
    id: "bottle_11111111-1111-4111-8111-111111111111",
    start: at(13, 20),
    realizedForecast: true,
  });
  const day = openDay({ now: at(14), seeds: [plus] });
  expect(day.ahead(), "before the edit").toBe("16:05");
  await day.edit(at(13, 20), at(17));
  expect(day.ahead(), "the 16:05 is gone").toBe("16:05 17:00");
});

it("a forecast moved exactly one interval by the old version does not come back", async () => {
  // Woke 5:50: 6:00, 9:00, 12:00, 15:00, 18:00. No nap nudges them.
  const day = openDay({
    now: at(13),
    wake: at(5, 50),
    seeds: [movedByOldVersion(), bedtimeAt(at(20, 30))],
  });
  for (const n of [1, 2, 3, 4, 5, 6]) day.skipNap(n);
  expect(day.ahead(), "before the edit").toBe("18:00");
  await day.edit(at(18), at(19, 30));
  expect(day.ahead(), "the 15:00 it replaced came back").toBe("19:30");
});
