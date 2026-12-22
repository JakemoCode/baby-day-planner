// @vitest-environment node
/** Rollover races against the emulator. `beforeTx` runs between a call's reads and its transaction. */

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { RulesTestEnvironment } from "@firebase/rules-unit-testing";
import type * as firestore from "firebase/firestore";
import type { Firestore } from "firebase/firestore";
import { ALLOWED_USER, seedAllowedUser, startTestEnv } from "./firestore-test-utils";
import {
  createDay,
  deterministicDayId,
  getDay,
  rolloverToToday,
} from "../../src/v3/repositories/days";
import type { Day } from "../../src/v3/schemas";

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

const rollover = (overrides: Partial<Parameters<typeof rolloverToToday>[2]> = {}) =>
  rolloverToToday(db, CHILD, { today: TODAY, defaultWakeTime: 7 * 60, ...overrides });

describe("rollover races", () => {
  it("leaves a newer open day alone when this phone's date is still the day before", async () => {
    await createDay(db, aDay({ wakeTime: 6 * 60 }));
    await rollover();
    await createDay(
      db,
      aDay({ id: TODAY_ID, date: TODAY, ownerOverrides: { nap_1: { slot: "parent1" } } }),
    );

    // A phone one time zone west, or with a slow clock, opens the app.
    await rollover({ today: YESTERDAY });

    expect((await getDay(db, CHILD, TODAY_ID))?.status).toBe("active");
    expect((await getDay(db, CHILD, YESTERDAY_ID))?.wakeTime).toBe(6 * 60);
  });
});
