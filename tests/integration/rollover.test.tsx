// @vitest-environment node
/**
 * Day rollover end to end against the emulator.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { RulesTestEnvironment } from "@firebase/rules-unit-testing";
import type { Firestore } from "firebase/firestore";
import { ALLOWED_USER, seedAllowedUser, startTestEnv } from "./firestore-test-utils";
import {
  createDay,
  deterministicDayId,
  getDay,
  promoteFromPlan,
} from "../../src/v3/repositories/days";
import { listEvents } from "../../src/v3/repositories/events";
import { addDays } from "../../src/v3/lib/history/series";
import { NO_OWNER, type Day, type Event, type TomorrowPlan } from "../../src/v3/schemas";
import { currentLocalDate } from "../../src/v3/ui/time";

let testDb: Firestore;

const CHILD = "test-child-id";
const TODAY = currentLocalDate();
const YESTERDAY = addDays(TODAY, -1);
const TODAY_ID = deterministicDayId(CHILD, TODAY);
const YESTERDAY_ID = deterministicDayId(CHILD, YESTERDAY);

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await startTestEnv();
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await seedAllowedUser(env, ALLOWED_USER.uid, [CHILD]);
  const ctx = env.authenticatedContext(ALLOWED_USER.uid, { email: ALLOWED_USER.email });
  testDb = ctx.firestore() as unknown as Firestore;
});

const aDay = (overrides: Partial<Day> = {}): Day => ({
  id: YESTERDAY_ID,
  childId: CHILD,
  date: YESTERDAY,
  status: "active",
  wakeTime: 7 * 60,
  suppressedRecurringIds: [],
  suppressedDaycareDay: false,
  suppressedNapKeys: [],
  ...overrides,
});

const anExtra = (overrides: Partial<Event> = {}): Event => ({
  id: "extra-pediatrician",
  dayId: `tomorrow-${TODAY}`,
  eventKey: "extra-pediatrician",
  type: "extra",
  kind: "instant",
  startTime: 13 * 60 + 30,
  label: "Pediatrician",
  owner: NO_OWNER,
  hasPutdown: false,
  lifecycle: { state: "projected" },
  ...overrides,
});

const aPlan = (overrides: Partial<TomorrowPlan> = {}): TomorrowPlan => ({
  childId: CHILD,
  date: TODAY,
  status: "confirmed",
  wakeTime: 7 * 60 + 15,
  ownerOverrides: { nap_1: { slot: "parent1" } },
  extras: [anExtra()],
  ...overrides,
});

describe("plan extras (emulator-backed)", () => {
  it("rejects, and leaves yesterday open, when an extra cannot be written", async () => {
    await createDay(testDb, aDay());
    // firestore.rules requires an integer startTime, so the server refuses this one doc.
    const plan = aPlan({ extras: [anExtra(), anExtra({ id: "extra-bad", startTime: 810.5 })] });

    await expect(promoteFromPlan(testDb, CHILD, plan)).rejects.toThrow();

    expect((await getDay(testDb, CHILD, YESTERDAY_ID))?.status).toBe("active");
    expect(await getDay(testDb, CHILD, TODAY_ID)).toBeNull();
    expect(await listEvents(testDb, CHILD, TODAY_ID)).toEqual([]);
  });
});
