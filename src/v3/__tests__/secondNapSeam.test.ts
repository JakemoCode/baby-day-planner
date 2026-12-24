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
import { aDay } from "./factories";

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
