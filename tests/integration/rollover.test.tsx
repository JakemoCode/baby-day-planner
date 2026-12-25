// @vitest-environment jsdom
/**
 * Day rollover end to end: the real hooks and repositories against the emulator. Only the db singleton is swapped.
 */

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { RulesTestEnvironment } from "@firebase/rules-unit-testing";
import type * as FirestoreSdk from "firebase/firestore";
import {
  collection,
  doc,
  getDocs,
  updateDoc,
  type Firestore,
  type QuerySnapshot,
} from "firebase/firestore";
import { ALLOWED_USER, seedAllowedUser, seedEvent, startTestEnv } from "./firestore-test-utils";
import { clearHistoryCache, loadHistory } from "../../src/v3/lib/history/loadHistory";
import { dayPath, daysCollectionPath, eventsCollectionPath } from "../../src/lib/firestore/paths";
import { RETRY_DELAYS_MS, useReconcileActiveDay } from "../../src/v3/hooks/useReconcileActiveDay";
import { useDayPageState } from "../../src/v3/hooks/useDayPageState";
import { aSettings } from "../../src/v3/__tests__/factories";
import {
  createDay,
  deterministicDayId,
  editWakeTime,
  getDay,
  getOrCreatePlannedDay,
  listArchivedDaysInRange,
  promoteFromPlan,
  rolloverToToday,
  startNewDay,
} from "../../src/v3/repositories/days";
import { createEventOnCalendarDay } from "../../src/v3/repositories/eventRouting";
import { listEvents } from "../../src/v3/repositories/events";
import { saveSettings } from "../../src/v3/repositories/settings";
import { saveTomorrowPlan } from "../../src/v3/repositories/tomorrowPlans";
import { addDays } from "../../src/v3/lib/history/series";
import { NO_OWNER, type Day, type Event, type TomorrowPlan } from "../../src/v3/schemas";
import { currentLocalDate } from "../../src/v3/ui/time";
import { TEST_CHILD } from "../../src/test-utils";

let testDb: Firestore;
const getIdToken = vi.hoisted(() => vi.fn(async () => "token"));

vi.mock("@/lib/firebase/client", () => ({
  get db() {
    return testDb;
  },
  auth: { currentUser: { getIdToken } },
}));

/** Runs once, just before the next transaction. */
let beforeTransaction: (() => Promise<unknown>) | undefined;

/** Answer the next `getDocs` calls in order, as the SDK's cache does while offline. */
let cached: QuerySnapshot[] = [];

vi.mock("firebase/firestore", async (importActual) => {
  const sdk = await importActual<typeof FirestoreSdk>();
  return {
    ...sdk,
    runTransaction: async (...args: Parameters<typeof sdk.runTransaction>) => {
      const race = beforeTransaction;
      beforeTransaction = undefined;
      await race?.();
      return sdk.runTransaction(...args);
    },
    getDocs: (...args: Parameters<typeof sdk.getDocs>) => {
      const old = cached.shift();
      return old ? Promise.resolve(old) : sdk.getDocs(...args);
    },
  };
});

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

const aBedtime = (overrides: Partial<Event> = {}): Event => ({
  id: "recorded_bedtime",
  dayId: YESTERDAY_ID,
  eventKey: "bedtime",
  type: "bedtime",
  kind: "block",
  label: "Bedtime",
  startTime: 20 * 60,
  endTime: 7 * 60 + 1440,
  hasPutdown: false,
  owner: NO_OWNER,
  lifecycle: { state: "recorded", annotatedAt: 20 * 60 },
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

describe("rolling over to today (emulator-backed)", () => {
  const rollover = (overrides: Partial<Parameters<typeof rolloverToToday>[2]> = {}) =>
    rolloverToToday(testDb, CHILD, { today: TODAY, defaultWakeTime: 7 * 60, ...overrides });

  /** `[start, end, state]` of every event on a day. */
  const spans = async (dayId: string) =>
    (await listEvents(testDb, CHILD, dayId)).map((e) => [
      e.startTime,
      e.endTime,
      e.lifecycle.state,
    ]);

  it("opens today from the confirmed plan and ends last night at its wake time", async () => {
    await createDay(testDb, aDay());
    await seedEvent(testDb, CHILD, aBedtime());
    await saveTomorrowPlan(testDb, CHILD, aPlan({ startTemplateId: "tpl-saturday" }));

    await rollover();

    expect(await getDay(testDb, CHILD, TODAY_ID)).toMatchObject({
      status: "active",
      wakeTime: 7 * 60 + 15,
      templateId: "tpl-saturday",
      ownerOverrides: { nap_1: { slot: "parent1" } },
    });
    const events = await listEvents(testDb, CHILD, TODAY_ID);
    expect(events.map((e) => e.label)).toEqual(["Pediatrician"]);
    expect((await getDay(testDb, CHILD, YESTERDAY_ID))?.status).toBe("archived");
    expect(await spans(YESTERDAY_ID)).toEqual([[20 * 60, 7 * 60 + 15 + 1440, "completed"]]);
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

  it("opens today once when phones roll over together", async () => {
    await createDay(testDb, aDay());
    await saveTomorrowPlan(testDb, CHILD, aPlan());

    await Promise.all([rollover(), rollover(), rollover()]);

    expect((await getDay(testDb, CHILD, TODAY_ID))?.status).toBe("active");
    expect(await listArchivedDaysInRange(testDb, CHILD, { from: TODAY })).toEqual([]);
    expect(await listEvents(testDb, CHILD, TODAY_ID)).toHaveLength(1);
  });

  it.each([
    ["a stale day is still open beside it", undefined],
    ["this phone's cache still has yesterday open", "archived"],
  ] as const)("keeps an open today, with its wake time, when %s", async (_name, onServer) => {
    await createDay(testDb, aDay());
    const seen = await getDocs(collection(testDb, daysCollectionPath(CHILD)));
    if (onServer) await createDay(testDb, aDay({ status: onServer }));
    const today = aDay({
      id: TODAY_ID,
      date: TODAY,
      wakeTime: 6 * 60 + 42,
      ownerOverrides: { nap_2: { slot: "parent2" } },
    });
    await createDay(testDb, today);
    if (onServer) cached = [seen];

    await rollover();

    cached = [];
    expect(await getDay(testDb, CHILD, TODAY_ID)).toMatchObject(today);
    expect((await getDay(testDb, CHILD, YESTERDAY_ID))?.status).toBe("archived");
  });

  it("keeps today when the old wake confirm opened it under a timestamped id", async () => {
    const lived = "day-1779364800000";
    await createDay(testDb, aDay({ id: TODAY_ID, date: TODAY, status: "archived" }));
    await createDay(testDb, aDay({ id: lived, date: TODAY }));
    await createDay(testDb, aDay({ status: "planned" }));

    await rollover();

    expect((await getDay(testDb, CHILD, lived))?.status).toBe("active");
    expect((await getDay(testDb, CHILD, TODAY_ID))?.status).toBe("archived");
  });

  it("opens no second today when a phone on the old version just opened one", async () => {
    await createDay(testDb, aDay());
    const seen = await getDocs(collection(testDb, daysCollectionPath(CHILD)));
    await createDay(testDb, aDay({ status: "archived" }));
    await createDay(testDb, aDay({ id: "day-1779364800000", date: TODAY }));
    cached = [seen];

    await expect(rollover()).rejects.toThrow(/retry/);
    await rollover();

    expect(await getDay(testDb, CHILD, TODAY_ID)).toBeNull();
  });

  it("does not blank a today that another phone closes meanwhile", async () => {
    await createDay(testDb, aDay({ status: "planned" }));
    await createDay(testDb, aDay({ id: TODAY_ID, date: TODAY, wakeTime: 6 * 60 + 42 }));
    beforeTransaction = () =>
      startNewDay(testDb, CHILD, { newDate: addDays(TODAY, 1), newWakeTime: 7 * 60 });

    await expect(rollover()).rejects.toThrow(/retry/);

    expect(await getDay(testDb, CHILD, TODAY_ID)).toMatchObject({
      status: "archived",
      wakeTime: 6 * 60 + 42,
    });
  });

  it("opens today from its plan after a phone with a fast clock opened it early", async () => {
    const twoDaysAgo = addDays(TODAY, -2);
    await rollover();
    await rollover({ today: twoDaysAgo });
    expect((await getDay(testDb, CHILD, TODAY_ID))?.status).toBe("archived");
    await saveTomorrowPlan(testDb, CHILD, aPlan());

    await rollover();

    expect(await getDay(testDb, CHILD, TODAY_ID)).toMatchObject({
      status: "active",
      wakeTime: 7 * 60 + 15,
      ownerOverrides: { nap_1: { slot: "parent1" } },
    });
    expect((await listEvents(testDb, CHILD, TODAY_ID)).map((e) => e.label)).toEqual([
      "Pediatrician",
    ]);
  });

  it("keeps a plan extra the family moved when today is closed and opened again", async () => {
    await saveTomorrowPlan(testDb, CHILD, aPlan());
    await rollover();
    const [extra] = await listEvents(testDb, CHILD, TODAY_ID);
    await seedEvent(testDb, CHILD, { ...extra!, startTime: 15 * 60 });
    await rollover({ today: addDays(TODAY, -2) });

    await rollover();

    const events = await listEvents(testDb, CHILD, TODAY_ID);
    expect(events.map((e) => [e.label, e.startTime])).toEqual([["Pediatrician", 15 * 60]]);
  });

  it("ends a bedtime the other phone logs while this one rolls over", async () => {
    await createDay(testDb, aDay());
    beforeTransaction = () => seedEvent(testDb, CHILD, aBedtime());

    await rollover();

    expect(await spans(YESTERDAY_ID)).toEqual([[20 * 60, 7 * 60 + 1440, "completed"]]);
  });

  it("archives a stale day left open beside a day ahead of this phone", async () => {
    const tomorrow = addDays(TODAY, 1);
    const tomorrowId = deterministicDayId(CHILD, tomorrow);
    await createDay(testDb, aDay());
    await createDay(testDb, aDay({ id: tomorrowId, date: tomorrow }));

    await rollover();

    expect((await getDay(testDb, CHILD, YESTERDAY_ID))?.status).toBe("archived");
    expect((await getDay(testDb, CHILD, tomorrowId))?.status).toBe("active");
    expect(await getDay(testDb, CHILD, TODAY_ID)).toBeNull();
  });

  it("leaves the open day alone when this phone's date is a day behind", async () => {
    await createDay(testDb, aDay({ status: "archived", wakeTime: 6 * 60 }));
    await createDay(testDb, aDay({ id: TODAY_ID, date: TODAY }));

    await rollover({ today: YESTERDAY });

    expect((await getDay(testDb, CHILD, TODAY_ID))?.status).toBe("active");
    expect(await getDay(testDb, CHILD, YESTERDAY_ID)).toMatchObject({
      status: "archived",
      wakeTime: 6 * 60,
    });
  });

  it("puts a yesterday that was only ever planned in History, with its night ended", async () => {
    const older = addDays(TODAY, -2);
    await createDay(testDb, aDay({ id: deterministicDayId(CHILD, older), date: older }));
    await createDay(testDb, aDay({ status: "planned" }));
    await seedEvent(testDb, CHILD, aBedtime());

    await rollover();

    const history = await listArchivedDaysInRange(testDb, CHILD, {});
    expect(history.map((d) => d.date)).toEqual([YESTERDAY, older]);
    expect(await spans(YESTERDAY_ID)).toEqual([[20 * 60, 7 * 60 + 1440, "completed"]]);
  });

  it("leaves a bedtime planned on today alone", async () => {
    await createDay(testDb, aDay());
    await createDay(testDb, aDay({ id: TODAY_ID, date: TODAY, status: "planned" }));
    await seedEvent(testDb, CHILD, aBedtime({ dayId: TODAY_ID, startTime: 19 * 60 }));

    await rollover();

    expect(await spans(TODAY_ID)).toEqual([[19 * 60, 7 * 60 + 1440, "recorded"]]);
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

const aNap = (overrides: Partial<Event>): Event => ({
  ...anExtra(),
  id: "recorded_nap_1",
  eventKey: "nap_1",
  type: "nap",
  kind: "block",
  label: "Nap 1",
  startTime: 9 * 60,
  endTime: 10 * 60,
  lifecycle: { state: "completed", committedAt: 10 * 60 },
  ...overrides,
});

describe("the closing day's forecast bottles (DOMAIN.md §2)", () => {
  const rollover = () => rolloverToToday(testDb, CHILD, { today: TODAY, defaultWakeTime: 7 * 60 });
  const aBottle = (startTime: number, overrides: Partial<Event> = {}): Event => ({
    id: `recorded_bottle_t${startTime}`,
    dayId: YESTERDAY_ID,
    eventKey: "bottle_1",
    type: "bottle",
    kind: "instant",
    label: "Bottle",
    startTime,
    amountOz: 4,
    hasPutdown: false,
    owner: NO_OWNER,
    lifecycle: { state: "completed", committedAt: startTime },
    ...overrides,
  });
  const bottles = async () =>
    (await listEvents(testDb, CHILD, YESTERDAY_ID))
      .filter((e) => e.type === "bottle")
      .map((e) => [e.id, e.startTime, e.amountOz]);

  beforeEach(async () => {
    clearHistoryCache();
    // Wakes at 7:00, so the forecast is 7:10, 10:10, 13:15 and 16:30, 5 oz each.
    await saveSettings(testDb, CHILD, aSettings({ childId: CHILD }));
  });

  it("counts them in History beside the logged ones, once", async () => {
    await createDay(testDb, aDay());
    await seedEvent(testDb, CHILD, aBottle(430));
    await seedEvent(testDb, CHILD, aBottle(610));

    await Promise.all([rollover(), rollover()]);
    await rollover();

    const history = await loadHistory(testDb, CHILD, "7", TODAY);
    expect(history?.summaries).toMatchObject([
      { date: YESTERDAY, bottleCount: 4, bottleOz: 4 + 4 + 5 + 5 },
    ]);
  });

  // The rules refuse a start time that is not a whole minute, and with it the whole rollover.
  it("opens today and saves whole minutes when the bottle interval has a half", async () => {
    await saveSettings(
      testDb,
      CHILD,
      aSettings({ childId: CHILD, defaultBottleIntervalMinutes: 187.5, bottleIntervalRules: [] }),
    );
    await createDay(testDb, aDay());

    await rollover();

    expect((await getDay(testDb, CHILD, TODAY_ID))?.status).toBe("active");
    expect((await bottles())[1]).toEqual(["recorded_bottle_t618", 618, 5]);
  });

  it("keeps a logged bottle that was moved off its forecast time", async () => {
    await createDay(testDb, aDay());
    await seedEvent(testDb, CHILD, aBottle(430));
    await seedEvent(testDb, CHILD, aBottle(610, { startTime: 640, realizedForecast: false }));

    await rollover();

    expect(await bottles()).toContainEqual(["recorded_bottle_t610", 640, 4]);
  });

  it("reads the day from the server when this phone missed a bottle", async () => {
    await createDay(testDb, aDay());
    const oldDays = await getDocs(collection(testDb, daysCollectionPath(CHILD)));
    const oldEvents = await getDocs(collection(testDb, eventsCollectionPath(CHILD, YESTERDAY_ID)));
    await seedEvent(testDb, CHILD, aBottle(500, { id: "bottle_1", realizedForecast: true }));
    cached = [oldDays, oldEvents];

    await rollover();

    cached = [];
    const times = (await bottles()).map(([, start]) => start);
    expect(times).toContain(500);
    expect(times).not.toContain(430);
    expect(times.length).toBeGreaterThan(1);
  });

  it("saves none on a day that was only ever planned", async () => {
    await createDay(testDb, aDay({ status: "planned" }));

    await rollover();

    expect((await getDay(testDb, CHILD, YESTERDAY_ID))?.status).toBe("archived");
    expect(await bottles()).toEqual([]);
  });
});

it.each([
  ["just after it opened", 0],
  ["later in the day", RETRY_DELAYS_MS[0]! + 200],
])("opens today again when a phone with an old date takes it back %s", async (_name, wait) => {
  await saveSettings(testDb, CHILD, aSettings({ childId: CHILD }));
  const { result } = renderHook(() => useDayPageState(testDb, CHILD));
  await waitFor(() => expect(result.current.day?.id).toBe(TODAY_ID));
  await act(() => new Promise((resolve) => setTimeout(resolve, wait)));

  await act(() =>
    rolloverToToday(testDb, CHILD, { today: addDays(TODAY, -2), defaultWakeTime: 7 * 60 }),
  );

  await waitFor(
    async () => {
      expect((await getDay(testDb, CHILD, TODAY_ID))?.status).toBe("active");
      expect(result.current.day?.id).toBe(TODAY_ID);
    },
    { timeout: 4_000 },
  );
});

it("opens today again when a write from an old phone turns it back to planned", async () => {
  await saveSettings(testDb, CHILD, aSettings({ childId: CHILD }));
  const { result } = renderHook(() => useDayPageState(testDb, CHILD));
  await waitFor(() => expect(result.current.day?.id).toBe(TODAY_ID));
  await act(() => new Promise((resolve) => setTimeout(resolve, RETRY_DELAYS_MS[0]! + 200)));

  await act(() => updateDoc(doc(testDb, dayPath(CHILD, TODAY_ID)), { status: "planned" }));

  await waitFor(
    async () => {
      expect((await getDay(testDb, CHILD, TODAY_ID))?.status).toBe("active");
      expect(result.current.day?.id).toBe(TODAY_ID);
    },
    { timeout: 4_000 },
  );
});

it("does not close a today that opened since this phone last looked", async () => {
  const before = await getDocs(collection(testDb, `children/${CHILD}/days`));
  await createDay(testDb, aDay({ id: TODAY_ID, date: TODAY, wakeTime: 6 * 60 }));
  cached = [before];

  await getOrCreatePlannedDay(testDb, CHILD, TODAY, 7 * 60);

  expect(await getDay(testDb, CHILD, TODAY_ID)).toMatchObject({ status: "active", wakeTime: 360 });
});

it("keeps an event saved just after midnight when today cannot be created yet", async () => {
  const offline = Object.assign(new Error("offline"), { code: "auth/network-request-failed" });
  getIdToken.mockRejectedValueOnce(offline).mockRejectedValueOnce(offline);

  await createEventOnCalendarDay(testDb, CHILD, aNap({}), TODAY, 7 * 60).catch(() => {});

  expect((await listEvents(testDb, CHILD, TODAY_ID)).map((e) => e.label)).toEqual(["Nap 1"]);
  expect(await getDay(testDb, CHILD, TODAY_ID)).toBeNull();
});

it("saves a new event to today when a phone with a fast clock opens a later day", async () => {
  await saveSettings(testDb, CHILD, aSettings({ childId: CHILD }));
  const { result } = renderHook(() => useDayPageState(testDb, CHILD));
  await waitFor(() => expect(result.current.day?.id).toBe(TODAY_ID));
  const later = addDays(TODAY, 2);
  await act(() => rolloverToToday(testDb, CHILD, { today: later, defaultWakeTime: 7 * 60 }));
  await waitFor(() => expect(result.current.day?.date).toBe(later));

  const nap = aNap({ dayId: result.current.day!.id });
  act(() => result.current.openCreate(nap));
  await act(() => result.current.onSave(nap));

  const naps = (await listEvents(testDb, CHILD, TODAY_ID)).filter((e) => e.type === "nap");
  expect(naps.map((e) => e.label)).toEqual(["Nap 1"]);
});

it("looks again when the day went stale while a rollover was running", async () => {
  await createDay(testDb, aDay());
  const hook = renderHook(
    ({ stale }: { stale: boolean }) => useReconcileActiveDay(CHILD, TODAY, 7 * 60, stale),
    { initialProps: { stale: false } },
  );
  beforeTransaction = async () => hook.rerender({ stale: true });
  await waitFor(() => expect(hook.result.current.done).toBe(true));
  await rolloverToToday(testDb, CHILD, { today: addDays(TODAY, -2), defaultWakeTime: 7 * 60 });

  await waitFor(
    async () => expect((await getDay(testDb, CHILD, TODAY_ID))?.status).toBe("active"),
    { timeout: 4_000 },
  );
});

it("rejects a wake edit when the token refresh fails, and changes nothing", async () => {
  await createDay(testDb, aDay({ id: TODAY_ID, date: TODAY }));
  getIdToken.mockRejectedValueOnce(new Error("auth/network-request-failed"));

  await expect(editWakeTime(testDb, CHILD, TODAY_ID, 6 * 60)).rejects.toThrow(/auth/);

  expect((await getDay(testDb, CHILD, TODAY_ID))?.wakeTime).toBe(7 * 60);
});

it("keeps a pump logged before the baby woke when the wake time is then edited", async () => {
  await saveSettings(testDb, CHILD, aSettings({ childId: CHILD }));
  await createDay(testDb, aDay());
  await seedEvent(testDb, CHILD, aBedtime());
  const { result } = renderHook(() => useDayPageState(testDb, CHILD));
  await waitFor(() => expect(result.current.day?.id).toBe(TODAY_ID));

  const pump: Event = {
    ...anExtra({ id: "pump-655", eventKey: "pump-655", dayId: TODAY_ID }),
    type: "pump",
    kind: "block",
    label: "Pump",
    startTime: 6 * 60 + 55,
    endTime: 7 * 60 + 15,
    lifecycle: { state: "completed", committedAt: 6 * 60 + 55 },
  };
  act(() => result.current.openCreate(pump));
  await act(() => result.current.onSave(pump));
  await editWakeTime(testDb, CHILD, TODAY_ID, 7 * 60 + 40);

  expect((await getDay(testDb, CHILD, TODAY_ID))?.wakeTime).toBe(7 * 60 + 40);
  const logged = (await listEvents(testDb, CHILD, TODAY_ID)).filter((e) => e.type === "pump");
  expect(logged.map((e) => [e.id, e.startTime, e.endTime])).toEqual([["pump-655", 415, 435]]);
  const night = (await listEvents(testDb, CHILD, YESTERDAY_ID)).find((e) => e.type === "bedtime");
  expect(night?.endTime).toBe(7 * 60 + 40 + 1440);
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
