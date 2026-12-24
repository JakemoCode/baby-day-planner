/**
 * `forecastSnapshotDocs` rounds a passed forecast before it makes the doc id, because a stored day
 * can hold a decimal wake time. An edit or a delete of that forecast must find the same doc.
 */

import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { at, openDay } from "./bottleDay";

beforeAll(() => void vi.useFakeTimers({ toFake: ["Date"] }));
afterAll(() => void vi.useRealTimers());

const dayWokenAt = (wake: number) => openDay({ now: at(8), wake });

it("a passed forecast on a day with a decimal wake time can be edited", async () => {
  const day = dayWokenAt(420.5);
  const first = day.bottles()[0]!;
  await expect(day.edit(first, at(7, 20))).resolves.toBeUndefined();
  expect(day.times().filter((t) => t <= at(8))).toEqual([at(7, 20)]);
});

it("a passed forecast on a day with a decimal wake time can be deleted", async () => {
  const day = dayWokenAt(420.5);
  await day.del(day.bottles()[0]!);
  expect(day.times().filter((t) => t <= at(8))).toEqual([]);
});
