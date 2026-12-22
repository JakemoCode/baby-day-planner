import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import type { RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { disableNetwork, enableNetwork, type Firestore } from "firebase/firestore";
import { ALLOWED_USER, seedAllowedUser, startTestEnv } from "./firestore-test-utils";
import {
  createDay,
  deterministicDayId,
  getDay,
  rolloverToToday,
  watchActiveDay,
} from "../../src/v3/repositories/days";
import { createEvent, listEvents, watchEvents } from "../../src/v3/repositories/events";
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

it("keeps yesterday's day and bedtime when the wake confirm starts on a cache without them", async () => {
  await createDay(db, aDay({ status: "archived", wakeTime: 400, templateId: "tpl" }));
  await createEvent(
    db,
    CHILD,
    anOpenBedtime({ dayId: YESTERDAY_ID, startTime: 20 * 60, endTime: WAKE + 1440 }),
  );
  await createDay(db, aDay({ id: TODAY_ID, date: TODAY }));
  await createEvent(db, CHILD, anOpenBedtime());

  // A phone just opened: it has only what the dashboard watches.
  const phone = client();
  await new Promise<void>((resolve) => {
    watchActiveDay(phone, CHILD, (day) => day && resolve());
  });
  await new Promise<void>((resolve) => {
    watchEvents(phone, CHILD, TODAY_ID, (events) => events.length > 0 && resolve());
  });
  await disableNetwork(phone);
  const confirm = rollover({ confirmedWakeTime: WAKE }, phone).catch(() => undefined);
  await new Promise((resolve) => setTimeout(resolve, 700));
  await enableNetwork(phone);
  await confirm;

  const yesterday = await getDay(db, CHILD, YESTERDAY_ID);
  expect([yesterday?.wakeTime, yesterday?.templateId]).toEqual([400, "tpl"]);
  expect((await spans(YESTERDAY_ID)).map(([start]) => start)).toEqual([20 * 60, 30 + 1440]);
});
