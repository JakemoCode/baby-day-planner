/**
 * A plan confirmed after Clear must stay confirmed when the server then rejects
 * the delete: the confirm replaced the old plan, so its values must not come back.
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
  ownerOverrides: { nap_1: { slot: "parent1" } },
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

it("a plan confirmed before the delete is rejected stays confirmed", async () => {
  let reject!: (err: Error) => void;
  vi.mocked(deleteTomorrowPlan).mockReturnValue(
    new Promise<void>((_resolve, rej) => {
      reject = rej;
    }),
  );
  const { result } = renderHook(() => useTomorrowPlanState("child-1", DATE, settings));
  act(() => deliver.snapshot(savedPlan));

  let cleared!: Promise<void>;
  act(() => {
    cleared = result.current.clear();
  });
  act(() => deliver.snapshot(null));

  act(() => result.current.setWakeTime(DEFAULT_WAKE + 30));
  await act(() => result.current.confirm());
  expect(result.current.status).toBe("confirmed");

  await act(async () => {
    reject(new Error("permission-denied"));
    await expect(cleared).rejects.toThrow("permission-denied");
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1000);
  });

  const statuses = vi.mocked(saveTomorrowPlan).mock.calls.map(([, , plan]) => plan.status);
  expect(statuses, "no draft written over the confirmed plan").toEqual(["confirmed"]);
  expect(result.current.status).toBe("confirmed");
});
