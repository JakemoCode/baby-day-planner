/**
 * A night runs from its first put-down to the wake-up (DOMAIN.md §3), so a bedtime merged
 * into it must move its start when that bedtime began earlier.
 */

import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import type { RulesTestEnvironment } from "@firebase/rules-unit-testing";
import type { Firestore } from "firebase/firestore";
import { ALLOWED_USER, seedAllowedUser, startTestEnv } from "./firestore-test-utils";
import { summarizeDay } from "../../src/v3/lib/history/daySummary";
import {
  createDay,
  deterministicDayId,
  getDay,
  rolloverToToday,
} from "../../src/v3/repositories/days";
import { createEvent, listEvents } from "../../src/v3/repositories/events";
import { NO_OWNER, type Event } from "../../src/v3/schemas";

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
  await env.clearFirestore();
  await seedAllowedUser(env, ALLOWED_USER.uid, [CHILD]);
  const ctx = env.authenticatedContext(ALLOWED_USER.uid, { email: ALLOWED_USER.email });
  db = ctx.firestore() as unknown as Firestore;
  await createDay(db, {
    id: YESTERDAY_ID,
    childId: CHILD,
    date: YESTERDAY,
    status: "active",
    wakeTime: 7 * 60,
    suppressedRecurringIds: [],
    suppressedDaycareDay: false,
    suppressedNapKeys: [],
  });
});

const bedtime = (dayId: string, startTime: number, loggedAt: number): Event => ({
  id: "recorded_bedtime",
  dayId,
  eventKey: "bedtime",
  type: "bedtime",
  kind: "block",
  label: "Bedtime",
  startTime,
  endTime: 7 * 60 + 1440,
  hasPutdown: false,
  owner: NO_OWNER,
  lifecycle: { state: "recorded", annotatedAt: loggedAt },
});

const rollover = (confirmedWakeTime?: number) =>
  rolloverToToday(db, CHILD, {
    today: TODAY,
    defaultWakeTime: 7 * 60,
    ...(confirmedWakeTime !== undefined ? { confirmedWakeTime } : {}),
  });

const historyBedtime = async () => {
  const yesterday = (await getDay(db, CHILD, YESTERDAY_ID))!;
  return summarizeDay(yesterday, await listEvents(db, CHILD, YESTERDAY_ID)).bedtime;
};

it("starts last night at an earlier evening put-down logged after midnight", async () => {
  // Scheduled for 8:30 PM at 2 PM. The baby went down at 7:45 PM, logged at 12:20 AM.
  await createEvent(db, CHILD, bedtime(YESTERDAY_ID, 20 * 60 + 30, 14 * 60));
  await rollover();
  await createEvent(db, CHILD, bedtime(TODAY_ID, 19 * 60 + 45, 20));

  await rollover(6 * 60 + 30);

  expect(await historyBedtime(), "History's bedtime for last night").toBe(19 * 60 + 45);
});

it("starts last night at an earlier after-midnight put-down logged after the first confirm", async () => {
  await rollover();
  // Down at 3:00 AM, up at 5:00. The 12:30 AM put-down is logged later, up at 6:30.
  await createEvent(db, CHILD, bedtime(TODAY_ID, 3 * 60, 3 * 60));
  await rollover(5 * 60);
  await createEvent(db, CHILD, bedtime(TODAY_ID, 30, 5 * 60 + 10));

  await rollover(6 * 60 + 30);

  expect(await historyBedtime(), "History's bedtime for last night").toBe(30 + 1440);
});
