/**
 * The interval is changed and the form is left for the dashboard while the save is on its way.
 * The save fixes the past under the old interval, so the dashboard must not work the past out
 * under the new one. The real repository, page state, drawer, engine and step run; only the SDK
 * and the round trip are stand-ins.
 */

import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { Firestore } from "firebase/firestore";
import { aDay } from "../__tests__/factories";
import { makeDefaultSettings } from "../firestore/settingsDefaults";
import { applyChange, type DayChange, type DayState } from "../lib/fixPast";
import type { Event } from "../schemas";
import { useDayPageState } from "./useDayPageState";
import { useSettingsForm } from "./useSettingsForm";

const at = (h: number, m = 0) => h * 60 + m;
const clock = (t: number) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
const NOW = at(11);

const server = vi.hoisted(() => ({
  state: null as unknown,
  heard: null as unknown,
  queue: [] as (() => void)[],
}));
const step = vi.hoisted(() => ({ run: (_change: unknown) => Promise.resolve() }));

vi.mock("@/lib/firebase/client", () => ({ db: {}, auth: {} }));
vi.mock("../repositories/refs", () => ({ settingsRef: () => "settings", daysRef: () => "days" }));
vi.mock("firebase/firestore", () => ({
  query: () => "a query",
  where: () => undefined,
  onSnapshot: (target: unknown, ...rest: unknown[]) => {
    const cb = rest.find((r) => typeof r === "function") as (snap: unknown) => void;
    if (target === "settings") {
      const { settings } = server.heard as { settings: unknown };
      cb({ exists: () => true, data: () => settings });
    }
    return () => {};
  },
}));
vi.mock("../repositories/daySave", () => ({
  saveDay: (_db: unknown, _child: string, _day: unknown, change: unknown) => step.run(change),
}));
vi.mock("../repositories/days", () => ({
  isOpenDate: () => true,
  updateDayOwnerOverride: vi.fn(),
}));
vi.mock("../repositories/eventRouting", () => ({ createEventOnCalendarDay: vi.fn() }));
vi.mock("./useV3Day", () => ({
  useV3Day: () => ({ day: (server.heard as DayState).day, loading: false }),
}));
vi.mock("./useV3Events", () => ({
  useV3Events: () => ({
    events: (server.heard as DayState).stored,
    saveEvent: (event: Event, source?: Event) =>
      step.run({ kind: "save", event, ...(source ? { source } : {}) }),
    deleteEvent: (id: string) => step.run({ kind: "delete", ids: [id] }),
  }),
}));
vi.mock("./useV3Templates", () => ({ useV3Templates: () => ({ templates: [] }) }));
vi.mock("./useReconcileActiveDay", () => ({ useReconcileActiveDay: () => ({ done: true }) }));
vi.mock("./useDayDrawerSuppressions", () => ({ useDayDrawerSuppressions: () => [] }));

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 4, 8, 11, 0), toFake: ["Date"] });
  const opened: DayState = {
    day: aDay({ date: "2026-05-08", wakeTime: at(7) }),
    stored: [],
    settings: makeDefaultSettings("child-1"),
  };
  server.state = opened;
  server.heard = opened;
  server.queue.length = 0;
  // One phone's saves land in the order they were made, as `inOrder` has it.
  step.run = (change) =>
    new Promise<void>((resolve, reject) => {
      server.queue.push(() => {
        try {
          server.state = applyChange(server.state as DayState, change as DayChange, NOW);
          resolve();
        } catch (error) {
          reject(error as Error);
        }
      });
    });
});
afterEach(() => vi.useRealTimers());

const openDashboard = () => renderHook(() => useDayPageState({} as Firestore, "child-1")).result;
const passed = (events: Event[]) =>
  events.filter((e) => e.type === "bottle" && e.startTime <= NOW).map((e) => clock(e.startTime));

/** Settings: the interval typed, then the form left before the save lands. */
function changeInterval(minutes: number) {
  const form = renderHook(() => useSettingsForm("child-1"));
  const { settings, save } = form.result.current;
  act(() => void save({ ...settings!, defaultBottleIntervalMinutes: minutes }));
  form.unmount();
}

it("the dashboard keeps the passed bottles where they were while an interval save is on its way", () => {
  expect(passed(openDashboard().current.projected)).toEqual(["7:10", "10:10"]);
  changeInterval(120);
  expect(
    passed(openDashboard().current.projected),
    "passed bottles moved by a setting that has not landed",
  ).toEqual(["7:10", "10:10"]);
});

it("a passed bottle deleted meanwhile is gone once both saves land", async () => {
  changeInterval(120);
  const dashboard = openDashboard();
  const last = dashboard.current.projected
    .filter((e) => e.type === "bottle" && e.startTime <= NOW)
    .at(-1)!;
  act(() => dashboard.current.openEdit(last));
  await act(async () => {
    const deleted = dashboard.current.onDelete(last);
    server.queue.forEach((landing) => landing());
    await deleted;
  });
  expect(
    passed((server.state as DayState).stored),
    `deleted the ${clock(last.startTime)}, the day's latest passed bottle`,
  ).toEqual(["7:10"]);
});
