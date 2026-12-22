/**
 * Write races between autosave and clear() / confirm(). The repository is an
 * in-memory stand-in so a test controls when the server acknowledges a write.
 * tests/integration/hooks/useTomorrowPlanState.test.tsx covers the real one.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { makeDefaultSettings } from "../firestore/settingsDefaults";
import { deleteTomorrowPlan, saveTomorrowPlan } from "../repositories/tomorrowPlans";
import type { Event, TomorrowPlan } from "../schemas";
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
    // An edit from before the clear must not count as one made after it.
    act(() => result.current.setWakeTime(DEFAULT_WAKE + 90));
    let cleared!: Promise<void>;
    act(() => {
      cleared = result.current.clear();
    });
    expect(result.current.hasEdits).toBe(false);
    act(() => deliver.snapshot(null));

    // Firestore rejects first, then delivers the rolled-back snapshot.
    await act(async () => {
      ack.reject(new Error("permission-denied"));
      await expect(cleared).rejects.toThrow("permission-denied");
    });
    act(() => deliver.snapshot(structuredClone(savedPlan)));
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

describe("useTomorrowPlanState: writes that echo back as snapshots", () => {
  // Firestore delivers every local write straight back, as new objects.
  beforeEach(() => {
    vi.mocked(saveTomorrowPlan).mockImplementation(async (_db, _childId, plan) => {
      deliver.snapshot(structuredClone(plan));
    });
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

  it("a plan confirmed before the delete is acknowledged stays confirmed", async () => {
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
    expect(result.current.status).toBe("no-plan");

    // The user picks a wake time for the new plan, which enables Confirm, and taps it.
    act(() => result.current.setWakeTime(DEFAULT_WAKE + 30));
    expect(result.current.hasEdits).toBe(true);
    await act(() => result.current.confirm());
    expect(result.current.status).toBe("confirmed");

    await act(async () => {
      ack();
      await cleared;
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });

    const writes = vi
      .mocked(saveTomorrowPlan)
      .mock.calls.map(([, , plan]) => [plan.status, plan.wakeTime]);
    expect(writes).toEqual([["confirmed", DEFAULT_WAKE + 30]]);
    expect(result.current.status).toBe("confirmed");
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

  it("a plan confirmed after the default wake time moved survives a rejected delete", async () => {
    let reject!: (err: Error) => void;
    vi.mocked(deleteTomorrowPlan).mockReturnValue(
      new Promise<void>((_resolve, rej) => (reject = rej)),
    );
    const { result, rerender } = renderHook(({ s }) => useTomorrowPlanState("child-1", DATE, s), {
      initialProps: { s: settings },
    });
    act(() => deliver.snapshot(savedPlan));

    let cleared!: Promise<void>;
    act(() => {
      cleared = result.current.clear();
    });
    act(() => deliver.snapshot(null));
    expect(result.current.hasEdits).toBe(false);

    // The other parent changes the default wake time. The user edits nothing.
    rerender({ s: { ...settings, defaultWakeTime: DEFAULT_WAKE + 30 } });
    expect(result.current.hasEdits, "Confirm is enabled").toBe(true);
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

  it("a second clear is not undone when only the first delete is rejected", async () => {
    let rejectFirst!: (err: Error) => void;
    let ackSecond!: () => void;
    vi.mocked(deleteTomorrowPlan)
      .mockReturnValueOnce(new Promise<void>((_resolve, reject) => (rejectFirst = reject)))
      .mockReturnValueOnce(new Promise<void>((resolve) => (ackSecond = resolve)));
    const { result } = renderHook(() => useTomorrowPlanState("child-1", DATE, settings));
    act(() => deliver.snapshot(savedPlan));

    let first!: Promise<void>;
    act(() => {
      first = result.current.clear();
    });
    act(() => deliver.snapshot(null));

    // The new plan autosaves, which enables Clear again.
    act(() => result.current.setWakeTime(DEFAULT_WAKE + 15));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(result.current.plan?.wakeTime).toBe(DEFAULT_WAKE + 15);

    let second!: Promise<void>;
    act(() => {
      second = result.current.clear();
    });
    act(() => deliver.snapshot(null));

    await act(async () => {
      rejectFirst(new Error("permission-denied"));
      await expect(first).rejects.toThrow("permission-denied");
    });
    await act(async () => {
      ackSecond();
      await second;
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });

    const wakeTimesSaved = vi
      .mocked(saveTomorrowPlan)
      .mock.calls.map(([, , plan]) => plan.wakeTime);
    expect(wakeTimesSaved, "the first plan is not written back").toEqual([DEFAULT_WAKE + 15]);
    expect(result.current.status).toBe("no-plan");
  });
});
