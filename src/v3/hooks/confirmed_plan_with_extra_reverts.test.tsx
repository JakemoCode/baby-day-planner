/**
 * A confirmed plan that holds an extra must stay confirmed. Firestore builds new
 * objects for every snapshot, so the stand-in delivers a fresh copy of each save.
 */

import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { makeDefaultSettings } from "@/v3/firestore/settingsDefaults";
import { saveTomorrowPlan } from "@/v3/repositories/tomorrowPlans";
import type { Event, TomorrowPlan } from "@/v3/schemas";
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

const extra: Event = {
  id: "extra_1",
  dayId: `tomorrow-${DATE}`,
  eventKey: "extra_1",
  type: "extra",
  kind: "block",
  startTime: 600,
  endTime: 660,
  label: "Swim",
  hasPutdown: false,
  owner: { slot: "parent1" },
  lifecycle: { state: "projected" },
};

const savedPlan: TomorrowPlan = {
  childId: "child-1",
  date: DATE,
  status: "draft",
  wakeTime: settings.defaultWakeTime + 90,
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
});

afterEach(() => {
  vi.useRealTimers();
});

it.each([
  ["no extras", []],
  ["one extra", [extra]],
])("a confirmed plan with %s stays confirmed", async (_name, extras) => {
  const { result } = renderHook(() => useTomorrowPlanState("child-1", DATE, settings));
  act(() => deliver.snapshot({ ...savedPlan, extras }));

  await act(() => result.current.confirm());
  expect(result.current.status).toBe("confirmed");

  await act(async () => {
    await vi.advanceTimersByTimeAsync(1000);
  });
  const statuses = vi.mocked(saveTomorrowPlan).mock.calls.map(([, , plan]) => plan.status);
  expect(statuses).toEqual(["confirmed"]);
  expect(result.current.status).toBe("confirmed");
});
