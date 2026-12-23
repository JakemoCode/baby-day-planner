/**
 * Seam test (R3.4, R3.5, DOMAIN.md §1): naps logged out of slot order. Runs the real
 * projectDay into renderProjection, as the Timeline does, and checks that no awake
 * band is drawn over a nap the household logged.
 */

import { describe, expect, it } from "vitest";
import { projectDay } from "../engine/projectDay";
import { makeDefaultSettings } from "../firestore/settingsDefaults";
import { renderProjection } from "../ui/renderProjection";
import type { Event } from "../schemas";
import { aDay, aRecordedBedtime, aRecordedNap } from "./factories";

const settings = makeDefaultSettings("child_test");

const logged = (slot: number, start: number, end: number) =>
  aRecordedNap({ id: `recorded_nap_${slot}`, eventKey: `nap_${slot}`, start, end });

function awakeBandsOverLoggedNaps(actuals: Event[], nowMinutes: number) {
  const events = projectDay({
    day: aDay({ wakeTime: 7 * 60 }),
    settings,
    actuals,
    nowMinutes,
  });
  const drawn = renderProjection(events, settings, nowMinutes);
  const loggedIds = actuals.filter((e) => e.type === "nap").map((e) => e.id);
  const naps = drawn.filter((e) => loggedIds.includes(e.id));
  expect(naps).toHaveLength(loggedIds.length);
  const bands = drawn.filter((e) => e.type === "wake_window" && e.endTime! > e.startTime);
  expect(bands.length).toBeGreaterThan(0);
  return bands.flatMap((band) =>
    naps
      .filter((nap) => nap.startTime < band.endTime! && nap.endTime! > band.startTime)
      .map((nap) => `${band.eventKey} over ${nap.eventKey}`),
  );
}

describe("seam: no awake band over a logged nap when slots disagree with the clock", () => {
  it.each([
    { name: "an early nap in slot 4", actuals: [logged(4, 10 * 60, 10 * 60 + 45)] },
    {
      name: "Nap 1 logged after Nap 2",
      actuals: [logged(1, 11 * 60, 11 * 60 + 45), logged(2, 8 * 60 + 30, 9 * 60 + 15)],
    },
    {
      name: "a logged bedtime after a nap in slot 6",
      actuals: [
        logged(6, 18 * 60, 18 * 60 + 45),
        aRecordedBedtime({ start: 19 * 60 + 30, end: 31 * 60 }),
      ],
    },
  ])("$name", ({ actuals }) => {
    expect(awakeBandsOverLoggedNaps(actuals, 20 * 60)).toEqual([]);
  });
});
