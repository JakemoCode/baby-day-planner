/**
 * A night with two after-midnight put-downs and two wake confirms. The second confirm must
 * not replace the sleep the first one filed under the day before.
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
});

const bedtimeOnToday = (startTime: number): Event => ({
  id: "recorded_bedtime",
  dayId: TODAY_ID,
  eventKey: "bedtime",
  type: "bedtime",
  kind: "block",
  label: "Bedtime",
  startTime,
  endTime: 7 * 60 + 1440,
  hasPutdown: false,
  owner: NO_OWNER,
  lifecycle: { state: "recorded", annotatedAt: startTime },
});

const rollover = (confirmedWakeTime?: number) =>
  rolloverToToday(db, CHILD, {
    today: TODAY,
    defaultWakeTime: 7 * 60,
    ...(confirmedWakeTime !== undefined ? { confirmedWakeTime } : {}),
  });

it("keeps the first after-midnight sleep when the baby goes back down and wakes again", async () => {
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
  await rollover();
  // Down at 12:30 AM, up at 5:00, down again at 5:20, up for the day at 7:30.
  await createEvent(db, CHILD, bedtimeOnToday(30));
  await rollover(5 * 60);
  await createEvent(db, CHILD, bedtimeOnToday(5 * 60 + 20));
  await rollover(7 * 60 + 30);

  const yesterday = (await getDay(db, CHILD, YESTERDAY_ID))!;
  const night = summarizeDay(yesterday, await listEvents(db, CHILD, YESTERDAY_ID));
  expect(night.bedtime, "History's bedtime for last night").toBe(30 + 1440);
});
