// @vitest-environment jsdom
/**
 * R5.9 and ADR-0007 round trip: the real day-page hooks and repositories against the
 * emulator. Only the db singleton is swapped.
 */

import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { RulesTestEnvironment } from "@firebase/rules-unit-testing";
import type { Firestore } from "firebase/firestore";
import { ALLOWED_USER, seedAllowedUser, startTestEnv } from "./firestore-test-utils";
import { useDayPageState } from "../../src/v3/hooks/useDayPageState";
import { aSettings } from "../../src/v3/__tests__/factories";
import { createDay, deterministicDayId } from "../../src/v3/repositories/days";
import { listEvents } from "../../src/v3/repositories/events";
import { saveSettings } from "../../src/v3/repositories/settings";
import { TEST_CHILD } from "../../src/test-utils";

let testDb: Firestore;

vi.mock("@/lib/firebase/client", () => ({
  get db() {
    return testDb;
  },
  auth: { currentUser: { getIdToken: async () => "token" } },
}));

const CHILD = TEST_CHILD.id;
const DATE = "2026-11-05";
const DAY_ID = deterministicDayId(CHILD, DATE);

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await startTestEnv();
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 5, 15, 30));
  await env.clearFirestore();
  await seedAllowedUser(env, ALLOWED_USER.uid, [CHILD]);
  const ctx = env.authenticatedContext(ALLOWED_USER.uid, { email: ALLOWED_USER.email });
  testDb = ctx.firestore() as unknown as Firestore;
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it("a forecast saved onto a corrected feed's old time leaves both feeds stored", async () => {
  await saveSettings(testDb, CHILD, aSettings({ childId: CHILD }));
  await createDay(testDb, {
    id: DAY_ID,
    childId: CHILD,
    date: DATE,
    status: "active",
    wakeTime: 7 * 60,
    suppressedRecurringIds: [],
    suppressedDaycareDay: false,
    suppressedNapKeys: [],
  });
  const { result } = renderHook(() => useDayPageState(testDb, CHILD));
  const bottleAt = (startTime: number) =>
    result.current.projected.find((e) => e.type === "bottle" && e.startTime === startTime);
  const moveBottle = async (from: number, to: number, amountOz: number) => {
    await waitFor(() => expect(bottleAt(from)?.startTime).toBe(from));
    const source = bottleAt(from)!;
    act(() => result.current.openEdit(source));
    await act(() =>
      result.current.onSave({
        ...source,
        startTime: to,
        amountOz,
        lifecycle: { state: "completed", committedAt: 15 * 60 + 30 },
      }),
    );
  };

  // The forecast is 7:10, 10:10, 13:15 and 16:30.
  await moveBottle(10 * 60 + 10, 9 * 60, 4);
  await moveBottle(9 * 60, 9 * 60 + 20, 4);
  await moveBottle(7 * 60 + 10, 9 * 60, 6);

  const stored = await listEvents(testDb, CHILD, DAY_ID);
  expect(stored.map((e) => [e.startTime, e.amountOz])).toEqual([
    [540, 6],
    [560, 4],
    [795, 5], // the 13:15 had passed, so the first save stored it where it was
  ]);
});
