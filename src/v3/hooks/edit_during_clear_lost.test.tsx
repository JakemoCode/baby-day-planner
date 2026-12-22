/**
 * An edit made after Clear, before the server acknowledges the delete, must be
 * saved. Offline the acknowledgement never comes, so that window has no bound.
 */

import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { makeDefaultSettings } from "@/v3/firestore/settingsDefaults";
import { deleteTomorrowPlan, saveTomorrowPlan } from "@/v3/repositories/tomorrowPlans";
import type { TomorrowPlan } from "@/v3/schemas";
import { useTomorrowPlanState } from "@/v3/hooks/useTomorrowPlanState";

const { deliver } = vi.hoisted(() => ({
  deliver: { snapshot: (_plan: unknown): void => {} },
}));

vi.mock("@/lib/firebase/client", () => ({ db: {} }));

vi.mock("@/v3/repositories/tomorrowPlans", () => ({
  watchTomorrowPlan: (
    _db: unknown,
    _childId: string,
    _date: string,
    cb: (plan: unknown) => void,
  ) => {
    deliver.snapshot = cb;
    return () => {};
  },
  saveTomorrowPlan: vi.fn(),
  deleteTomorrowPlan: vi.fn(),
}));

const DATE = "2026-05-22";
const settings = makeDefaultSettings("child-1");
const DEFAULT_WAKE = settings.defaultWakeTime;

const savedPlan: TomorrowPlan = {
  childId: "child-1",
  date: DATE,
  status: "draft",
  wakeTime: DEFAULT_WAKE + 90,
  ownerOverrides: {},
  extras: [],
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(saveTomorrowPlan)
    .mockReset()
    .mockImplementation(async (_db, _childId, plan) => {
      deliver.snapshot(structuredClone(plan));
    });
  vi.mocked(deleteTomorrowPlan).mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

it("an edit made before the delete is acknowledged is saved", async () => {
  let ack!: () => void;
  vi.mocked(deleteTomorrowPlan).mockReturnValue(
    new Promise<void>((resolve) => {
      ack = resolve;
    }),
  );
  const { result } = renderHook(() => useTomorrowPlanState("child-1", DATE, settings));
  act(() => deliver.snapshot(savedPlan));

  let cleared!: Promise<void>;
  act(() => {
    cleared = result.current.clear();
  });
  act(() => deliver.snapshot(null));

  act(() => result.current.setWakeTime(DEFAULT_WAKE + 15));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1000);
  });
  const wakeTimesSaved = () =>
    vi.mocked(saveTomorrowPlan).mock.calls.map(([, , plan]) => plan.wakeTime);
  expect
    .soft(wakeTimesSaved(), "saved while the delete is unacknowledged")
    .toEqual([DEFAULT_WAKE + 15]);

  await act(async () => {
    ack();
    await cleared;
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1000);
  });
  expect.soft(result.current.wakeTime, "shown once the delete settles").toBe(DEFAULT_WAKE + 15);
  expect(wakeTimesSaved(), "saved once the delete settles").toEqual([DEFAULT_WAKE + 15]);
});
