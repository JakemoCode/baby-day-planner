/** The wake time and the end of last night are one action, so a later confirm moves both. */

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { RulesTestEnvironment } from "@firebase/rules-unit-testing";
import type { Firestore } from "firebase/firestore";
import { ALLOWED_USER, seedAllowedUser, startTestEnv } from "./firestore-test-utils";
import {
  createDay,
  deterministicDayId,
  editWakeTime,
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
const LATER_WAKE = 6 * 60 + 42;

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

const openBedtime = (dayId: string, startTime: number): Event => ({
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

const rollover = (confirmedWakeTime?: number) =>
  rolloverToToday(db, CHILD, {
    today: TODAY,
    defaultWakeTime: 7 * 60,
    ...(confirmedWakeTime !== undefined ? { confirmedWakeTime } : {}),
  });

const nightEnds = async () => (await listEvents(db, CHILD, YESTERDAY_ID)).map((e) => e.endTime);

describe("a second wake confirm", () => {
  it("moves the end of an after-midnight bedtime the first confirm filed", async () => {
    await rollover();
    await createEvent(db, CHILD, openBedtime(TODAY_ID, 30));
    await rollover(6 * 60 + 30); // The other phone.

    await rollover(LATER_WAKE); // "Try again" on the phone whose confirm failed.

    expect((await getDay(db, CHILD, TODAY_ID))?.wakeTime).toBe(LATER_WAKE);
    expect(await nightEnds(), "end of last night").toEqual([LATER_WAKE + 1440]);
  });

  it("moves the end of last night after the wake time was edited on the timeline", async () => {
    await createEvent(db, CHILD, openBedtime(YESTERDAY_ID, 20 * 60));
    await rollover(); // Ends last night at the default 7:00.
    await editWakeTime(db, CHILD, TODAY_ID, 6 * 60 + 40);

    await rollover(LATER_WAKE);

    expect((await getDay(db, CHILD, TODAY_ID))?.wakeTime).toBe(LATER_WAKE);
    expect(await nightEnds(), "end of last night").toEqual([LATER_WAKE + 1440]);
  });
});
