/**
 * Last night's bedtime was on today at the first, failed confirm. Correcting its start before
 * tapping "Try again" must not turn it into tonight's.
 */

import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import type { RulesTestEnvironment } from "@firebase/rules-unit-testing";
import type { Firestore } from "firebase/firestore";
import { ALLOWED_USER, seedAllowedUser, startTestEnv } from "./firestore-test-utils";
import { reduceLifecycle } from "../../src/v3/lifecycle";
import { createDay, deterministicDayId, rolloverToToday } from "../../src/v3/repositories/days";
import { createEvent, listEvents } from "../../src/v3/repositories/events";
import { NO_OWNER, type Event } from "../../src/v3/schemas";

const CHILD = "child-1";
const TODAY = "2026-05-21";
const YESTERDAY_ID = deterministicDayId(CHILD, "2026-05-20");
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

// Known failure: whose night a bedtime on today is needs a design decision. Drop `.fails` with the fix.
it.fails(
  "files last night's bedtime on a retry when its start was corrected after the first try",
  async () => {
    await createDay(db, {
      id: YESTERDAY_ID,
      childId: CHILD,
      date: "2026-05-20",
      status: "active",
      wakeTime: 7 * 60,
      suppressedRecurringIds: [],
      suppressedDaycareDay: false,
      suppressedNapKeys: [],
    });
    await rolloverToToday(db, CHILD, { today: TODAY, defaultWakeTime: 7 * 60 });
    // Down at 11:30 PM, logged at 12:20 AM. The 6:42 AM confirm fails: nothing is written.
    const logged: Event = {
      id: "recorded_bedtime",
      dayId: TODAY_ID,
      eventKey: "bedtime",
      type: "bedtime",
      kind: "block",
      label: "Bedtime",
      startTime: 23 * 60 + 30,
      endTime: 7 * 60 + 1440,
      hasPutdown: false,
      owner: NO_OWNER,
      lifecycle: { state: "recorded", annotatedAt: 20 },
    };
    await createEvent(db, CHILD, logged);
    // 6:50: the drawer moves the start to 11:15 PM. Then "Try again" passes the first tap's clock.
    await createEvent(db, CHILD, {
      ...logged,
      startTime: 23 * 60 + 15,
      lifecycle: reduceLifecycle(logged.lifecycle, {
        type: "DRAWER_SAVE",
        eventType: "bedtime",
        eventKind: "block",
        timeChanged: true,
        hasEndTime: true,
        nowMinutes: 6 * 60 + 50,
      }),
    });

    await rolloverToToday(db, CHILD, {
      today: TODAY,
      defaultWakeTime: 7 * 60,
      confirmedWakeTime: 6 * 60 + 42,
      nowMinutes: 6 * 60 + 42,
    });

    const starts = async (id: string) => (await listEvents(db, CHILD, id)).map((e) => e.startTime);
    expect(
      { yesterday: await starts(YESTERDAY_ID), today: await starts(TODAY_ID) },
      "where last night's bedtime is stored after the retry",
    ).toEqual({ yesterday: [23 * 60 + 15], today: [] });
  },
);
