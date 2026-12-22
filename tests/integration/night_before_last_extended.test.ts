/**
 * An after-midnight bedtime that yesterday's day still holds is the night before last.
 * Confirming today's wake must not stretch it over last night.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { RulesTestEnvironment } from "@firebase/rules-unit-testing";
import type { Firestore } from "firebase/firestore";
import { ALLOWED_USER, seedAllowedUser, startTestEnv } from "./firestore-test-utils";
import { createDay, deterministicDayId, rolloverToToday } from "../../src/v3/repositories/days";
import { createEvent, listEvents } from "../../src/v3/repositories/events";
import { NO_OWNER, type Day, type Event } from "../../src/v3/schemas";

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

const yesterday = (overrides: Partial<Day> = {}): Day => ({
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

const bedtime = (overrides: Partial<Event>): Event => ({
  id: "recorded_bedtime",
  dayId: TODAY_ID,
  eventKey: "bedtime",
  type: "bedtime",
  kind: "block",
  label: "Bedtime",
  startTime: 45,
  endTime: 7 * 60 + 1440,
  hasPutdown: false,
  owner: NO_OWNER,
  lifecycle: { state: "recorded", annotatedAt: 45 },
  ...overrides,
});

const spans = async (dayId: string) =>
  (await listEvents(db, CHILD, dayId)).map((e) => [e.startTime, e.endTime]);

const LAST_NIGHT = [45 + 1440, 6 * 60 + 30 + 1440];

describe("two nights running with a bedtime after midnight", () => {
  it("records last night when the previous version left the night before on yesterday", async () => {
    await createDay(db, yesterday());
    // What `editWakeTime` stored before this change: closed in place, on the day it was logged.
    await createEvent(
      db,
      CHILD,
      bedtime({
        dayId: YESTERDAY_ID,
        startTime: 30,
        lifecycle: { state: "completed", committedAt: 7 * 60 + 1440 },
      }),
    );
    await rolloverToToday(db, CHILD, { today: TODAY, defaultWakeTime: 7 * 60 });
    await createEvent(db, CHILD, bedtime({}));

    await rolloverToToday(db, CHILD, {
      today: TODAY,
      defaultWakeTime: 7 * 60,
      confirmedWakeTime: 6 * 60 + 30,
    });

    expect(await spans(YESTERDAY_ID)).toContainEqual(LAST_NIGHT);
  });

  it("records last night when nobody confirmed yesterday's wake", async () => {
    await createDay(db, yesterday());
    await createEvent(db, CHILD, bedtime({ dayId: YESTERDAY_ID, startTime: 30 }));
    await rolloverToToday(db, CHILD, { today: TODAY, defaultWakeTime: 7 * 60 });
    await createEvent(db, CHILD, bedtime({}));

    await rolloverToToday(db, CHILD, {
      today: TODAY,
      defaultWakeTime: 7 * 60,
      confirmedWakeTime: 6 * 60 + 30,
    });

    expect(await spans(YESTERDAY_ID)).toContainEqual(LAST_NIGHT);
  });
});
