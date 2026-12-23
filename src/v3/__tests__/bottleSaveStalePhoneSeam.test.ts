/**
 * Seam test for R5.9 and ADR-0007 across two phones: the REAL useDrawer, useV3Events and
 * events repository over one stored day. Each phone sees only the snapshots delivered to it.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useDrawer } from "../hooks/useDrawer";
import { useV3Events } from "../hooks/useV3Events";
import { aProjectedBottle, aRecordedBottle } from "./factories";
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

/** A phone on the day, holding what the server had when it last synced. */
function openPhone() {
  const { result } = renderHook(() => {
    const { events, saveEvent, deleteOptimistic } = useV3Events("child-1", DAY);
    const drawer = useDrawer({
      saveEvent,
      deleteOptimistic,
      forecast: { projection: events, intervalMinutes: 180 },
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
  sync();
  return { sync, save };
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
