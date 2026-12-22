/**
 * History lists archived days only, so confirming the wake must archive the day before
 * also when that day already holds the evening bedtime.
 */

import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import type { RulesTestEnvironment } from "@firebase/rules-unit-testing";
import type { Firestore } from "firebase/firestore";
import { ALLOWED_USER, seedAllowedUser, startTestEnv } from "./firestore-test-utils";
import {
  createDay,
  deterministicDayId,
  listArchivedDaysInRange,
  rolloverToToday,
} from "../../src/v3/repositories/days";
import { createEvent } from "../../src/v3/repositories/events";
import { createEventOnCalendarDay } from "../../src/v3/repositories/eventRouting";
import { NO_OWNER, type Event } from "../../src/v3/schemas";

const CHILD = "child-1";
const STALE = "2026-05-19";
const YESTERDAY = "2026-05-20";
const TODAY = "2026-05-21";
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

const bedtime = (dayId: string, startTime: number): Event => ({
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
  lifecycle: { state: "recorded", annotatedAt: startTime },
});

it("puts last night in history when yesterday's planned stub already holds the evening bedtime", async () => {
  // Yesterday's rollover kept failing, so the app still showed the day before it, and the
  // 7:30 PM bedtime was routed to a planned stub for yesterday.
  const staleId = deterministicDayId(CHILD, STALE);
  await createDay(db, {
    id: staleId,
    childId: CHILD,
    date: STALE,
    status: "active",
    wakeTime: 7 * 60,
    suppressedRecurringIds: [],
    suppressedDaycareDay: false,
    suppressedNapKeys: [],
  });
  await createEventOnCalendarDay(db, CHILD, bedtime(staleId, 19 * 60 + 30), YESTERDAY, 7 * 60);
  await rolloverToToday(db, CHILD, { today: TODAY, defaultWakeTime: 7 * 60 });
  await createEvent(db, CHILD, bedtime(TODAY_ID, 30));

  await rolloverToToday(db, CHILD, {
    today: TODAY,
    defaultWakeTime: 7 * 60,
    confirmedWakeTime: 6 * 60 + 30,
  });

  const history = await listArchivedDaysInRange(db, CHILD, {});
  expect(
    history.map((d) => d.date),
    "days in History",
  ).toEqual([YESTERDAY, STALE]);
});
