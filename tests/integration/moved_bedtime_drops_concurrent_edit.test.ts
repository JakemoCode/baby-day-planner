// @vitest-environment node
/** Rollover races against the emulator. `beforeTx` runs between a call's reads and its transaction. */

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { RulesTestEnvironment } from "@firebase/rules-unit-testing";
import type * as firestore from "firebase/firestore";
import type { Firestore } from "firebase/firestore";
import { ALLOWED_USER, seedAllowedUser, startTestEnv } from "./firestore-test-utils";
import { createDay, deterministicDayId, rolloverToToday } from "../../src/v3/repositories/days";
import { createEvent, listEvents } from "../../src/v3/repositories/events";
import { NO_OWNER, type Day, type Event } from "../../src/v3/schemas";

const race = vi.hoisted(() => ({ beforeTx: null as null | (() => Promise<void>) }));

vi.mock("firebase/firestore", async (importOriginal) => {
  const actual = await importOriginal<typeof firestore>();
  return {
    ...actual,
    runTransaction: async (...args: Parameters<typeof actual.runTransaction>) => {
      const other = race.beforeTx;
      race.beforeTx = null;
      if (other) await other();
      return actual.runTransaction(...args);
    },
  };
});

const CHILD = "child-1";
const YESTERDAY = "2026-05-20";
const TODAY = "2026-05-21";
const YESTERDAY_ID = deterministicDayId(CHILD, YESTERDAY);
const TODAY_ID = deterministicDayId(CHILD, TODAY);
const NEXT_DAY = 24 * 60;

let env: RulesTestEnvironment;
let db: Firestore;

beforeAll(async () => {
  env = await startTestEnv();
});
afterAll(async () => {
  await env.cleanup();
});
beforeEach(async () => {
  race.beforeTx = null;
  await env.clearFirestore();
  await seedAllowedUser(env, ALLOWED_USER.uid, [CHILD]);
  const ctx = env.authenticatedContext(ALLOWED_USER.uid, { email: ALLOWED_USER.email });
  db = ctx.firestore() as unknown as Firestore;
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

const lastNight = (overrides: Partial<Event> = {}): Event => ({
  id: "recorded_bedtime",
  dayId: YESTERDAY_ID,
  eventKey: "bedtime",
  type: "bedtime",
  kind: "block",
  label: "Bedtime",
  startTime: 20 * 60,
  endTime: 7 * 60 + NEXT_DAY,
  hasPutdown: false,
  owner: NO_OWNER,
  lifecycle: { state: "recorded", annotatedAt: 20 * 60 },
  ...overrides,
});

const rollover = (overrides: Partial<Parameters<typeof rolloverToToday>[2]> = {}) =>
  rolloverToToday(db, CHILD, { today: TODAY, defaultWakeTime: 7 * 60, ...overrides });

describe("rollover races", () => {
  it("keeps a start time the other phone corrects while the bedtime is being moved", async () => {
    await createDay(db, aDay());
    await rollover();
    const afterMidnight = (startTime: number) =>
      lastNight({ dayId: TODAY_ID, startTime, endTime: 7 * 60 });
    await createEvent(db, CHILD, afterMidnight(30));
    race.beforeTx = () => createEvent(db, CHILD, afterMidnight(10));

    await rollover({ confirmedWakeTime: 6 * 60 + 30 });

    const [bedtime] = await listEvents(db, CHILD, YESTERDAY_ID);
    expect(bedtime?.startTime).toBe(10 + NEXT_DAY);
  });
});
