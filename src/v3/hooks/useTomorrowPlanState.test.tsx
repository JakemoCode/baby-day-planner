/**
 * Writes the server is slow to answer or refuses. The repository is an in-memory stand-in so a
 * test controls when that happens. tests/integration/hooks/useTomorrowPlanState.test.tsx and
 * tests/integration/tomorrowPlanSeam.test.tsx cover the real one.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { makeDefaultSettings } from "../firestore/settingsDefaults";
import {
  deleteTomorrowPlan,
  discardPlanEdits,
  savePlanEdits,
  saveTomorrowPlan,
} from "../repositories/tomorrowPlans";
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
  savePlanEdits: vi.fn(),
  discardPlanEdits: vi.fn(),
  deleteTomorrowPlan: vi.fn(),
}));

const DATE = "2026-05-22";
const settings = { ...makeDefaultSettings("child-1"), defaultWakeTime: 420 };

const confirmed: TomorrowPlan = {
  childId: "child-1",
  date: DATE,
  status: "confirmed",
  confirmedAt: 1200,
  wakeTime: 390,
  ownerOverrides: { nap_1: { slot: "parent1" } },
  extras: [],
};
const draft: TomorrowPlan = {
  childId: "child-1",
  date: DATE,
  status: "draft",
  ownerOverrides: {},
  extras: [],
  pendingEdits: { wakeTime: 390, ownerOverrides: { nap_1: { slot: "parent1" } }, extras: [] },
};

const refused = () => Promise.reject(new Error("permission-denied"));

function deferred() {
  let resolve!: () => void;
  let reject!: (err: Error) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function openTomorrow(plan: TomorrowPlan | null) {
  const { result } = renderHook(() => useTomorrowPlanState("child-1", DATE, settings));
  act(() => deliver.snapshot(plan));
  return result;
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  for (const write of [saveTomorrowPlan, savePlanEdits, discardPlanEdits, deleteTomorrowPlan]) {
    vi.mocked(write).mockReset().mockResolvedValue(undefined);
  }
});

describe("useTomorrowPlanState: a write the server refuses", () => {
  it("says a plan was not confirmed, and leaves it a draft", async () => {
    vi.mocked(saveTomorrowPlan).mockImplementation(refused);
    const result = openTomorrow(draft);
    await act(() => result.current.confirm());
    expect(result.current.error).toMatch(/not confirmed/i);
    expect(result.current.status).toBe("draft");
    expect(result.current.wakeTime).toBe(390);
  });

  it("keeps an edit on screen so it can be tried again", async () => {
    vi.mocked(savePlanEdits).mockImplementationOnce(refused);
    const result = openTomorrow(confirmed);
    await act(async () => result.current.setWakeAndTemplate({ wakeTime: 400 }));
    expect(result.current.error).toMatch(/not saved/i);
    expect(result.current.wakeTime).toBe(400);
    expect(result.current.status).toBe("changed");

    await act(async () => result.current.setOwnerOverride("nap_1", null));
    expect(result.current.error).toBeNull();
    expect(vi.mocked(savePlanEdits).mock.lastCall?.[3]).toEqual({
      wakeTime: 400,
      ownerOverrides: { nap_1: null },
      extras: [],
    });
  });

  it("puts the plan back when it could not be cleared", async () => {
    vi.mocked(deleteTomorrowPlan).mockImplementation(refused);
    const result = openTomorrow(confirmed);
    await act(() => result.current.clear());
    expect(result.current.error).toMatch(/not cleared/i);
    expect(result.current.status).toBe("confirmed");
    expect(result.current.wakeTime).toBe(390);
  });

  it("puts the changes back when they could not be discarded", async () => {
    vi.mocked(discardPlanEdits).mockImplementation(refused);
    const result = openTomorrow({
      ...confirmed,
      pendingEdits: { wakeTime: 400, ownerOverrides: {}, extras: [] },
    });
    await act(() => result.current.discard());
    expect(result.current.error).toMatch(/not discarded/i);
    expect(result.current.status).toBe("changed");
    expect(result.current.wakeTime).toBe(400);
  });
});

describe("useTomorrowPlanState: a write the server is slow to answer", () => {
  it("shows the cleared page at once and writes nothing over the plan being deleted", () => {
    vi.mocked(deleteTomorrowPlan).mockReturnValue(deferred().promise);
    const result = openTomorrow(confirmed);
    act(() => void result.current.clear());
    expect(result.current.status).toBe("no-plan");
    expect(result.current.wakeTime).toBe(420);
    expect(savePlanEdits).not.toHaveBeenCalled();
    expect(saveTomorrowPlan).not.toHaveBeenCalled();
  });

  it("starts a new plan from the cleared page, even when the delete is then refused", async () => {
    const answer = deferred();
    vi.mocked(deleteTomorrowPlan).mockReturnValue(answer.promise);
    vi.mocked(savePlanEdits).mockReturnValue(deferred().promise);
    const result = openTomorrow(confirmed);
    act(() => void result.current.clear());
    act(() => result.current.setOwnerOverride("nap_2", { slot: "parent2" }));
    expect(vi.mocked(savePlanEdits).mock.lastCall?.[3]).toEqual({
      wakeTime: 420,
      ownerOverrides: { nap_2: { slot: "parent2" } },
      extras: [],
    });

    await act(async () => answer.reject(new Error("permission-denied")));
    expect(result.current.ownerOverrides).toEqual({ nap_2: { slot: "parent2" } });
  });

  it("does not flash an earlier edit while the parent is still typing", async () => {
    const [first, second] = [deferred(), deferred()];
    vi.mocked(savePlanEdits).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const result = openTomorrow(confirmed);
    act(() => result.current.setWakeAndTemplate({ wakeTime: 60 }));
    act(() => result.current.setWakeAndTemplate({ wakeTime: 720 }));

    act(() =>
      deliver.snapshot({
        ...confirmed,
        pendingEdits: { ...confirmed, wakeTime: 60 },
      }),
    );
    await act(async () => first.resolve());
    expect(result.current.wakeTime).toBe(720);
  });

  it("does not flash the old plan when the answer beats the snapshot of the write", async () => {
    const result = openTomorrow(confirmed);
    await act(() => result.current.clear());
    expect(result.current.status).toBe("no-plan");
    act(() => deliver.snapshot(null));
    expect(result.current.status).toBe("no-plan");
    act(() => deliver.snapshot(structuredClone(confirmed)));
    expect(result.current.status).toBe("confirmed");
  });

  it("follows the other phone again once the server has answered", async () => {
    const result = openTomorrow(confirmed);
    await act(async () => result.current.setWakeAndTemplate({ wakeTime: 400 }));
    act(() => deliver.snapshot({ ...confirmed, wakeTime: 375 }));
    expect(result.current.wakeTime).toBe(375);
    expect(result.current.status).toBe("confirmed");
  });
});

describe("useTomorrowPlanState: what the other phone does after this one has written", () => {
  const edited = (wakeTime: number) => ({ wakeTime, ownerOverrides: {}, extras: [] });

  it("shows no plan once the other phone has cleared the plan started here", async () => {
    const result = openTomorrow(null);
    await act(async () => {
      result.current.setWakeAndTemplate({ wakeTime: 400 });
      deliver.snapshot({ ...draft, pendingEdits: edited(400) });
    });
    expect(result.current.status).toBe("draft");
    act(() => deliver.snapshot(null));
    expect(result.current.status).toBe("no-plan");
    expect(result.current.wakeTime).toBe(420);
  });

  it("follows a plan the other phone confirms after an edit here was refused", async () => {
    vi.mocked(savePlanEdits).mockImplementationOnce(refused);
    const result = openTomorrow(confirmed);
    await act(async () => result.current.setWakeAndTemplate({ wakeTime: 400 }));
    act(() => deliver.snapshot(structuredClone(confirmed)));
    act(() => deliver.snapshot({ ...confirmed, wakeTime: 380 }));
    expect(result.current.wakeTime).toBe(380);
  });

  it("does not say an edit was not saved once a confirm has saved it", async () => {
    const [edit, confirm] = [deferred(), deferred()];
    vi.mocked(savePlanEdits).mockReturnValueOnce(edit.promise);
    vi.mocked(saveTomorrowPlan).mockReturnValueOnce(confirm.promise);
    const result = openTomorrow(confirmed);
    act(() => result.current.setWakeAndTemplate({ wakeTime: 400 }));
    act(() => void result.current.confirm());
    await act(async () => edit.reject(new Error("permission-denied")));
    act(() => deliver.snapshot({ ...confirmed, wakeTime: 400 }));
    await act(async () => confirm.resolve());
    expect(result.current.status).toBe("confirmed");
    expect(result.current.error).toBeNull();
  });
});
