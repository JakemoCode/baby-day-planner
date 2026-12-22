// @vitest-environment jsdom
/**
 * Integration test: useReconcileActiveDay hook — rollover seam end-to-end.
 * Real emulator + real repos; only db singleton is swapped (infra-boundary mock).
 */

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { RulesTestEnvironment } from "@firebase/rules-unit-testing";
import type { Firestore } from "firebase/firestore";
import { ALLOWED_USER, seedAllowedUser, startTestEnv } from "../firestore-test-utils";
import { createDay, getDay } from "../../../src/v3/repositories/days";
import { loadTomorrowPlan, saveTomorrowPlan } from "../../../src/v3/repositories/tomorrowPlans";
import type { Day, TomorrowPlan } from "../../../src/v3/schemas";
import {
  RETRY_DELAYS_MS,
  useReconcileActiveDay,
} from "../../../src/v3/hooks/useReconcileActiveDay";

let testDb: Firestore;
const getIdToken = vi.hoisted(() => vi.fn(async () => "token"));

vi.mock("@/lib/firebase/client", () => ({
  get db() {
    return testDb;
  },
  auth: { currentUser: { getIdToken } },
}));

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await startTestEnv();
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await seedAllowedUser(env, ALLOWED_USER.uid, ["child-1"]);
  const ctx = env.authenticatedContext(ALLOWED_USER.uid, { email: ALLOWED_USER.email });
  testDb = ctx.firestore() as unknown as Firestore;
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const TODAY = "2026-05-21";
const DEFAULT_WAKE = 7 * 60;

const todaysActiveDay: Day = {
  id: "day-child-1-2026-05-21",
  childId: "child-1",
  date: TODAY,
  status: "active",
  wakeTime: 7 * 60,
  suppressedRecurringIds: [],
  suppressedDaycareDay: false,
  suppressedNapKeys: [],
};

const yesterdaysActiveDay: Day = {
  id: "day-yesterday",
  childId: "child-1",
  date: "2026-05-20",
  status: "active",
  wakeTime: 7 * 60,
  suppressedRecurringIds: [],
  suppressedDaycareDay: false,
  suppressedNapKeys: [],
};

const aPlan = (overrides: Partial<TomorrowPlan> = {}): TomorrowPlan => ({
  childId: "child-1",
  date: TODAY,
  status: "draft",
  ownerOverrides: {},
  extras: [],
  ...overrides,
});

describe("useReconcileActiveDay (emulator-backed)", () => {
  // Slice F
  it("promotes today from settings defaults when no active day exists", async () => {
    const { result } = renderHook(() => useReconcileActiveDay("child-1", TODAY, DEFAULT_WAKE));

    await waitFor(() => {
      expect(result.current.done).toBe(true);
    });

    // Day-child-1-2026-05-21 now exists with defaults
    const created = await getDay(testDb, "child-1", "day-child-1-2026-05-21");
    expect(created?.status).toBe("active");
    expect(created?.date).toBe(TODAY);
    expect(created?.wakeTime).toBe(DEFAULT_WAKE);
    expect(created?.templateId).toBeUndefined();
    expect(created?.ownerOverrides).toBeUndefined();
  });

  // Slice G
  it("promotes from confirmed TomorrowPlan when one exists for today", async () => {
    await saveTomorrowPlan(
      testDb,
      "child-1",
      aPlan({
        status: "confirmed",
        wakeTime: 6 * 60 + 30,
        ownerOverrides: { nap_1: { slot: "parent1" } },
        startTemplateId: "tpl-saturday",
      }),
    );

    const { result } = renderHook(() => useReconcileActiveDay("child-1", TODAY, DEFAULT_WAKE));

    await waitFor(() => {
      expect(result.current.done).toBe(true);
    });

    const created = await getDay(testDb, "child-1", "day-child-1-2026-05-21");
    expect(created?.wakeTime).toBe(6 * 60 + 30);
    expect(created?.templateId).toBe("tpl-saturday");
    expect(created?.ownerOverrides).toEqual({ nap_1: { slot: "parent1" } });
  });

  // Slice I
  it("ignores DRAFT plans (does NOT auto-promote them)", async () => {
    await saveTomorrowPlan(
      testDb,
      "child-1",
      aPlan({
        status: "draft", // unconfirmed
        wakeTime: 6 * 60 + 30,
        startTemplateId: "tpl-saturday",
      }),
    );

    const { result } = renderHook(() => useReconcileActiveDay("child-1", TODAY, DEFAULT_WAKE));

    await waitFor(() => {
      expect(result.current.done).toBe(true);
    });

    const created = await getDay(testDb, "child-1", "day-child-1-2026-05-21");
    expect(created?.wakeTime).toBe(DEFAULT_WAKE);
    expect(created?.templateId).toBeUndefined();

    const plan = await loadTomorrowPlan(testDb, "child-1", TODAY);
    expect(plan?.status).toBe("draft");
  });

  // Slice H
  it("archives a stale active day before creating today's", async () => {
    await createDay(testDb, yesterdaysActiveDay);

    const { result } = renderHook(() => useReconcileActiveDay("child-1", TODAY, DEFAULT_WAKE));

    await waitFor(() => {
      expect(result.current.done).toBe(true);
    });

    const yesterday = await getDay(testDb, "child-1", "day-yesterday");
    expect(yesterday?.status).toBe("archived");
    const today = await getDay(testDb, "child-1", "day-child-1-2026-05-21");
    expect(today?.status).toBe("active");
  });

  // Slice J
  it("deletes stale TomorrowPlans (plan.date < today) during rollover", async () => {
    await saveTomorrowPlan(testDb, "child-1", aPlan({ date: "2026-05-19", status: "confirmed" }));
    await saveTomorrowPlan(testDb, "child-1", aPlan({ date: "2026-05-25", status: "draft" }));

    const { result } = renderHook(() => useReconcileActiveDay("child-1", TODAY, DEFAULT_WAKE));

    await waitFor(() => {
      expect(result.current.done).toBe(true);
    });

    const stalePlan = await loadTomorrowPlan(testDb, "child-1", "2026-05-19");
    expect(stalePlan).toBeNull();
    const futurePlan = await loadTomorrowPlan(testDb, "child-1", "2026-05-25");
    expect(futurePlan).not.toBeNull();
  });

  // Slice E
  it("no-ops when active.date === today (no writes, done=true)", async () => {
    await createDay(testDb, todaysActiveDay);

    const { result } = renderHook(() => useReconcileActiveDay("child-1", TODAY, DEFAULT_WAKE));

    await waitFor(() => {
      expect(result.current.done).toBe(true);
    });

    const stillToday = await getDay(testDb, "child-1", todaysActiveDay.id);
    expect(stillToday?.status).toBe("active");
    expect(stillToday?.date).toBe(TODAY);
  });

  it("waits for settings before creating today's day, then uses the real wake time", async () => {
    const { result, rerender } = renderHook(
      ({ wake }: { wake: number | null }) => useReconcileActiveDay("child-1", TODAY, wake),
      { initialProps: { wake: null as number | null } },
    );

    // Long enough for the active-day read and a write to have landed if the hook ran early.
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(result.current.done).toBe(false);
    expect(await getDay(testDb, "child-1", "day-child-1-2026-05-21")).toBeNull();

    rerender({ wake: 6 * 60 + 15 });

    await waitFor(() => {
      expect(result.current.done).toBe(true);
    });
    const created = await getDay(testDb, "child-1", "day-child-1-2026-05-21");
    expect(created?.status).toBe("active");
    expect(created?.wakeTime).toBe(6 * 60 + 15);
  });

  describe("when the first attempt fails", () => {
    /** Renders with no access to the child, so the real repository call is refused. */
    async function renderRefused() {
      vi.spyOn(console, "error").mockImplementation(() => {});
      // Only the hook's backoff is long enough to need skipping; the SDK keeps real pace.
      vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ["setTimeout", "clearTimeout"] });
      await createDay(testDb, yesterdaysActiveDay);
      await saveTomorrowPlan(
        testDb,
        "child-1",
        aPlan({ status: "confirmed", ownerOverrides: { nap_1: { slot: "parent1" } } }),
      );
      await seedAllowedUser(env, ALLOWED_USER.uid, []);
      const view = renderHook(() => useReconcileActiveDay("child-1", TODAY, DEFAULT_WAKE));
      await waitFor(() => expect(view.result.current.error).toBeDefined());
      return view;
    }

    const regainAccess = () => seedAllowedUser(env, ALLOWED_USER.uid, ["child-1"]);

    async function expectRolledOver(result: { current: { error?: Error } }) {
      await waitFor(() => expect(result.current.error).toBeUndefined());
      const today = await getDay(testDb, "child-1", "day-child-1-2026-05-21");
      expect(today?.status).toBe("active");
      expect(today?.ownerOverrides).toEqual({ nap_1: { slot: "parent1" } });
    }

    it("retries after a short backoff and clears the error", async () => {
      const { result } = await renderRefused();
      await regainAccess();

      await act(() => vi.advanceTimersByTimeAsync(RETRY_DELAYS_MS[0]!));

      await expectRolledOver(result);
    });

    it("keeps retrying at the last delay while it keeps failing", async () => {
      const { result } = await renderRefused();
      for (const delay of RETRY_DELAYS_MS) {
        const before = result.current.error;
        await act(() => vi.advanceTimersByTimeAsync(delay));
        await waitFor(() => expect(result.current.error).not.toBe(before));
      }
      await regainAccess();

      await act(() => vi.advanceTimersByTimeAsync(RETRY_DELAYS_MS.at(-1)!));

      await expectRolledOver(result);
    });

    it.each([
      ["the connection returns", () => window.dispatchEvent(new Event("online"))],
      [
        "the app comes back to the front",
        () => document.dispatchEvent(new Event("visibilitychange")),
      ],
    ])("retries at once when %s", async (_name, wake) => {
      const { result } = await renderRefused();
      await regainAccess();

      act(() => {
        wake();
      });

      await expectRolledOver(result);
    });

    // The SDK's transaction never settles when the token refresh fails.
    it("shows a failed token refresh, and rolls over once it works", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      await createDay(testDb, yesterdaysActiveDay);
      getIdToken.mockRejectedValue(new Error("auth/network-request-failed"));
      const { result } = renderHook(() => useReconcileActiveDay("child-1", TODAY, DEFAULT_WAKE));
      await waitFor(() => expect(result.current.error?.message).toMatch(/auth/));

      getIdToken.mockResolvedValue("token");
      act(() => {
        window.dispatchEvent(new Event("online"));
      });

      await waitFor(() => expect(result.current.error).toBeUndefined());
      expect((await getDay(testDb, "child-1", todaysActiveDay.id))?.status).toBe("active");
    });

    it("stops retrying after unmount", async () => {
      const { unmount } = await renderRefused();
      await regainAccess();
      unmount();

      window.dispatchEvent(new Event("online"));
      await vi.advanceTimersByTimeAsync(RETRY_DELAYS_MS.at(-1)! * 2);
      await new Promise((resolve) => setTimeout(resolve, 300));

      expect(await getDay(testDb, "child-1", "day-child-1-2026-05-21")).toBeNull();
    });
  });
});
