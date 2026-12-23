/**
 * Seam test for R5.9, R5.14 and ADR-0007 across two phones: the REAL useDrawer, useV3Events,
 * events repository, projectDay and renderProjection over one stored day. Each phone sees
 * only the snapshots delivered to it.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { drawerDestructiveAction } from "../components/shared/drawerDeletePolicy";
import { forecastIntervalMinutes } from "../engine/bottleIntervalRules";
import { projectDay } from "../engine/projectDay";
import { makeDefaultSettings } from "../firestore/settingsDefaults";
import { useDrawer } from "../hooks/useDrawer";
import { useV3Events } from "../hooks/useV3Events";
import { renderProjection } from "../ui/renderProjection";
import { aDay, aProjectedBottle, aRecordedBottle } from "./factories";
import type { Event } from "../schemas";

type Ref = { id: string; withConverter: () => Ref };
type Snapshot = { docs: { data: () => Event }[] };

const server = vi.hoisted(() => ({
  docs: new Map<string, unknown>(),
  listeners: [] as ((snap: unknown) => void)[],
}));

vi.mock("@/lib/firebase/client", () => ({ db: {} }));
vi.mock("firebase/firestore", () => {
  const ref = (path: string): Ref => {
    const self: Ref = { id: path.split("/").at(-1)!, withConverter: () => self };
    return self;
  };
  const set = (r: Ref, data: unknown) => void server.docs.set(r.id, data);
  const update = (r: Ref, patch: object) =>
    void server.docs.set(r.id, { ...(server.docs.get(r.id) as object), ...patch });
  const get = async (r: Ref) => ({
    exists: () => server.docs.has(r.id),
    data: () => server.docs.get(r.id),
  });
  return {
    doc: (_db: unknown, path: string) => ref(path),
    collection: (_db: unknown, path: string) => ref(path),
    query: (r: Ref) => r,
    orderBy: () => undefined,
    setDoc: async (r: Ref, data: unknown) => set(r, data),
    updateDoc: async (r: Ref, patch: object) => update(r, patch),
    deleteDoc: async (r: Ref) => void server.docs.delete(r.id),
    getDoc: get,
    getDocFromServer: get,
    runTransaction: async (_db: unknown, run: (tx: unknown) => Promise<unknown>) =>
      run({ get, set, update }),
    onSnapshot: (_q: unknown, cb: (snap: unknown) => void) => {
      server.listeners.push(cb);
      return () => {};
    },
  };
});

const DAY = "day-1";
const NOW = 11 * 60;
// Forecast with nothing logged: 7:10, 10:10, 13:10.
const SETTINGS = makeDefaultSettings("child-1");

const project = (actuals: Event[], nowMinutes = NOW) =>
  renderProjection(
    projectDay({
      day: aDay({ id: DAY, wakeTime: 7 * 60 }),
      settings: SETTINGS,
      actuals,
      nowMinutes,
    }),
    SETTINGS,
    nowMinutes,
  );

/** A phone on the day, holding what the server had when it last synced. */
function openPhone() {
  const { result } = renderHook(() => {
    const { events, saveEvent, deleteOptimistic } = useV3Events("child-1", DAY);
    const drawer = useDrawer({
      saveEvent,
      deleteOptimistic,
      forecast: {
        projection: project(events),
        intervalMinutes: forecastIntervalMinutes(SETTINGS),
      },
    });
    return { events, ...drawer };
  });
  const deliver = server.listeners.at(-1)!;
  const sync = () => {
    const snap: Snapshot = {
      docs: [...server.docs.values()].map((e) => ({ data: () => e as Event })),
    };
    act(() => deliver(snap));
  };
  const save = async (source: Event, change: Partial<Event>) => {
    act(() => result.current.openEdit(source));
    await act(() => result.current.onSave({ ...source, ...change }));
  };
  const remove = async (event: Event) => {
    expect(drawerDestructiveAction(event, { mode: "edit", hasOnDelete: true })).toBe("reset");
    act(() => result.current.openEdit(event));
    await act(() => result.current.onDelete(event));
  };
  const bottles = (nowMinutes = NOW) =>
    project(result.current.events, nowMinutes).filter((e) => e.type === "bottle");
  sync();
  return { sync, save, remove, bottles };
}

const correctedFeed = aRecordedBottle({
  id: "recorded_bottle_t480",
  dayId: DAY,
  eventKey: "bottle_1",
  start: 500,
  amountOz: 4,
});
const forecast = aProjectedBottle({
  id: "proj_bottle_t470",
  dayId: DAY,
  eventKey: "bottle_2",
  start: 470,
  amountOz: 6,
});
const storedFeeds = () =>
  [...server.docs.values()]
    .map((e) => e as Event)
    .map((e) => [e.startTime, e.amountOz])
    .sort((a, b) => a[0]! - b[0]!);

describe("seam: a forecast saved onto a time another phone's corrected feed was logged at", () => {
  beforeEach(() => {
    server.docs.clear();
    server.listeners.length = 0;
  });

  it("keeps both feeds when the correction has synced (R5.9)", async () => {
    const phone = openPhone();
    server.docs.set(correctedFeed.id, correctedFeed);
    phone.sync();
    await phone.save(forecast, { startTime: 480 });
    expect(storedFeeds()).toEqual([
      [480, 6],
      [500, 4],
    ]);
  });

  it("keeps both feeds when this phone has not received the correction yet (R5.9)", async () => {
    const phone = openPhone();
    server.docs.set(correctedFeed.id, correctedFeed);
    await phone.save(forecast, { startTime: 480 });
    expect(storedFeeds(), "the other phone's 8:20 feed was replaced").toEqual([
      [480, 6],
      [500, 4],
    ]);
  });
});

describe("seam: both phones save the same forecast bottle before either syncs", () => {
  const SLOT = 10 * 60 + 10;
  const aroundSlot = (bottles: Event[]) =>
    bottles.filter((e) => Math.abs(e.startTime - SLOT) < 90).map((e) => [e.startTime, e.id]);

  beforeEach(() => {
    server.docs.clear();
    server.listeners.length = 0;
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 5, 11, 0));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ["10 minutes before its time", SLOT - 10, 0],
    ["at its time", SLOT, 0],
    ["at its time", SLOT, 1],
    ["10 minutes after its time", SLOT + 10, 0],
    ["10 minutes after its time", SLOT + 10, 1],
  ])(
    "logged %s (%i), deleting copy %i leaves the other and nothing refills the slot",
    async (_label, loggedAt, deleted) => {
      const phones = [openPhone(), openPhone()];
      for (const phone of phones) {
        const slot = phone.bottles().find((e) => e.startTime === SLOT)!;
        await phone.save(slot, {
          startTime: loggedAt,
          amountOz: 5,
          lifecycle: { state: "completed", committedAt: NOW },
        });
      }
      phones.forEach((phone) => phone.sync());
      const copies = phones[0]!.bottles().filter((e) => e.startTime === loggedAt);
      expect(copies).toHaveLength(2);

      await phones[0]!.remove(copies[deleted]!);
      const kept = [[loggedAt, copies[1 - deleted]!.id]];
      expect(aroundSlot(phones[0]!.bottles())).toEqual(kept);

      phones.forEach((phone) => phone.sync());
      const reloaded = openPhone();
      for (const phone of [...phones, reloaded]) {
        for (const now of [NOW, NOW + 1, 14 * 60, 23 * 60]) {
          expect(aroundSlot(phone.bottles(now))).toEqual(kept);
        }
      }
      expect([...server.docs.keys()]).toEqual([copies[1 - deleted]!.id]);
    },
  );
});
