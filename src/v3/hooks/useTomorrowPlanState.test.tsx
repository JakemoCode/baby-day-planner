/**
 * Write races between autosave and clear() / confirm(). The repository is an
 * in-memory stand-in so a test controls when the server acknowledges a write.
 * tests/integration/hooks/useTomorrowPlanState.test.tsx covers the real one.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { makeDefaultSettings } from "../firestore/settingsDefaults";
import { deleteTomorrowPlan, saveTomorrowPlan } from "../repositories/tomorrowPlans";
import type { TomorrowPlan } from "../schemas";
import { useTomorrowPlanState } from "./useTomorrowPlanState";

const { deliver } = vi.hoisted(() => ({
  deliver: { snapshot: (_plan: unknown): void => {} },
}));

vi.mock("@/lib/firebase/client", () => ({ db: {} }));

vi.mock("../repositories/tomorrowPlans", () => ({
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
const DEBOUNCE_MS = 250;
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

function deferred() {
  let resolve!: () => void;
  let reject!: (err: Error) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function renderWithSavedPlan() {
  const view = renderHook(() => useTomorrowPlanState("child-1", DATE, settings));
  act(() => deliver.snapshot(savedPlan));
  expect(view.result.current.wakeTime).toBe(DEFAULT_WAKE + 90);
  return view;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(saveTomorrowPlan).mockReset().mockResolvedValue(undefined);
  vi.mocked(deleteTomorrowPlan).mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useTomorrowPlanState: clear() against autosave", () => {
  it("writes nothing while the delete is unacknowledged, nor after it settles", async () => {
    const ack = deferred();
    vi.mocked(deleteTomorrowPlan).mockReturnValue(ack.promise);
    const { result } = renderWithSavedPlan();

    let cleared!: Promise<void>;
    act(() => {
      cleared = result.current.clear();
    });
    // Latency compensation: the null snapshot lands before the server acks.
    act(() => deliver.snapshot(null));
    act(() => vi.advanceTimersByTime(DEBOUNCE_MS * 4));
    expect(saveTomorrowPlan).not.toHaveBeenCalled();

    await act(async () => {
      ack.resolve();
      await cleared;
    });
    act(() => vi.advanceTimersByTime(DEBOUNCE_MS * 4));

    expect(result.current.wakeTime).toBe(DEFAULT_WAKE);
    expect(result.current.ownerOverrides).toEqual({});
    expect(result.current.hasEdits).toBe(false);
    expect(saveTomorrowPlan).not.toHaveBeenCalled();
  });

  it("drops an autosave that was already pending when Clear was tapped", async () => {
    const ack = deferred();
    vi.mocked(deleteTomorrowPlan).mockReturnValue(ack.promise);
    const { result } = renderWithSavedPlan();
    act(() => result.current.setWakeTime(DEFAULT_WAKE + 30));

    // The debounce comes due before React re-renders with the clear applied.
    act(() => {
      void result.current.clear();
      vi.advanceTimersByTime(DEBOUNCE_MS);
    });
    expect(saveTomorrowPlan).not.toHaveBeenCalled();

    await act(async () => ack.resolve());
  });

  it("does not write the blanked form over a plan whose deletion has not shown up yet", async () => {
    vi.mocked(deleteTomorrowPlan).mockReturnValue(deferred().promise);
    const { result } = renderWithSavedPlan();
    act(() => void result.current.clear());
    act(() => vi.advanceTimersByTime(DEBOUNCE_MS * 4));
    expect(saveTomorrowPlan).not.toHaveBeenCalled();
  });

  it("autosaves edits again after a delete that failed outright", async () => {
    vi.mocked(deleteTomorrowPlan).mockRejectedValue(new Error("permission-denied"));
    const { result } = renderWithSavedPlan();
    await act(() => expect(result.current.clear()).rejects.toThrow("permission-denied"));

    act(() => result.current.setWakeTime(DEFAULT_WAKE + 5));
    act(() => vi.advanceTimersByTime(DEBOUNCE_MS));
    expect(vi.mocked(saveTomorrowPlan).mock.calls[0]?.[2]).toMatchObject({
      wakeTime: DEFAULT_WAKE + 5,
      ownerOverrides: savedPlan.ownerOverrides,
    });
  });

  it("puts the plan back when the server rejects the delete", async () => {
    const ack = deferred();
    vi.mocked(deleteTomorrowPlan).mockReturnValue(ack.promise);
    const { result } = renderWithSavedPlan();
    let cleared!: Promise<void>;
    act(() => {
      cleared = result.current.clear();
    });
    expect(result.current.hasEdits).toBe(false);
    act(() => deliver.snapshot(null));

    // Firestore rolls the snapshot back, then rejects.
    await act(async () => {
      deliver.snapshot(structuredClone(savedPlan));
      ack.reject(new Error("permission-denied"));
      await expect(cleared).rejects.toThrow("permission-denied");
    });
    act(() => vi.advanceTimersByTime(DEBOUNCE_MS * 4));

    expect(result.current.wakeTime).toBe(DEFAULT_WAKE + 90);
    expect(result.current.ownerOverrides).toEqual({ nap_1: { slot: "parent1" } });
    expect(saveTomorrowPlan).not.toHaveBeenCalled();
  });

  it("autosaves a new edit once the clear has settled", async () => {
    const { result } = renderWithSavedPlan();
    await act(async () => {
      const cleared = result.current.clear();
      deliver.snapshot(null);
      await cleared;
    });

    act(() => result.current.setWakeTime(DEFAULT_WAKE + 15));
    act(() => vi.advanceTimersByTime(DEBOUNCE_MS));

    expect(saveTomorrowPlan).toHaveBeenCalledTimes(1);
    expect(vi.mocked(saveTomorrowPlan).mock.calls[0]?.[2]).toMatchObject({
      status: "draft",
      wakeTime: DEFAULT_WAKE + 15,
      ownerOverrides: {},
    });
  });
});

describe("useTomorrowPlanState: confirm() against autosave", () => {
  it("does not write a draft over the plan that was just confirmed", async () => {
    const { result } = renderWithSavedPlan();
    act(() => result.current.setWakeTime(DEFAULT_WAKE + 30));
    act(() => vi.advanceTimersByTime(DEBOUNCE_MS - 1));

    // The debounce comes due before the confirmed snapshot arrives.
    await act(() => result.current.confirm());
    act(() => vi.advanceTimersByTime(DEBOUNCE_MS * 4));

    const statuses = vi.mocked(saveTomorrowPlan).mock.calls.map(([, , plan]) => plan.status);
    expect(statuses).toEqual(["confirmed"]);
  });
});
