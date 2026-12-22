// @vitest-environment jsdom
/**
 * Day rollover end to end: the real dashboard, hooks and repositories against the
 * emulator. Only the db singleton is swapped.
 */

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { RulesTestEnvironment } from "@firebase/rules-unit-testing";
import type { Firestore } from "firebase/firestore";
import { ALLOWED_USER, seedAllowedUser, startTestEnv } from "./firestore-test-utils";
import { aSettings } from "../../src/v3/__tests__/factories";
import { projectDay } from "../../src/v3/engine/projectDay";
import {
  createDay,
  deterministicDayId,
  editWakeTime,
  getDay,
  listArchivedDaysInRange,
  promoteFromPlan,
  rolloverToToday,
} from "../../src/v3/repositories/days";
import { createEvent, listEvents } from "../../src/v3/repositories/events";
import { saveSettings } from "../../src/v3/repositories/settings";
import { saveTomorrowPlan } from "../../src/v3/repositories/tomorrowPlans";
import { summarizeDay } from "../../src/v3/lib/history/daySummary";
import { addDays } from "../../src/v3/lib/history/series";
import { NO_OWNER, type Day, type Event, type TomorrowPlan } from "../../src/v3/schemas";
import { currentLocalDate } from "../../src/v3/ui/time";
import { renderWithAuth, TEST_CHILD } from "../../src/test-utils";
import DashboardPage from "../../src/app/(signed-in-with-child)/page";

let testDb: Firestore;

vi.mock("@/lib/firebase/client", () => ({
  get db() {
    return testDb;
  },
}));

const CHILD = TEST_CHILD.id;
const TODAY = currentLocalDate();
const YESTERDAY = addDays(TODAY, -1);
const TODAY_ID = deterministicDayId(CHILD, TODAY);
const YESTERDAY_ID = deterministicDayId(CHILD, YESTERDAY);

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

const anExtra = (overrides: Partial<Event> = {}): Event => ({
  id: "extra-pediatrician",
  dayId: `tomorrow-${TODAY}`,
  eventKey: "extra-pediatrician",
  type: "extra",
  kind: "instant",
  startTime: 13 * 60 + 30,
  label: "Pediatrician",
  owner: NO_OWNER,
  hasPutdown: false,
  lifecycle: { state: "projected" },
  ...overrides,
});

const aPlan = (overrides: Partial<TomorrowPlan> = {}): TomorrowPlan => ({
  childId: CHILD,
  date: TODAY,
  status: "confirmed",
  wakeTime: 7 * 60 + 15,
  ownerOverrides: { nap_1: { slot: "parent1" } },
  extras: [anExtra()],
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

describe("plan extras (emulator-backed)", () => {
  it("rejects, and leaves yesterday open, when an extra cannot be written", async () => {
    await createDay(testDb, aDay());
    // firestore.rules requires an integer startTime, so the server refuses this one doc.
    const plan = aPlan({ extras: [anExtra(), anExtra({ id: "extra-bad", startTime: 810.5 })] });

    await expect(promoteFromPlan(testDb, CHILD, plan)).rejects.toThrow();

    expect((await getDay(testDb, CHILD, YESTERDAY_ID))?.status).toBe("active");
    expect(await getDay(testDb, CHILD, TODAY_ID)).toBeNull();
    expect(await listEvents(testDb, CHILD, TODAY_ID)).toEqual([]);
  });
});

describe("one path from yesterday to today (emulator-backed)", () => {
  const rollover = (overrides: Partial<Parameters<typeof rolloverToToday>[2]> = {}) =>
    rolloverToToday(testDb, CHILD, { today: TODAY, defaultWakeTime: 7 * 60, ...overrides });

  /** No day dated today may be archived, and exactly one may be active. */
  const expectOneToday = async () => {
    expect(await listArchivedDaysInRange(testDb, CHILD, { from: TODAY })).toEqual([]);
    expect((await getDay(testDb, CHILD, TODAY_ID))?.status).toBe("active");
  };

  it("confirming the wake time on the dashboard keeps the plan promoted at midnight", async () => {
    await saveSettings(testDb, CHILD, aSettings({ childId: CHILD }));
    await createDay(testDb, aDay());
    await saveTomorrowPlan(testDb, CHILD, aPlan());
    await promoteFromPlan(testDb, CHILD, aPlan());
    // Put down at 12:30 AM, so the bedtime sits on today's day.
    await createEvent(testDb, CHILD, anOpenBedtime());

    renderWithAuth(<DashboardPage />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: /end overnight sleep/i }));
    const input = screen.getByLabelText(/wake time/i);
    await user.clear(input);
    await user.type(input, "06:30");
    await user.click(screen.getByRole("button", { name: /^start day$/i }));
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: /end overnight sleep/i })).toBeNull(),
    );

    await expectOneToday();
    const today = await getDay(testDb, CHILD, TODAY_ID);
    expect(today?.wakeTime).toBe(6 * 60 + 30);
    expect(today?.ownerOverrides).toEqual({ nap_1: { slot: "parent1" } });
    const events = await listEvents(testDb, CHILD, TODAY_ID);
    expect(events.map((e) => e.label)).toEqual(["Pediatrician"]);
  });

  /** `[start, end, state]` of every event on a day. */
  const spans = async (dayId: string) =>
    (await listEvents(testDb, CHILD, dayId)).map((e) => [
      e.startTime,
      e.endTime,
      e.lifecycle.state,
    ]);

  it("counts a second put-down after midnight as part of last night in History", async () => {
    await createDay(testDb, aDay());
    await createEvent(testDb, CHILD, anOpenBedtime({ dayId: YESTERDAY_ID, startTime: 20 * 60 }));
    await rollover();
    await createEvent(testDb, CHILD, anOpenBedtime());

    await rollover({ confirmedWakeTime: 6 * 60 + 30 });

    const yesterday = (await getDay(testDb, CHILD, YESTERDAY_ID))!;
    const night = summarizeDay(yesterday, await listEvents(testDb, CHILD, YESTERDAY_ID));
    expect([night.bedtime, night.nightSleepMinutes]).toEqual([20 * 60, 10 * 60 + 30]);
    expect(await spans(TODAY_ID)).toEqual([]);
  });

  it("moves an after-midnight bedtime to last night, so today still has a forecast", async () => {
    await createDay(testDb, aDay());
    await rollover();
    await createEvent(testDb, CHILD, anOpenBedtime());

    await rollover({ confirmedWakeTime: 6 * 60 + 30 });

    expect(await spans(YESTERDAY_ID)).toEqual([[30 + 1440, 6 * 60 + 30 + 1440, "completed"]]);
    const forecast = projectDay({
      day: (await getDay(testDb, CHILD, TODAY_ID))!,
      settings: aSettings({ childId: CHILD }),
      actuals: await listEvents(testDb, CHILD, TODAY_ID),
      nowMinutes: 6 * 60 + 30,
    });
    expect(forecast.filter((e) => e.type === "nap").length).toBeGreaterThan(0);
    expect(forecast.filter((e) => e.type === "bottle").length).toBeGreaterThan(0);
  });

  it("ends and files last night on the day History shows, when it has an old timestamped id", async () => {
    const lived = "day-1779364800000";
    await createDay(testDb, aDay({ id: lived }));
    await createEvent(testDb, CHILD, anOpenBedtime({ dayId: lived, startTime: 20 * 60 }));
    await rollover();
    await createEvent(testDb, CHILD, anOpenBedtime());

    await rollover({ confirmedWakeTime: 6 * 60 + 30 });

    expect(await spans(lived)).toEqual([[20 * 60, 6 * 60 + 30 + 1440, "completed"]]);
    expect(await getDay(testDb, CHILD, YESTERDAY_ID)).toBeNull();
  });

  it("leaves tonight's bedtime alone when it was planned after the first try", async () => {
    await createDay(testDb, aDay());
    await rollover();
    await createEvent(
      testDb,
      CHILD,
      anOpenBedtime({
        startTime: 19 * 60,
        lifecycle: { state: "recorded", annotatedAt: 10 * 60 },
      }),
    );

    await rollover({ confirmedWakeTime: 6 * 60 + 30, nowMinutes: 6 * 60 + 42 });

    expect(await spans(TODAY_ID)).toEqual([[19 * 60, 7 * 60 + 1440, "recorded"]]);
    expect(await spans(YESTERDAY_ID)).toEqual([]);
  });

  it("leaves a bedtime open when the baby went back down after the confirmed wake", async () => {
    await createDay(testDb, aDay());
    await rollover();
    await createEvent(testDb, CHILD, anOpenBedtime({ startTime: 5 * 60 + 20 }));

    await rollover({ confirmedWakeTime: 5 * 60 });

    expect(await spans(TODAY_ID)).toEqual([[5 * 60 + 20, 7 * 60 + 1440, "recorded"]]);
  });

  it.each([
    ["has no doc", undefined],
    ["is only a planned stub", aDay({ status: "planned" })],
  ])("puts last night in history when yesterday %s", async (_name, yesterday) => {
    if (yesterday) await createDay(testDb, yesterday);
    await rollover();
    await createEvent(testDb, CHILD, anOpenBedtime());

    await rollover({ confirmedWakeTime: 6 * 60 + 30 });

    const history = await listArchivedDaysInRange(testDb, CHILD, {});
    expect(history.map((d) => d.date)).toEqual([YESTERDAY]);
    expect(await spans(history[0]!.id)).toEqual([[30 + 1440, 6 * 60 + 30 + 1440, "completed"]]);
  });

  it("leaves tonight's bedtime on today when the wake time is edited to after it", async () => {
    await createDay(testDb, aDay({ id: TODAY_ID, date: TODAY }));
    await createEvent(testDb, CHILD, anOpenBedtime({ startTime: 19 * 60 }));

    await editWakeTime(testDb, CHILD, TODAY_ID, 20 * 60);

    expect(await spans(TODAY_ID)).toHaveLength(1);
    expect(await getDay(testDb, CHILD, YESTERDAY_ID)).toBeNull();
  });

  it("promotes the plan when the wake confirm is itself the rollover", async () => {
    await createDay(testDb, aDay({ templateId: "tpl-weekday" }));
    await createEvent(testDb, CHILD, anOpenBedtime({ dayId: YESTERDAY_ID, startTime: 20 * 60 }));
    await saveTomorrowPlan(testDb, CHILD, aPlan({ startTemplateId: "tpl-saturday" }));

    await rollover({ confirmedWakeTime: 6 * 60 + 30, templateId: "tpl-weekday" });

    await expectOneToday();
    const today = await getDay(testDb, CHILD, TODAY_ID);
    expect(today?.wakeTime).toBe(6 * 60 + 30);
    expect(today?.templateId).toBe("tpl-saturday");
    expect(today?.ownerOverrides).toEqual({ nap_1: { slot: "parent1" } });
    expect(await listEvents(testDb, CHILD, TODAY_ID)).toHaveLength(1);
    expect((await getDay(testDb, CHILD, YESTERDAY_ID))?.status).toBe("archived");
    const [bedtime] = await listEvents(testDb, CHILD, YESTERDAY_ID);
    expect(bedtime?.endTime).toBe(6 * 60 + 30 + 1440);
  });

  it("carries the template and freezes the forecast when there is no plan", async () => {
    await createDay(testDb, aDay({ templateId: "tpl-weekday" }));
    const frozen: Event = {
      ...anExtra({ id: "recorded_bottle_t600", eventKey: "bottle_1", dayId: YESTERDAY_ID }),
      type: "bottle",
      startTime: 600,
    };
    const strayDay = { ...frozen, id: "recorded_bottle_t700", dayId: "day-other" };

    await rollover({
      confirmedWakeTime: 6 * 60 + 30,
      templateId: "tpl-weekday",
      freezeForecast: [frozen, strayDay],
    });

    expect((await getDay(testDb, CHILD, TODAY_ID))?.templateId).toBe("tpl-weekday");
    const closed = await listEvents(testDb, CHILD, YESTERDAY_ID);
    expect(closed.map((e) => e.id)).toEqual(["recorded_bottle_t600"]);
  });

  it("does not promote a draft", async () => {
    await createDay(testDb, aDay());
    await saveTomorrowPlan(testDb, CHILD, aPlan({ status: "draft" }));

    await rollover();

    const today = await getDay(testDb, CHILD, TODAY_ID);
    expect(today?.wakeTime).toBe(7 * 60);
    expect(today?.ownerOverrides).toBeUndefined();
    expect(await listEvents(testDb, CHILD, TODAY_ID)).toEqual([]);
  });

  it("keeps the confirmed wake time when two phones roll over at once", async () => {
    await createDay(testDb, aDay());
    await saveTomorrowPlan(testDb, CHILD, aPlan());

    await Promise.all([rollover({ confirmedWakeTime: 6 * 60 + 30 }), rollover(), rollover()]);

    await expectOneToday();
    expect((await getDay(testDb, CHILD, TODAY_ID))?.wakeTime).toBe(6 * 60 + 30);
    expect(await listEvents(testDb, CHILD, TODAY_ID)).toHaveLength(1);
  });

  it("closes a stale active day without replacing a today that is already open", async () => {
    await createDay(testDb, aDay());
    await createDay(
      testDb,
      aDay({
        id: TODAY_ID,
        date: TODAY,
        wakeTime: 6 * 60,
        ownerOverrides: { nap_2: { slot: "parent2" } },
      }),
    );

    await rollover();

    expect((await getDay(testDb, CHILD, YESTERDAY_ID))?.status).toBe("archived");
    const today = await getDay(testDb, CHILD, TODAY_ID);
    expect(today?.wakeTime).toBe(6 * 60);
    expect(today?.ownerOverrides).toEqual({ nap_2: { slot: "parent2" } });
  });

  it("writes nothing once a newer rollover has replaced it", async () => {
    await createDay(testDb, aDay());
    const controller = new AbortController();
    controller.abort();

    await expect(rollover({ signal: controller.signal })).rejects.toThrow(/superseded/);

    expect((await getDay(testDb, CHILD, YESTERDAY_ID))?.status).toBe("active");
    expect(await getDay(testDb, CHILD, TODAY_ID)).toBeNull();
  });
});

describe("history of days the old wake confirm doubled", () => {
  it("shows the newest of two timestamped days, whatever their id shape", async () => {
    const newest = "day-1779364800000";
    await createDay(testDb, aDay({ id: `day-${YESTERDAY}-1779300000000`, status: "archived" }));
    await createDay(testDb, aDay({ id: newest, status: "archived" }));

    const days = await listArchivedDaysInRange(testDb, CHILD, {});

    expect(days.map((d) => d.id)).toEqual([newest]);
  });

  it("shows the day that was lived, not the stub archived that morning", async () => {
    const lived = "day-1779364800000";
    await createDay(testDb, aDay({ status: "archived", wakeTime: 7 * 60 }));
    await createDay(testDb, aDay({ id: lived, status: "archived", wakeTime: 6 * 60 }));

    const days = await listArchivedDaysInRange(testDb, CHILD, {});

    expect(days.map((d) => d.id)).toEqual([lived]);
  });
});
