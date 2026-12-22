/**
 * Tonight's bedtime, planned on today after this morning's wake was already confirmed, brings
 * "End overnight sleep" back. Confirming again must not give last night tonight's start.
 */

import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import type { RulesTestEnvironment } from "@firebase/rules-unit-testing";
import type { Firestore } from "firebase/firestore";
import { ALLOWED_USER, seedAllowedUser, startTestEnv } from "./firestore-test-utils";
import { decideMode } from "../../src/v3/components/Dashboard/decideMode";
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

const bedtime = (dayId: string, startTime: number, annotatedAt: number): Event => ({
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
  lifecycle: { state: "recorded", annotatedAt },
});

// Known failure: whose night a bedtime on today is needs a design decision. Drop `.fails` with the fix.
it.fails(
  "keeps last night's 8 PM put-down when tonight is planned for 7 PM and the wake is confirmed again",
  async () => {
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
    await createEvent(db, CHILD, bedtime(YESTERDAY_ID, 20 * 60, 20 * 60));
    // 6:30 AM: the wake is confirmed, which ends last night.
    await rolloverToToday(db, CHILD, {
      today: TODAY,
      defaultWakeTime: 7 * 60,
      confirmedWakeTime: 6 * 60 + 30,
      nowMinutes: 6 * 60 + 30,
    });

    // 10 AM: the drawer moves tonight's bedtime to 7 PM. At 10:05 the button is offered again.
    const tonight = bedtime(TODAY_ID, 19 * 60, 10 * 60);
    await createEvent(db, CHILD, tonight);
    const nowMinutes = 10 * 60 + 5;
    expect(decideMode({ inProgressBedtime: tonight, nowMinutes }).kind).toBe("end-bedtime");
    await rolloverToToday(db, CHILD, {
      today: TODAY,
      defaultWakeTime: 7 * 60,
      confirmedWakeTime: 6 * 60 + 30,
      nowMinutes,
    });

    const yesterday = (await getDay(db, CHILD, YESTERDAY_ID))!;
    const night = summarizeDay(yesterday, await listEvents(db, CHILD, YESTERDAY_ID));
    expect(
      { bedtime: night.bedtime, sleep: night.nightSleepMinutes },
      "last night in History",
    ).toEqual({ bedtime: 20 * 60, sleep: 10 * 60 + 30 });
  },
);
