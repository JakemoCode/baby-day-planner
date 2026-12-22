import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import type { RulesTestEnvironment } from "@firebase/rules-unit-testing";
import type { Firestore } from "firebase/firestore";
import { ALLOWED_USER, seedAllowedUser, startTestEnv } from "./firestore-test-utils";
import { createDay, deterministicDayId, rolloverToToday } from "../../src/v3/repositories/days";
import { createEventOnCalendarDay } from "../../src/v3/repositories/eventRouting";
import { createEvent, listEvents } from "../../src/v3/repositories/events";
import { NO_OWNER, type Day, type Event } from "../../src/v3/schemas";

const CHILD = "child-1";
const TODAY = "2026-12-21";
const YESTERDAY = "2026-12-20";
const TODAY_ID = deterministicDayId(CHILD, TODAY);
const YESTERDAY_ID = deterministicDayId(CHILD, YESTERDAY);
const WAKE = 6 * 60 + 30;

let env: RulesTestEnvironment;
let db: Firestore;

const client = () =>
  env
    .authenticatedContext(ALLOWED_USER.uid, { email: ALLOWED_USER.email })
    .firestore() as unknown as Firestore;

beforeAll(async () => {
  env = await startTestEnv();
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await seedAllowedUser(env, ALLOWED_USER.uid, [CHILD]);
  db = client();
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

const anOpenBedtime = (overrides: Partial<Event> = {}): Event => ({
  id: "recorded_bedtime",
  dayId: TODAY_ID,
  eventKey: "bedtime",
  type: "bedtime",
  kind: "block",
  label: "Bedtime",
  startTime: 30,
  endTime: 7 * 60 + 1440,
  hasPutdown: false,
  owner: NO_OWNER,
  lifecycle: { state: "recorded", annotatedAt: 30 },
  ...overrides,
});

const rollover = (
  overrides: Partial<Parameters<typeof rolloverToToday>[2]> = {},
  database: Firestore = db,
) => rolloverToToday(database, CHILD, { today: TODAY, defaultWakeTime: 7 * 60, ...overrides });

/** `[start, end, state]` of every event on a day. */
const spans = async (dayId: string) =>
  (await listEvents(db, CHILD, dayId)).map((e) => [e.startTime, e.endTime, e.lifecycle.state]);

it("closes a bedtime already on today's stub when the wake confirm is itself the rollover", async () => {
  await createDay(db, aDay());
  await createEvent(db, CHILD, anOpenBedtime({ dayId: YESTERDAY_ID, startTime: 20 * 60 }));
  // Logged after midnight, before the rollover: this lands on a planned day.
  await createEventOnCalendarDay(db, CHILD, anOpenBedtime(), TODAY, 7 * 60);

  await rollover({ confirmedWakeTime: WAKE });

  const open = (await spans(TODAY_ID)).filter(([, , state]) => state === "recorded");
  expect(open).toEqual([]);
});
