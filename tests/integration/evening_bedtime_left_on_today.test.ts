import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import type { RulesTestEnvironment } from "@firebase/rules-unit-testing";
import type { Firestore } from "firebase/firestore";
import { ALLOWED_USER, seedAllowedUser, startTestEnv } from "./firestore-test-utils";
import { aSettings } from "../../src/v3/__tests__/factories";
import { projectDay } from "../../src/v3/engine/projectDay";
import {
  createDay,
  deterministicDayId,
  getDay,
  rolloverToToday,
} from "../../src/v3/repositories/days";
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

it("does not leave last night's 8 PM bedtime on today when it was logged after midnight", async () => {
  await createDay(db, aDay());
  await rollover();
  // Nobody logged the 8 PM put-down until today had opened, so it sits on today's day.
  await createEvent(db, CHILD, anOpenBedtime({ startTime: 20 * 60 }));

  await rollover({ confirmedWakeTime: WAKE });

  const forecast = projectDay({
    day: (await getDay(db, CHILD, TODAY_ID))!,
    settings: aSettings({ childId: CHILD }),
    actuals: await listEvents(db, CHILD, TODAY_ID),
    nowMinutes: WAKE,
  });
  // Tonight has not happened yet at 6:30 AM.
  const tonight = forecast.filter((e) => e.type === "bedtime").map((e) => e.lifecycle.state);
  expect(tonight).toEqual(["projected"]);
});
