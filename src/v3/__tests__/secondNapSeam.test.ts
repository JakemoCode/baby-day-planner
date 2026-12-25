/**
 * Seam test: the drawer picks a new nap's slot from the screen, which a save reaches only with its
 * snapshot. The step checks the slot against the stored naps, so two naps never share one doc.
 */

import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { Event } from "../schemas";
import { makeDefaultSettings } from "../firestore/settingsDefaults";
import { projectDay } from "../engine/projectDay";
import { buildCreateTemplate } from "../components/shared/createEventTemplate";
import { useDrawer } from "../hooks/useDrawer";
import { useV3Events } from "../hooks/useV3Events";
import { applyChange, type DayState } from "../lib/fixPast";
import { aDay, aRecordedNap } from "./factories";

const at = (h: number, m = 0) => h * 60 + m;
const NOW = at(11);
const phone = vi.hoisted(() => ({
  deliver: (_: unknown) => {},
  save: async (_event: unknown, _source: unknown) => {},
}));
vi.mock("@/lib/firebase/client", () => ({ db: {} }));
vi.mock("../repositories/events", () => ({
  watchEvents: (_db: unknown, _child: string, _day: string, cb: (events: unknown) => void) => {
    phone.deliver = cb;
    return () => {};
  },
  saveEvent: (_db: unknown, _child: string, event: unknown, source: unknown) =>
    phone.save(event, source),
  deleteEvent: async () => {},
}));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 4, 8, 11, 0));
});
afterEach(() => void vi.useRealTimers());

/** Logs each nap before the snapshot of the one before it arrives. */
async function logNaps(naps: [number, number][], now = NOW) {
  const settings = makeDefaultSettings("child_test");
  const day = aDay({ wakeTime: 420 });
  let server: DayState = { day, stored: [], settings };
  phone.save = async (event, source) => {
    const change = { kind: "save" as const, event: event as Event };
    server = applyChange(server, source ? { ...change, source: source as Event } : change, now);
  };

  const { result } = renderHook(() => {
    const { events, saveEvent, deleteEvent } = useV3Events("child_test", day.id);
    const projection = projectDay({ day, settings, actuals: events, nowMinutes: now });
    return { events, projection, drawer: useDrawer({ saveEvent, deleteEvent, projection }) };
  });
  act(() => phone.deliver([]));

  const logNap = async (startTime: number, endTime: number) => {
    const template = buildCreateTemplate({
      type: "nap",
      dayId: day.id,
      actuals: result.current.events,
      settings,
      nowMinutes: now,
      projected: result.current.projection,
    });
    act(() => result.current.drawer.openCreate(template));
    await act(async () =>
      result.current.drawer.onSave({
        ...template,
        startTime,
        endTime,
        lifecycle: { state: "completed", committedAt: endTime },
      }),
    );
  };

  for (const [start, end] of naps) {
    await logNap(start, end);
    expect(result.current.drawer.drawer.open).toBe(false);
  }
  return server.stored.filter((e) => e.type === "nap").map((e) => [e.eventKey, e.startTime]);
}

it("two short naps logged one after the other are both kept", async () => {
  expect(
    await logNaps([
      [at(8), at(8, 20)],
      [at(8, 50), at(9, 10)],
    ]),
  ).toEqual([
    ["nap_1", at(8)],
    ["nap_2", at(8, 50)],
  ]);
});

it("two naps later than every forecast one are both kept, under their own numbers", async () => {
  const naps = await logNaps(
    [
      [at(20), at(20, 20)],
      [at(20, 50), at(21, 10)],
    ],
    at(21, 30),
  );
  const [first, second] = naps.map(([key]) => Number(String(key).replace("nap_", "")));
  expect(naps.map(([, start]) => start)).toEqual([at(20), at(20, 50)]);
  expect(second).toBe(first! + 1);
});

it("the same nap logged twice is one nap", async () => {
  expect(
    await logNaps([
      [at(8), at(8, 20)],
      [at(8, 5), at(8, 20)],
    ]),
  ).toEqual([["nap_1", at(8, 5)]]);
});

it("a nap the other parent logged under a later number is not logged again", () => {
  const settings = makeDefaultSettings("child_test");
  const nap = (n: number, start: number, end: number) =>
    aRecordedNap({ id: `recorded_nap_${n}`, eventKey: `nap_${n}`, start, end });
  const stored = [nap(1, at(8), at(8, 20)), nap(2, at(8, 50), at(9, 10))];
  const state: DayState = { day: aDay({ wakeTime: at(7) }), stored, settings };
  const event = nap(1, at(8, 50), at(9, 15));
  const naps = applyChange(state, { kind: "save", event }, NOW).stored;
  expect(naps.filter((e) => e.type === "nap").map((e) => [e.eventKey, e.endTime])).toEqual([
    ["nap_1", at(8, 20)],
    ["nap_2", at(9, 15)],
  ]);
});

it("a nap started at 8:00 and never ended is kept when a 13:00 nap is logged from an old screen", () => {
  const now = at(14);
  const settings = makeDefaultSettings("child_test");
  const started = aRecordedNap({
    id: "recorded_nap_1",
    eventKey: "nap_1",
    start: at(8),
    lifecycle: { state: "recorded", annotatedAt: at(8) },
  });
  const state: DayState = { day: aDay({ wakeTime: at(7) }), stored: [started], settings };
  const logged = aRecordedNap({
    id: "recorded_nap_1",
    eventKey: "nap_1",
    start: at(13),
    end: at(13, 40),
  });
  const naps = applyChange(state, { kind: "save", event: logged }, now).stored.filter(
    (e) => e.type === "nap",
  );
  expect(naps.map((e) => e.startTime)).toEqual([at(8), at(13)]);
});

it("a 10:00 nap both parents log leaves the 8:00 nap that was never ended alone", () => {
  const settings = makeDefaultSettings("child_test");
  const neverEnded = aRecordedNap({
    id: "recorded_nap_1",
    eventKey: "nap_1",
    start: at(8),
    lifecycle: { state: "recorded", annotatedAt: at(8) },
  });
  const second = (end: number) =>
    aRecordedNap({ id: "recorded_nap_2", eventKey: "nap_2", start: at(10), end });
  const state: DayState = {
    day: aDay({ wakeTime: at(7) }),
    stored: [neverEnded, second(at(10, 40))],
    settings,
  };
  const { stored } = applyChange(state, { kind: "save", event: second(at(10, 45)) }, at(14));
  const naps = stored
    .filter((e) => e.type === "nap")
    .map((e) => [e.eventKey, e.startTime, e.endTime])
    .sort();
  expect(naps, "the 8:00 nap was written over and the 10:00 is there twice").toEqual([
    ["nap_1", at(8), undefined],
    ["nap_2", at(10), at(10, 45)],
  ]);
});

it("a nap that overlaps two stored ones is the one that started closest to it", () => {
  const nap = (n: number, start: number, end: number) =>
    aRecordedNap({ id: `recorded_nap_${n}`, eventKey: `nap_${n}`, start, end });
  const state: DayState = {
    day: aDay({ wakeTime: at(7) }),
    stored: [nap(1, at(8), at(9)), nap(2, at(8, 50), at(9, 30))],
    settings: makeDefaultSettings("child_test"),
  };
  const { stored } = applyChange(state, { kind: "save", event: nap(1, at(8, 50), at(9, 35)) }, NOW);
  expect(stored.filter((e) => e.type === "nap").map((e) => [e.startTime, e.endTime])).toEqual([
    [at(8), at(9)],
    [at(8, 50), at(9, 35)],
  ]);
});
