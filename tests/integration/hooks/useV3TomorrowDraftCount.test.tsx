// @vitest-environment jsdom
/** Emulator-backed test for useV3TomorrowDraftCount: a coming plan with something to confirm counts. */

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import type { RulesTestEnvironment } from "@firebase/rules-unit-testing";
import type { Firestore } from "firebase/firestore";
import { ALLOWED_USER, seedAllowedUser, startTestEnv } from "../firestore-test-utils";
import { savePlanEdits, saveTomorrowPlan } from "../../../src/v3/repositories/tomorrowPlans";
import { shownContent } from "../../../src/v3/lib/tomorrowPlan";
import { addDays } from "../../../src/v3/lib/history/series";
import type { TomorrowPlan } from "../../../src/v3/schemas";
import { currentLocalDate } from "../../../src/v3/ui/time";
import { useV3TomorrowDraftCount } from "../../../src/v3/hooks/useV3TomorrowDraftCount";

let testDb: Firestore;

vi.mock("@/lib/firebase/client", () => ({
  get db() {
    return testDb;
  },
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

describe("useV3TomorrowDraftCount (emulator-backed)", () => {
  it("starts at 0 with no plans", async () => {
    const { result } = renderHook(() => useV3TomorrowDraftCount("child-1"));
    await waitFor(() => {
      expect(result.current).toBe(0);
    });
  });

  const TOMORROW = addDays(currentLocalDate(), 1);
  const aPlan = (overrides: Partial<TomorrowPlan> = {}): TomorrowPlan => ({
    childId: "child-1",
    date: TOMORROW,
    status: "draft",
    wakeTime: 7 * 60,
    ownerOverrides: {},
    extras: [],
    ...overrides,
  });

  it("goes out when the draft is confirmed, and back on for a later edit", async () => {
    await saveTomorrowPlan(testDb, "child-1", aPlan());
    const { result } = renderHook(() => useV3TomorrowDraftCount("child-1"));
    await waitFor(() => expect(result.current).toBe(1));

    await saveTomorrowPlan(testDb, "child-1", aPlan({ status: "confirmed" }));
    await waitFor(() => expect(result.current).toBe(0));

    const { wakeTime: _changed, ...rest } = shownContent(aPlan());
    await savePlanEdits(testDb, "child-1", TOMORROW, { ...rest, wakeTime: 8 * 60 });
    await waitFor(() => expect(result.current).toBe(1));
  });

  it("ignores a draft for today, which no screen shows", async () => {
    await saveTomorrowPlan(testDb, "child-1", aPlan({ date: currentLocalDate() }));
    await saveTomorrowPlan(testDb, "child-1", aPlan());
    const { result } = renderHook(() => useV3TomorrowDraftCount("child-1"));
    await waitFor(() => expect(result.current).toBe(1));
  });
});
