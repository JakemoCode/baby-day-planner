import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Firestore } from "firebase/firestore";
import type { Day } from "../schemas";
import { aDay, aSettings } from "../__tests__/factories";

const createEvent = vi.hoisted(() => vi.fn(async (..._args: unknown[]) => {}));
const stored = vi.hoisted(() => ({ day: null as Day | null }));
const rollover = vi.hoisted(() => ({ result: {} as { done: boolean; error?: Error } }));

vi.mock("@/lib/firebase/client", () => ({ db: {} }));
vi.mock("../repositories/events", () => ({
  createEvent,
  updateEvent: vi.fn(async () => {}),
  deleteEvent: vi.fn(async () => {}),
  watchEvents: () => () => {},
}));
vi.mock("./useV3Day", () => ({ useV3Day: () => ({ day: stored.day, loading: false }) }));
vi.mock("./useV3Settings", () => {
  const settings = aSettings({
    pumpTimes: [{ time: 360, durationMinutes: 30 }],
    pumpOwnerSlot: "parent2",
  });
  return { useV3Settings: () => ({ settings, loading: false }) };
});
vi.mock("./useV3Templates", () => ({ useV3Templates: () => ({ templates: [] }) }));
vi.mock("./useReconcileActiveDay", () => ({ useReconcileActiveDay: () => rollover.result }));

import { renderWithAuth, screen } from "@/test-utils";
import TimelinePage from "@/app/(signed-in-with-child)/timeline/page";
import { useDayPageState } from "./useDayPageState";

describe("the next morning, before the rollover lands", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date(2026, 11, 19, 23, 58), toFake: ["Date"] });
    createEvent.mockClear();
    rollover.result = { done: false };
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
