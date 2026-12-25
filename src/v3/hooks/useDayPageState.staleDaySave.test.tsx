import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Firestore } from "firebase/firestore";
import { NO_OWNER, type Day, type Event } from "../schemas";
import { aDay, aSettings } from "../__tests__/factories";

const saveEvent = vi.hoisted(() => vi.fn(async (..._args: unknown[]) => {}));
const deleteEvent = vi.hoisted(() => vi.fn(async (..._args: unknown[]) => {}));
const deliver = vi.hoisted((): Record<string, (events: Event[]) => void> => ({}));
const stored = vi.hoisted(() => ({ day: null as Day | null, settings: true }));
const rollover = vi.hoisted(() => ({ result: {} as { done: boolean; error?: Error } }));

vi.mock("@/lib/firebase/client", () => ({ db: {} }));
vi.mock("../repositories/events", () => ({
  saveEvent,
  deleteEvent,
  watchEvents: (_db: unknown, _child: string, dayId: string, cb: (events: Event[]) => void) => {
    deliver[dayId] = cb;
    return () => {};
  },
}));
vi.mock("./useV3Day", () => ({ useV3Day: () => ({ day: stored.day, loading: false }) }));
vi.mock("./useV3Settings", () => {
  const settings = aSettings({
    pumpTimes: [{ time: 360, durationMinutes: 30 }],
    pumpOwnerSlot: "parent2",
  });
  return { useV3Settings: () => ({ settings: stored.settings ? settings : null, loading: false }) };
});
vi.mock("./useV3Templates", () => ({ useV3Templates: () => ({ templates: [] }) }));
vi.mock("./useReconcileActiveDay", () => ({ useReconcileActiveDay: () => rollover.result }));

import { renderWithAuth, screen } from "@/test-utils";
import TimelinePage from "@/app/(signed-in-with-child)/timeline/page";
import { useDayPageState } from "./useDayPageState";

const nap: Event = {
  id: "recorded_nap_1",
  dayId: "day-19",
  eventKey: "nap_1",
  type: "nap",
  kind: "block",
  label: "Nap 1",
  startTime: 540,
  endTime: 600,
  hasPutdown: false,
  owner: NO_OWNER,
  lifecycle: { state: "completed", committedAt: 600 },
};

describe("the next morning, before the rollover lands", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date(2026, 11, 19, 23, 58), toFake: ["Date"] });
    saveEvent.mockClear();
    rollover.result = { done: false };
    stored.settings = true;
    stored.day = aDay({ id: "day-19", date: "2026-12-19", wakeTime: 420 });
  });
  afterEach(() => vi.useRealTimers());

  const morning = () => vi.setSystemTime(new Date(2026, 11, 20, 7, 38));

  it("offers nothing from yesterday to tap", () => {
    morning();
    const { result } = renderHook(() => useDayPageState({} as Firestore, "child-1"));
    expect(result.current).toMatchObject({ day: null, dayLoading: true, projected: [] });
  });

  it("closes a pump left open overnight, so it cannot be stored on yesterday", async () => {
    const { result, rerender } = renderHook(() => useDayPageState({} as Firestore, "child-1"));
    const pump = result.current.projected.find((e) => e.type === "pump")!;
    act(() => result.current.openEdit(pump));
    expect(result.current.drawer.open).toBe(true);

    morning();
    act(() => {
      window.dispatchEvent(new window.Event("focus"));
    });
    expect(result.current.drawer.open).toBe(false);

    stored.day = aDay({ id: "day-20", date: "2026-12-20", wakeTime: 420 });
    rerender();
    expect(result.current.day?.id).toBe("day-20");
    expect(result.current.drawer.open).toBe(false);
  });

  it("deletes a passed bottle of the day on screen just after midnight", async () => {
    const { result } = renderHook(() => useDayPageState({} as Firestore, "child-1"));
    const bottle = result.current.projected.find((e) => e.type === "bottle")!;
    act(() => result.current.openEdit(bottle));
    vi.setSystemTime(new Date(2026, 11, 20, 0, 0, 20));
    await act(() => result.current.onDelete(bottle));
    expect(deleteEvent).toHaveBeenCalledWith(
      expect.anything(),
      "child-1",
      "day-19",
      "recorded_bottle_t430",
    );
  });

  it("shows nothing as passed on a day that is ahead of this phone's date", () => {
    stored.day = aDay({ id: "day-20", date: "2026-12-20", wakeTime: 420 });
    const { result } = renderHook(() => useDayPageState({} as Firestore, "child-1"));
    const bottles = result.current.projected.filter((e) => e.type === "bottle");
    expect(new Set(bottles.map((e) => e.lifecycle.state))).toEqual(new Set(["projected"]));
  });

  it("offers nothing of yesterday's while today's events are still arriving", () => {
    const { result, rerender } = renderHook(() => useDayPageState({} as Firestore, "child-1"));
    act(() => deliver["day-19"]!([nap]));
    expect(result.current.actuals).toEqual([nap]);

    morning();
    stored.day = aDay({ id: "day-20", date: "2026-12-20", wakeTime: 420 });
    rerender();
    expect(result.current.actuals).toEqual([]);
    expect(result.current.projected.map((e) => e.dayId)).not.toContain("day-19");
  });

  it("saves a new event to the open day when that is ahead of this phone's date", async () => {
    stored.day = aDay({ id: "day-20", date: "2026-12-20", wakeTime: 420 });
    const { result } = renderHook(() => useDayPageState({} as Firestore, "child-1"));
    const added = { ...nap, dayId: "day-20" };
    act(() => result.current.openCreate(added));
    await act(async () => {
      await Promise.resolve(result.current.onSave(added)).catch(() => {});
    });
    expect(saveEvent).toHaveBeenCalledWith(expect.anything(), "child-1", added, undefined);
  });

  it.each([false, true])("shows no timeline before the first day arrives, done: %s", (done) => {
    rollover.result = { done };
    stored.day = null;
    renderWithAuth(<TimelinePage />);
    expect(screen.getByRole("status")).toHaveTextContent(/loading timeline/i);
  });

  it("keeps loading, rather than offering a button that does not exist, without settings", () => {
    morning();
    stored.settings = false;
    renderWithAuth(<TimelinePage />);
    expect(screen.getByRole("status")).toHaveTextContent(/loading timeline/i);
  });

  it("keeps showing a day that is ahead of this phone's date", () => {
    stored.day = aDay({ id: "day-20", date: "2026-12-20", wakeTime: 420 });
    const { result } = renderHook(() => useDayPageState({} as Firestore, "child-1"));
    expect(result.current.day?.id).toBe("day-20");
  });

  it.each([
    ["is running", { done: false }, "status", /loading timeline/i],
    [
      "keeps failing",
      { done: true, error: new Error("offline") },
      "alert",
      /today has not started/i,
    ],
  ])("shows no timeline while the rollover %s", (_name, result, role, message) => {
    morning();
    rollover.result = result;
    renderWithAuth(<TimelinePage />);
    expect(screen.getByRole(role)).toHaveTextContent(message);
    expect(screen.queryAllByRole("button")).toEqual([]);
  });
});
