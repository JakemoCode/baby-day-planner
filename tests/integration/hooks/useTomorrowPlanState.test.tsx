// @vitest-environment jsdom
/**
 * useTomorrowPlanState with the real subscription and repository.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import type { RulesTestEnvironment } from "@firebase/rules-unit-testing";
import type { Firestore } from "firebase/firestore";
import { ALLOWED_USER, seedAllowedUser, startTestEnv } from "../firestore-test-utils";
import {
  deleteTomorrowPlan,
  loadTomorrowPlan,
  saveTomorrowPlan,
} from "../../../src/v3/repositories/tomorrowPlans";
import type * as TomorrowPlansRepo from "../../../src/v3/repositories/tomorrowPlans";
import { useTomorrowPlanState } from "../../../src/v3/hooks/useTomorrowPlanState";
import type { Event, TomorrowPlan } from "../../../src/v3/schemas";
import { makeDefaultSettings } from "../../../src/v3/firestore/settingsDefaults";

let testDb: Firestore;

vi.mock("@/lib/firebase/client", () => ({
  get db() {
    return testDb;
  },
}));

// Real repo except deleteTomorrowPlan, which can be made to reject (failed-delete path).
vi.mock("../../../src/v3/repositories/tomorrowPlans", async (importOriginal) => {
  const actual = await importOriginal<typeof TomorrowPlansRepo>();
  return {
    ...actual,
    deleteTomorrowPlan: vi.fn((...args: Parameters<typeof actual.deleteTomorrowPlan>) =>
      actual.deleteTomorrowPlan(...args),
    ),
  };
});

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

const DATE = "2026-05-22";
const settings = makeDefaultSettings("child-1");
const DEFAULT_WAKE = settings.defaultWakeTime;

const EXTRA: Event = {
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

const confirmed: TomorrowPlan = {
  childId: "child-1",
  date: DATE,
  status: "confirmed",
  confirmedAt: 19 * 60,
  wakeTime: DEFAULT_WAKE + 90,
  ownerOverrides: { nap_1: { slot: "parent1" } },
  extras: [],
};

const stored = () => loadTomorrowPlan(testDb, "child-1", DATE);

async function openTomorrow() {
  const { result } = renderHook(() => useTomorrowPlanState("child-1", DATE, settings));
  await waitFor(() => expect(result.current.loading).toBe(false));
  return result;
}

describe("useTomorrowPlanState (emulator-backed)", () => {
  it("clear() deletes the confirmed plan and its edits, and shows the usual settings", async () => {
    await saveTomorrowPlan(testDb, "child-1", {
      ...confirmed,
      pendingEdits: { ownerOverrides: {}, extras: [EXTRA] },
    });
    const result = await openTomorrow();
    expect(result.current.extras).toEqual([EXTRA]);

    await act(() => result.current.clear());

    expect(await stored()).toBeNull();
    expect(result.current.status).toBe("no-plan");
    expect(result.current.wakeTime).toBe(DEFAULT_WAKE);
    expect(result.current.extras).toEqual([]);
  });

  it("an edit after a clear that failed keeps the confirmed plan", async () => {
    await saveTomorrowPlan(testDb, "child-1", confirmed);
    const result = await openTomorrow();
    vi.mocked(deleteTomorrowPlan).mockRejectedValueOnce(new Error("offline"));
    await act(() => result.current.clear());
    expect(result.current.wakeTime).toBe(DEFAULT_WAKE + 90);

    act(() => result.current.setWakeAndTemplate({ wakeTime: DEFAULT_WAKE + 5 }));
    await waitFor(async () =>
      expect(await stored()).toEqual({
        ...confirmed,
        pendingEdits: {
          wakeTime: DEFAULT_WAKE + 5,
          ownerOverrides: confirmed.ownerOverrides,
          extras: [],
        },
      }),
    );
  });

  it("goes from no plan, to draft, to confirmed, to changed, and back by discarding", async () => {
    const result = await openTomorrow();
    expect(result.current.status).toBe("no-plan");

    act(() => result.current.upsertExtra(EXTRA));
    expect(result.current.status).toBe("draft");
    act(() => result.current.upsertExtra({ ...EXTRA, label: "Swim class" }));

    await act(() => result.current.confirm());
    expect(result.current.status).toBe("confirmed");
    const asConfirmed = await stored();
    expect(asConfirmed?.extras.map((e) => e.label)).toEqual(["Swim class"]);
    expect(asConfirmed?.pendingEdits).toBeUndefined();

    act(() => result.current.removeExtra("extra_1"));
    expect(result.current.status).toBe("changed");
    // Waiting inside act renders the edit's snapshot, so discard() is not called on older handlers.
    await act(() =>
      vi.waitFor(async () => expect((await stored())?.pendingEdits?.extras).toEqual([])),
    );

    await act(() => result.current.discard());
    expect(result.current.status).toBe("confirmed");
    expect(result.current.extras.map((e) => e.label)).toEqual(["Swim class"]);
    expect(await stored()).toEqual(asConfirmed);
  });

  it("a confirmed plan edited back to the usual settings can be confirmed", async () => {
    await saveTomorrowPlan(testDb, "child-1", { ...confirmed, ownerOverrides: {} });
    const result = await openTomorrow();
    act(() => result.current.setWakeAndTemplate({ wakeTime: DEFAULT_WAKE }));
    expect(result.current.status).toBe("changed");
    await act(() => result.current.confirm());
    expect(result.current.status).toBe("confirmed");
    expect((await stored())?.wakeTime).toBe(DEFAULT_WAKE);
  });

  it("choosing no template drops the one that was chosen", async () => {
    const result = await openTomorrow();
    act(() => result.current.setWakeAndTemplate({ wakeTime: 400, templateId: "tpl-sat" }));
    expect(result.current.templateId).toBe("tpl-sat");
    act(() => result.current.setWakeAndTemplate({ wakeTime: 400 }));
    await waitFor(async () =>
      expect((await stored())?.pendingEdits).toEqual({
        wakeTime: 400,
        ownerOverrides: {},
        extras: [],
      }),
    );
  });
});
