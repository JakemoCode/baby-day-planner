// @vitest-environment jsdom
/**
 * The wake-failed notice stays up all day. Its retry must not treat tonight's bedtime,
 * logged on today in the evening, as last night's.
 */

import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { RulesTestEnvironment } from "@firebase/rules-unit-testing";
import type { Firestore } from "firebase/firestore";
import { ALLOWED_USER, seedAllowedUser, startTestEnv } from "./firestore-test-utils";
import { aSettings } from "../../src/v3/__tests__/factories";
import type * as daysRepo from "../../src/v3/repositories/days";
import {
  createDay,
  deterministicDayId,
  getDay,
  rolloverToToday,
} from "../../src/v3/repositories/days";
import { createEvent, listEvents } from "../../src/v3/repositories/events";
import { saveSettings } from "../../src/v3/repositories/settings";
import { NO_OWNER, type Event } from "../../src/v3/schemas";
import { currentLocalDate } from "../../src/v3/ui/time";
import { renderWithAuth, TEST_CHILD } from "../../src/test-utils";
import DashboardPage from "../../src/app/(signed-in-with-child)/page";

let testDb: Firestore;
const phone = vi.hoisted(() => ({ nowMinutes: 6 * 60 + 42, dropNextConfirm: false }));

vi.mock("@/lib/firebase/client", () => ({
  get db() {
    return testDb;
  },
}));
vi.mock("@/hooks/useNowMinutes", () => ({ useNowMinutes: () => phone.nowMinutes }));
vi.mock("@/v3/repositories/days", async (importOriginal) => {
  const actual = await importOriginal<typeof daysRepo>();
  return {
    ...actual,
    rolloverToToday: async (...args: Parameters<typeof actual.rolloverToToday>) => {
      if (phone.dropNextConfirm && args[2].confirmedWakeTime !== undefined) {
        phone.dropNextConfirm = false;
        throw new Error("offline");
      }
      return actual.rolloverToToday(...args);
    },
  };
});

const CHILD = TEST_CHILD.id;
const TODAY = currentLocalDate();
const TODAY_ID = deterministicDayId(CHILD, TODAY);

let env: RulesTestEnvironment;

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
  testDb = ctx.firestore() as unknown as Firestore;
});
afterEach(() => {
  cleanup();
});

const openBedtime = (startTime: number): Event => ({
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

it("leaves tonight's bedtime on today when a morning's wake time is retried in the evening", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  await saveSettings(testDb, CHILD, aSettings({ childId: CHILD }));
  await createDay(testDb, {
    id: TODAY_ID,
    childId: CHILD,
    date: TODAY,
    status: "active",
    wakeTime: 7 * 60,
    suppressedRecurringIds: [],
    suppressedDaycareDay: false,
    suppressedNapKeys: [],
  });
  await createEvent(testDb, CHILD, openBedtime(30));

  // 6:42 AM: the confirm fails on this phone, and the other phone confirms 6:30.
  phone.dropNextConfirm = true;
  const { rerender } = renderWithAuth(<DashboardPage />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: /end overnight sleep/i }));
  await user.click(screen.getByRole("button", { name: /^start day$/i }));
  await screen.findByText(/wake time did not save/i);
  await rolloverToToday(testDb, CHILD, {
    today: TODAY,
    defaultWakeTime: 7 * 60,
    confirmedWakeTime: 6 * 60 + 30,
  });
  await waitFor(() =>
    expect(screen.queryByRole("button", { name: /end overnight sleep/i })).toBeNull(),
  );

  // 8 PM: tonight's 7:30 PM bedtime is logged.
  phone.nowMinutes = 20 * 60;
  await createEvent(testDb, CHILD, openBedtime(19 * 60 + 30));
  rerender(<DashboardPage />);
  const retry = screen.queryByRole("button", { name: /try again/i });
  if (retry) {
    await user.click(retry);
    await waitFor(async () =>
      expect((await getDay(testDb, CHILD, TODAY_ID))?.wakeTime).toBe(6 * 60 + 42),
    );
  }

  const tonight = await listEvents(testDb, CHILD, TODAY_ID);
  expect(
    tonight.map((e) => [e.startTime, e.lifecycle.state]),
    "tonight's bedtime on today",
  ).toEqual([[19 * 60 + 30, "recorded"]]);
});
