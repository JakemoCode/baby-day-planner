// @vitest-environment node
/**
 * The one step every save to an open day goes through (BOTTLE_IDENTITY_SCOPE.md §4 and §6), on the
 * emulator. Two phones are two clients. Clock times: woke 7:00, so 7:10, 10:10, 13:10 and 16:10.
 */

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { RulesTestEnvironment } from "@firebase/rules-unit-testing";
import type * as FirestoreSdk from "firebase/firestore";
import type { Firestore, Transaction } from "firebase/firestore";
import { disableNetwork, enableNetwork } from "firebase/firestore";
import { ALLOWED_USER, seedAllowedUser, seedEvent, startTestEnv } from "./firestore-test-utils";
import { makeDefaultSettings } from "../../src/v3/firestore/settingsDefaults";
import { isEngineEmittedId } from "../../src/v3/lib/eventConventions";
import { projectDay } from "../../src/v3/engine/projectDay";
import {
  createDay,
  deterministicDayId,
  editWakeTime,
  getDay,
  suppressDaycareForDay,
  suppressDreamFeedForDay,
  suppressNapForDay,
  suppressRecurringForDay,
} from "../../src/v3/repositories/days";
import { createEventOnCalendarDay } from "../../src/v3/repositories/eventRouting";
import {
  deleteEvent,
  listEvents,
  reconcileDuplicateEventDocs,
  saveEvent,
  watchEvents,
} from "../../src/v3/repositories/events";
import { getSettings, saveSettings, watchSettings } from "../../src/v3/repositories/settings";
import { NO_OWNER, type Day, type Event } from "../../src/v3/schemas";

vi.mock("@/lib/firebase/client", () => ({ db: {}, auth: { currentUser: null } }));

/** Runs once, after a save has worked out what to write and before it commits. */
let beforeCommit: (() => Promise<unknown>) | undefined;
/** Runs once, just after a save has read the day's events. */
let afterEventsRead: (() => Promise<unknown>) | undefined;
let attempts = 0;
const stops: (() => void)[] = [];

vi.mock("firebase/firestore", async (importActual) => {
  const sdk = await importActual<typeof FirestoreSdk>();
  return {
    ...sdk,
    getDocsFromServer: async (...args: Parameters<typeof sdk.getDocsFromServer>) => {
      const read = await sdk.getDocsFromServer(...args);
      const race = afterEventsRead;
      afterEventsRead = undefined;
      await race?.();
      return read;
    },
    runTransaction: (db: Firestore, update: (tx: Transaction) => Promise<unknown>) =>
      sdk.runTransaction(db, async (tx) => {
        attempts++;
        const result = await update(tx);
        const race = beforeCommit;
        beforeCommit = undefined;
        await race?.();
        return result;
      }),
  };
});

const CHILD = "child-1";
const DATE = "2026-05-08";
const DAY = deterministicDayId(CHILD, DATE);
const at = (h: number, m = 0) => h * 60 + m;
const clock = (t: number) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
const setClock = (t: number) => vi.setSystemTime(new Date(2026, 4, 8, Math.floor(t / 60), t % 60));

let env: RulesTestEnvironment;
let db: Firestore;

const phone = () =>
  env
    .authenticatedContext(ALLOWED_USER.uid, { email: ALLOWED_USER.email })
    .firestore() as unknown as Firestore;

const aDay = (overrides: Partial<Day> = {}): Day => ({
  id: DAY,
  childId: CHILD,
  date: DATE,
  status: "active",
  wakeTime: at(7),
  suppressedRecurringIds: [],
  suppressedDaycareDay: false,
  suppressedNapKeys: [],
  ...overrides,
});

const plus = (t: number, id = `bottle_${t}`): Event => ({
  id,
  dayId: DAY,
  eventKey: id,
  type: "bottle",
  kind: "instant",
  label: "Bottle",
  startTime: t,
  amountOz: 5,
  hasPutdown: false,
  owner: NO_OWNER,
  lifecycle: { state: "completed", committedAt: t },
});

const aNap = (start: number, end: number, overrides: Partial<Event> = {}): Event => ({
  id: "recorded_nap_1",
  dayId: DAY,
  eventKey: "nap_1",
  type: "nap",
  kind: "block",
  label: "Nap 1",
  startTime: start,
  endTime: end,
  hasPutdown: false,
  owner: NO_OWNER,
  lifecycle: { state: "completed", committedAt: end },
  ...overrides,
});

const stored = async (t?: number) => {
  const bottles = (await listEvents(db, CHILD, DAY)).filter((e) => e.type === "bottle");
  return t === undefined
    ? bottles.map((e) => clock(e.startTime)).join(" ")
    : bottles.find((e) => e.startTime === t);
};
/** The day a phone would show now. */
const shown = async (from = db) => {
  const [day, settings, actuals] = await Promise.all([
    getDay(from, CHILD, DAY),
    getSettings(from, CHILD),
    listEvents(from, CHILD, DAY),
  ]);
  const nowMinutes = new Date().getHours() * 60 + new Date().getMinutes();
  return projectDay({ day: day!, settings: settings!, actuals, nowMinutes })
    .filter((e) => e.type === "bottle")
    .sort((a, b) => a.startTime - b.startTime);
};
const times = async (from = db) => (await shown(from)).map((e) => clock(e.startTime)).join(" ");
const bottleAt = async (t: number, from = db) =>
  (await shown(from)).find((e) => e.startTime === t)!;

beforeAll(async () => {
  env = await startTestEnv();
});
afterAll(async () => {
  await env.cleanup();
});
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  setClock(at(10, 30));
  beforeCommit = undefined;
  afterEventsRead = undefined;
  // The emulator can answer 500 while it is still dropping the last test's offline client.
  await vi.waitFor(() => env.clearFirestore());
  await seedAllowedUser(env, ALLOWED_USER.uid, [CHILD]);
  db = phone();
  await saveSettings(db, CHILD, makeDefaultSettings(CHILD));
  await createDay(db, aDay());
  attempts = 0;
});
afterEach(() => {
  for (const stop of stops.splice(0)) stop();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("every write that can move a bottle stores the passed ones first", () => {
  const settings = { ...makeDefaultSettings(CHILD), defaultBottleIntervalMinutes: 240 };
  it.each<[string, () => Promise<unknown>]>([
    ["a new event", () => saveEvent(db, CHILD, aNap(at(8, 30), at(9)))],
    [
      "an event on its calendar day",
      () => createEventOnCalendarDay(db, CHILD, aNap(at(8), at(9)), DATE, at(7)),
    ],
    ["a delete", () => deleteEvent(db, CHILD, DAY, "recorded_nap_4")],
    ["the wake time", () => editWakeTime(db, CHILD, DAY, at(7, 5))],
    ["a skipped nap", () => suppressNapForDay(db, CHILD, DAY, "nap_1")],
    ["a skipped daily event", () => suppressRecurringForDay(db, CHILD, DAY, "vitamin")],
    ["a skipped daycare day", () => suppressDaycareForDay(db, CHILD, DAY)],
    ["a skipped dream feed", () => suppressDreamFeedForDay(db, CHILD, DAY)],
    ["settings", () => saveSettings(db, CHILD, settings)],
    [
      "clearing out duplicate naps",
      async () => {
        await seedEvent(db, CHILD, aNap(at(8, 30), at(9)));
        await seedEvent(db, CHILD, aNap(at(8, 31), at(9), { id: "nap_1" }));
        const { deleted } = await reconcileDuplicateEventDocs(db, CHILD, DAY);
        expect(deleted).toHaveLength(1);
      },
    ],
  ])("%s", async (_name, write) => {
    await write();
    expect(await stored()).toBe("7:10 10:10");
    expect(await getDay(db, CHILD, DAY)).toMatchObject({
      pastFixedUntil: at(10, 30),
      saveCount: 1,
    });
  });

  it("an edit of a passed forecast", async () => {
    const source = await bottleAt(at(10, 10));
    expect(isEngineEmittedId(source.id)).toBe(true);
    await saveEvent(db, CHILD, { ...plus(at(9, 50)), id: "recorded_bottle_t610_a" }, source);
    expect(await stored()).toBe("7:10 9:50");
    expect(await stored(at(9, 50))).not.toHaveProperty("passedForecast");
  });

  it("nothing at all is stored for a day that is still ahead", async () => {
    vi.setSystemTime(new Date(2026, 4, 7, 23, 0));
    await saveEvent(db, CHILD, aNap(at(8), at(9)));
    expect(await stored()).toBe("");
  });
});

it("every field the step stores is there when the day is read again", async () => {
  setClock(at(8));
  await editWakeTime(db, CHILD, DAY, at(7, 45));
  expect(await stored(at(7, 10))).toMatchObject({ passedForecast: true, reforecast: true });
  setClock(at(8, 5));
  const next = await bottleAt(at(8, 10));
  await saveEvent(db, CHILD, { ...plus(at(9)), id: "recorded_bottle_t490_a" }, next);
  expect(await stored(at(9))).toMatchObject({ movedFrom: at(8, 10) });
  setClock(at(9, 5));
  await deleteEvent(db, CHILD, DAY, "recorded_bottle_t490_a");
  const day = (await getDay(db, CHILD, DAY))!;
  expect(day).toMatchObject({ pastFixedUntil: at(9, 5), forecastDeletedAt: at(9), saveCount: 3 });
  expect(day.nextBottleAt).toBeGreaterThan(at(9, 5));
});

it("the next bottle's time is erased when no bottle is ahead", async () => {
  await saveEvent(db, CHILD, aNap(at(8, 30), at(9)));
  expect((await getDay(db, CHILD, DAY))!.nextBottleAt).toBeDefined();
  const { nextBottleAt: _none, ...day } = (await getDay(db, CHILD, DAY))!;
  vi.setSystemTime(new Date(2026, 4, 9, 6, 0));
  await saveEvent(db, CHILD, aNap(at(8, 30), at(9, 5)));
  expect(await getDay(db, CHILD, DAY)).toEqual({
    ...day,
    pastFixedUntil: at(23, 59),
    saveCount: 2,
  });
});

describe("two phones", () => {
  it("both save at the same moment: neither undoes the other", async () => {
    const other = phone();
    await Promise.all([
      saveEvent(db, CHILD, plus(at(9))),
      saveEvent(other, CHILD, plus(at(9, 30))),
    ]);
    expect(await stored()).toBe("7:10 9:00 9:30 10:10");
    expect((await getDay(db, CHILD, DAY))!.saveCount).toBe(2);
  });

  it("the other phone deletes the 10:10 while this one is saving: it stays deleted", async () => {
    const other = phone();
    beforeCommit = () => deleteEvent(other, CHILD, DAY, "recorded_bottle_t610");
    await saveEvent(db, CHILD, plus(at(9)));
    expect(attempts).toBe(3);
    expect(await stored()).toBe("7:10 9:00");
    setClock(at(11, 50));
    await saveEvent(db, CHILD, aNap(at(11), at(11, 30)));
    expect(await stored()).toBe("7:10 9:00");
  });

  it("the other phone deletes the 9:00 just after this one read it to edit it: refused", async () => {
    const nine = plus(at(9));
    await saveEvent(db, CHILD, nine);
    afterEventsRead = () => deleteEvent(phone(), CHILD, DAY, nine.id);
    await expect(saveEvent(db, CHILD, { ...nine, amountOz: 3 }, nine)).rejects.toThrow(
      "This bottle was deleted",
    );
    expect(await stored()).toBe("7:10 10:10");
  });

  it("uses the server's events, not a list this phone holds from before", async () => {
    const other = phone();
    stops.push(watchEvents(db, CHILD, DAY, () => {}));
    await saveEvent(db, CHILD, plus(at(9)));
    await disableNetwork(db);
    await deleteEvent(other, CHILD, DAY, "recorded_bottle_t610");
    await enableNetwork(db);
    await saveEvent(db, CHILD, plus(at(9, 30)));
    expect(await stored()).toBe("7:10 9:00 9:30");
  });

  it.each([
    ["a passed forecast", undefined],
    ["a logged bottle", plus(at(9))],
  ])("edits %s the other one deleted: refused, and nothing is written", async (_name, logged) => {
    const other = phone();
    if (logged) await saveEvent(db, CHILD, logged);
    const source = logged ?? (await bottleAt(at(10, 10)));
    await deleteEvent(other, CHILD, DAY, logged ? logged.id : "recorded_bottle_t610");
    const before = [await listEvents(db, CHILD, DAY), await getDay(db, CHILD, DAY)];
    const edited = { ...plus(at(9, 20)), id: source.id.replace("proj_", "recorded_") };
    await expect(saveEvent(db, CHILD, edited, source)).rejects.toThrow("This bottle was deleted");
    expect([await listEvents(db, CHILD, DAY), await getDay(db, CHILD, DAY)]).toEqual(before);
  });

  it("edits a nap the other one deleted: refused, as before this step", async () => {
    const nap = aNap(at(8, 30), at(9));
    await saveEvent(db, CHILD, nap);
    await deleteEvent(phone(), CHILD, DAY, nap.id);
    await expect(saveEvent(db, CHILD, { ...nap, endTime: at(9, 10) }, nap)).rejects.toThrow(
      "This nap was deleted",
    );
  });

  it("both edit the same passed forecast: one bottle, not two", async () => {
    const other = phone();
    const source = await bottleAt(at(10, 10));
    await saveEvent(db, CHILD, { ...plus(at(10)), id: "recorded_bottle_t610_a" }, source);
    await saveEvent(other, CHILD, { ...plus(at(10, 5)), id: "recorded_bottle_t610_b" }, source);
    expect(await stored()).toBe("7:10 10:05");
  });
});

describe("no connection (row 10)", () => {
  const offline = async () => {
    vi.stubGlobal("navigator", { onLine: false });
    await disableNetwork(db);
  };
  /** Long enough for every save made so far to have been handed to the SDK. */
  const queued = () => new Promise((r) => setTimeout(r, 100));
  const online = async () => {
    vi.unstubAllGlobals();
    await enableNetwork(db);
  };
  /** A phone keeps the day in its cache by watching it. */
  const watching = async () => {
    await getDay(db, CHILD, DAY);
    await new Promise<void>((heard) => stops.push(watchEvents(db, CHILD, DAY, () => heard())));
    await new Promise<void>((heard) => stops.push(watchSettings(db, CHILD, (s) => s && heard())));
  };

  it("editing a passed forecast that has no doc is refused", async () => {
    const source = await bottleAt(at(10, 10));
    await watching();
    await offline();
    const edited = { ...plus(at(10)), id: "recorded_bottle_t610_a" };
    await expect(saveEvent(db, CHILD, edited, source)).rejects.toThrow("No connection, try again");
    await online();
    expect(await stored()).toBe("");
  });

  it("the same edit just after midnight, on last night's day, is refused too", async () => {
    const source = await bottleAt(at(10, 10));
    await watching();
    await offline();
    vi.setSystemTime(new Date(2026, 4, 9, 0, 0, 20));
    const edited = { ...plus(at(10)), id: "recorded_bottle_t610_a" };
    await expect(saveEvent(db, CHILD, edited, source)).rejects.toThrow("No connection, try again");
    await online();
    expect(await stored()).toBe("");
  });

  it.each([
    ["logged", "bottle_540"],
    ["passed, with no doc", "recorded_bottle_t610"],
  ])("deleting a bottle is refused: %s", async (_name, id) => {
    await seedEvent(db, CHILD, plus(at(9)));
    await watching();
    await offline();
    await expect(deleteEvent(db, CHILD, DAY, id)).rejects.toThrow("No connection, try again");
    await online();
    expect(await stored()).toBe("9:00");
  });

  it("the wake time is refused", async () => {
    await watching();
    await offline();
    await expect(editWakeTime(db, CHILD, DAY, at(7, 5))).rejects.toThrow();
    await online();
    expect((await getDay(db, CHILD, DAY))!.wakeTime).toBe(at(7));
  });

  it("a new bottle, an edit, a nap, a delete of a nap, a skip and settings are sent later", async () => {
    const logged = { ...plus(at(9)), passedForecast: true };
    await seedEvent(db, CHILD, logged);
    await seedEvent(db, CHILD, aNap(at(7, 50), at(8), { id: "recorded_nap_5", eventKey: "nap_5" }));
    await watching();
    await offline();
    const settings = { ...makeDefaultSettings(CHILD), defaultBottleIntervalMinutes: 240 };
    const sent = [
      saveEvent(db, CHILD, plus(at(9, 30))),
      saveEvent(db, CHILD, { ...plus(at(9, 5)), id: logged.id }, logged),
      saveEvent(db, CHILD, aNap(at(8, 30), at(8, 50))),
      deleteEvent(db, CHILD, DAY, "recorded_nap_5"),
      suppressNapForDay(db, CHILD, DAY, "nap_2"),
      saveSettings(db, CHILD, settings),
    ];
    await queued();
    await online();
    await Promise.all(sent);
    expect(await stored()).toBe("9:05 9:30");
    expect(await stored(at(9, 5))).not.toHaveProperty("passedForecast");
    expect((await listEvents(db, CHILD, DAY)).filter((e) => e.type === "nap")).toHaveLength(1);
    expect((await getSettings(db, CHILD))!.defaultBottleIntervalMinutes).toBe(240);
    // Five of the six are on the day, and raise its counter, so the other phone's save starts over.
    expect(await getDay(db, CHILD, DAY)).toMatchObject({
      saveCount: 5,
      suppressedNapKeys: ["nap_2"],
    });
  });

  it("an edit sent later cannot bring back a bottle the other phone deleted", async () => {
    const logged = plus(at(9));
    await seedEvent(db, CHILD, logged);
    await watching();
    await offline();
    const sent = saveEvent(db, CHILD, { ...logged, startTime: at(9, 5) }, logged);
    const refused = expect(sent).rejects.toThrow();
    await queued();
    vi.unstubAllGlobals();
    await deleteEvent(phone(), CHILD, DAY, logged.id);
    await enableNetwork(db);
    await refused;
    expect(await stored()).toBe("7:10");
  });

  it.each(["online", "offline"])(
    "a setting saved %s from an old screen leaves the other phone's change alone",
    async (connection) => {
      const screen = (await getSettings(db, CHILD))!;
      await saveSettings(phone(), CHILD, { ...screen, defaultBottleIntervalMinutes: 150 }, screen);
      if (connection === "offline") await offline();
      const saved = saveSettings(db, CHILD, { ...screen, defaultBottleAmountOz: 6 }, screen);
      if (connection === "offline") {
        await queued();
        await online();
      }
      await saved;
      expect(await getSettings(phone(), CHILD)).toMatchObject({
        defaultBottleIntervalMinutes: 150,
        defaultBottleAmountOz: 6,
      });
    },
  );

  it("a save made offline and one made after it land in that order", async () => {
    await watching();
    await offline();
    const with4 = { ...makeDefaultSettings(CHILD), defaultBottleAmountOz: 4 };
    // Enough of them that they are still going out when the next save starts.
    const typed = Array.from({ length: 60 }, () => saveSettings(db, CHILD, with4));
    await queued();
    await online();
    await saveSettings(db, CHILD, { ...with4, defaultBottleAmountOz: 6 });
    await Promise.all(typed);
    expect((await getSettings(db, CHILD))!.defaultBottleAmountOz).toBe(6);
  });
});

it("saves made one after another land in that order", async () => {
  const typed = [2, 21, 210].map((defaultBottleIntervalMinutes) =>
    saveSettings(db, CHILD, { ...makeDefaultSettings(CHILD), defaultBottleIntervalMinutes }),
  );
  await Promise.all(typed);
  expect((await getSettings(db, CHILD))!.defaultBottleIntervalMinutes).toBe(210);
});

describe("Jake's test on the database (section 8)", () => {
  it("+ 10:00 beside the 10:10, which is deleted: it never comes back", async () => {
    await saveEvent(db, CHILD, plus(at(10)));
    expect(await times()).toContain("7:10 10:00 10:10");
    await deleteEvent(phone(), CHILD, DAY, "recorded_bottle_t610");
    const only = "7:10 10:00";
    expect((await times()).startsWith(`${only} 13:00`)).toBe(true);
    setClock(at(11));
    await saveEvent(db, CHILD, aNap(at(8, 30), at(9, 10)));
    await saveSettings(db, CHILD, { ...makeDefaultSettings(CHILD), defaultNapLengthMinutes: 60 });
    await suppressNapForDay(db, CHILD, DAY, "nap_3");
    expect((await times()).startsWith(`${only} 13:00`)).toBe(true);
    expect(await stored()).toBe(only);
  });
});
