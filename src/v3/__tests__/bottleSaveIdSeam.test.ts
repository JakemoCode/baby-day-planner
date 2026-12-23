/**
 * Seam test for R5.9 and ADR-0007: a logged bottle keeps the doc id of the time it was
 * first saved at. The REAL useDrawer writes into a store keyed by doc id, as Firestore
 * is, over the REAL projectDay and renderProjection.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { projectDay } from "../engine/projectDay";
import { forecastIntervalMinutes } from "../engine/bottleIntervalRules";
import { renderProjection } from "../ui/renderProjection";
import { useDrawer } from "../hooks/useDrawer";
import { aDay, aSettings } from "./factories";
import type { Event } from "../schemas";

const NOW = 15 * 60 + 30;
const DAY = aDay({ wakeTime: 7 * 60 });
// Forecast with nothing logged: 7:10, 10:10, 13:15, 16:30.
const SETTINGS = aSettings({
  bottleChain: { bufferAfterWakeMinutes: 10 },
  defaultBottleIntervalMinutes: 180,
});

function openDay() {
  const stored = new Map<string, Event>();
  const project = (actuals: Event[]) =>
    renderProjection(
      projectDay({ day: DAY, settings: SETTINGS, actuals, nowMinutes: NOW }),
      SETTINGS,
      NOW,
    );
  const shown = () => project([...stored.values()]).filter((e) => e.type === "bottle");

  const moveBottle = async (from: number, to: number, amountOz: number) => {
    const source = shown().find((e) => e.startTime === from);
    if (!source) throw new Error(`no bottle at ${from}: ${shown().map((e) => e.startTime)}`);
    const { result } = renderHook(() =>
      useDrawer({
        saveEvent: (e) => void stored.set(e.id, { ...stored.get(e.id), ...e }),
        deleteOptimistic: (id) => void stored.delete(id),
        forecast: {
          projection: project([...stored.values()]),
          intervalMinutes: forecastIntervalMinutes(SETTINGS),
          projectWithout: (id) => project([...stored.values()].filter((e) => e.id !== id)),
        },
      }),
    );
    act(() => result.current.openEdit(source));
    await act(() =>
      result.current.onSave({
        ...source,
        startTime: to,
        amountOz,
        lifecycle: { state: "completed", committedAt: NOW },
      }),
    );
  };

  const loggedFeeds = () =>
    [...stored.values()].map((e) => [e.startTime, e.amountOz]).sort((a, b) => a[0]! - b[0]!);
  return { stored, shown, moveBottle, loggedFeeds };
}

describe("seam: saving a forecast bottle onto a time an edited feed was first logged at", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 5, 15, 30));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("keeps both feeds (R5.9)", async () => {
    const day = openDay();
    await day.moveBottle(10 * 60 + 10, 9 * 60, 4);
    await day.moveBottle(9 * 60, 9 * 60 + 20, 4);
    await day.moveBottle(7 * 60 + 10, 9 * 60, 6);

    expect(day.loggedFeeds()).toEqual([
      [540, 6],
      [560, 4],
    ]);
    const morning = day.shown().filter((e) => e.startTime < 12 * 60);
    expect(morning.map((e) => [e.startTime, e.amountOz])).toEqual([
      [540, 6],
      [560, 4],
    ]);
  });

  it("saving the same forecast twice stores one feed (ADR-0007)", async () => {
    const day = openDay();
    await day.moveBottle(10 * 60 + 10, 9 * 60, 4);
    await day.moveBottle(9 * 60, 9 * 60 + 20, 4);
    const before = new Map(day.stored);
    await day.moveBottle(7 * 60 + 10, 9 * 60, 6);
    const [rekeyed] = [...day.stored.keys()].filter((id) => !before.has(id));

    // The retry: the forecast is still on screen while its first save is already stored.
    const source = { ...day.stored.get(rekeyed!)!, id: "proj_bottle_t430", startTime: 430 };
    const { result } = renderHook(() =>
      useDrawer({
        saveEvent: (e) => void day.stored.set(e.id, e),
        deleteOptimistic: vi.fn(),
        forecast: { projection: [...day.stored.values()], intervalMinutes: 180 },
      }),
    );
    act(() => result.current.openEdit(source));
    await act(() => result.current.onSave({ ...source, startTime: 540 }));

    expect(day.loggedFeeds()).toEqual([
      [540, 6],
      [560, 4],
    ]);
  });
});
