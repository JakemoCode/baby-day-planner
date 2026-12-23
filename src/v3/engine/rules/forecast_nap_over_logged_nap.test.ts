import { describe, expect, it } from "vitest";
import { napTotals } from "../../components/Dashboard/dashboardStats";
import { aDay, aRecordedNap } from "../../__tests__/factories";
import { makeDefaultSettings } from "../../firestore/settingsDefaults";
import type { Event } from "../../schemas";
import { projectDay } from "../projectDay";
import { ALL_RULES } from "./index";

describe("R3.1: a forecast nap gives way to a logged nap it would run into", () => {
  const settings = makeDefaultSettings("child_test");
  const run = (actuals: Event[], nowMinutes: number) =>
    projectDay(
      { day: aDay({ wakeTime: 7 * 60 }), settings, actuals, nowMinutes },
      { rules: ALL_RULES },
    );
  const logged = (slot: number, start: number, end: number) =>
    aRecordedNap({ id: `recorded_nap_${slot}`, eventKey: `nap_${slot}`, start, end });
  const forecastsOver = (actuals: Event[]) => {
    const naps = run(actuals, 7 * 60).filter((e) => e.type === "nap");
    return naps
      .filter((f) => !actuals.some((a) => a.id === f.id))
      .flatMap((f) =>
        actuals
          .filter((a) => f.startTime < a.endTime! && f.endTime! > a.startTime)
          .map((a) => `${f.eventKey}@${f.startTime} over ${a.eventKey}@${a.startTime}`),
      );
  };

  it("a forecast that starts in the same minute as the next logged nap", () => {
    // Awake from 9:00, wake window 2 is 100 min, so nap_2 is forecast 10:40, when Nap 1 starts.
    expect(
      forecastsOver([logged(4, 8 * 60, 9 * 60), logged(1, 10 * 60 + 40, 11 * 60 + 40)]),
    ).toEqual([]);
  });

  it("a forecast that runs into the next logged nap when slots are swapped", () => {
    expect(
      forecastsOver([logged(4, 8 * 60 + 5, 8 * 60 + 35), logged(1, 13 * 60 + 5, 14 * 60 + 10)]),
    ).toEqual([]);
  });

  it("the day's nap total counts only the naps logged by then", () => {
    const actuals = [logged(4, 8 * 60 + 5, 8 * 60 + 35), logged(1, 13 * 60 + 5, 14 * 60 + 10)];
    const now = 14 * 60 + 10;
    const naps = run(actuals, now).filter((e) => e.type === "nap" && e.startTime < now);
    const minutesAsleep = new Set(
      naps.flatMap((e) =>
        Array.from({ length: e.endTime! - e.startTime }, (_, i) => e.startTime + i),
      ),
    ).size;
    // Two naps at once count the same minutes twice.
    expect(napTotals(naps, now).totalMinutes).toBe(minutesAsleep);
  });
});
