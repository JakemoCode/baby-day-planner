import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { Event } from "../schemas";
import { NO_OWNER } from "../schemas";
import { useV3Events } from "./useV3Events";

const watchEventsMock = vi.fn();
const saveEventMock = vi.fn().mockResolvedValue(undefined);
const deleteEventMock = vi.fn().mockResolvedValue(undefined);

vi.mock("../repositories/events", () => ({
  watchEvents: (...args: unknown[]) => watchEventsMock(...args),
  saveEvent: (...args: unknown[]) => saveEventMock(...args),
  deleteEvent: (...args: unknown[]) => deleteEventMock(...args),
}));
vi.mock("@/lib/firebase/client", () => ({ db: {} }));

const baseEvent = (overrides: Partial<Event>): Event => ({
  id: "e-1",
  dayId: "day-1",
  eventKey: "bottle_1",
  type: "bottle",
  kind: "instant",
  startTime: 7 * 60 + 5,
  label: "Bottle 1",
  amountOz: 5,
  hasPutdown: false,
  owner: NO_OWNER,
  lifecycle: { state: "completed", committedAt: 7 * 60 + 5 },
  ...overrides,
});

describe("useV3Events", () => {
  beforeEach(() => {
    watchEventsMock.mockReset();
    saveEventMock.mockClear();
    deleteEventMock.mockClear();
  });

  it("passes converter-defaulted events through unchanged", async () => {
    // Converter applies withV3EventDefaults before the callback fires; the hook
    // must not re-apply defaults. Simulate a fully-shaped converter output.
    let cb: ((events: Event[]) => void) | undefined;
    watchEventsMock.mockImplementation((_db, _cid, _did, callback) => {
      cb = callback;
      return () => {};
    });
    const { result } = renderHook(() => useV3Events("child-1", "day-1"));
    // Simulate a converter-defaulted nap: kind="block", hasPutdown=false.
    const incoming = baseEvent({ type: "nap", kind: "block", hasPutdown: false });
    cb!([incoming]);
    await waitFor(() => expect(result.current.events).toHaveLength(1));
    // Hook must preserve the converter's output exactly.
    expect(result.current.events[0]?.kind).toBe("block");
    expect(result.current.events[0]?.hasPutdown).toBe(false);
  });

  it("exposes V3 events from the repo watcher", async () => {
    let cb: ((events: Event[]) => void) | undefined;
    watchEventsMock.mockImplementation((_db, _cid, _did, callback) => {
      cb = callback;
      return () => {};
    });
    const { result } = renderHook(() => useV3Events("child-1", "day-1"));
    cb!([baseEvent({})]);
    await waitFor(() => expect(result.current.events).toHaveLength(1));
  });

  // The snapshot brings the bottles a save fixed with the event itself. The event alone would move
  // the past until then.
  it("saves and deletes through the repository, and shows only what a snapshot delivers", async () => {
    let cb: ((events: Event[]) => void) | undefined;
    watchEventsMock.mockImplementation((_db, _cid, _did, callback) => {
      cb = callback;
      return () => {};
    });
    const { result } = renderHook(() => useV3Events("child-1", "day-1"));
    const stored = baseEvent({ id: "e-1", amountOz: 5 });
    act(() => cb!([stored]));

    const edited = baseEvent({ id: "e-1", amountOz: 6 });
    await act(() => result.current.saveEvent(edited, stored));
    expect(saveEventMock).toHaveBeenCalledWith({}, "child-1", edited, stored);
    await act(() => result.current.deleteEvent("e-1"));
    expect(deleteEventMock).toHaveBeenCalledWith({}, "child-1", "day-1", "e-1");
    expect(result.current.events).toEqual([stored]);

    act(() => cb!([edited]));
    expect(result.current.events).toEqual([edited]);
  });

  it("skips subscription when dayId is empty", () => {
    renderHook(() => useV3Events("child-1", ""));
    expect(watchEventsMock).not.toHaveBeenCalled();
  });

  describe("dayId-change re-subscription (audit P0-2 seam)", () => {
    // Must stop watching the old dayId and start watching the new one;
    // otherwise stale events from the previous day appear after a new-day cycle.
    it("transitions from empty dayId to a real one: subscribes once, with the new id", () => {
      const unsub = vi.fn();
      watchEventsMock.mockReturnValue(unsub);

      const { rerender } = renderHook(({ dayId }) => useV3Events("child-1", dayId), {
        initialProps: { dayId: "" },
      });
      // Empty → no subscription yet.
      expect(watchEventsMock).not.toHaveBeenCalled();

      rerender({ dayId: "day-new" });
      // Real id → exactly one subscription with the new id.
      expect(watchEventsMock).toHaveBeenCalledTimes(1);
      const [, childId, dayId] = watchEventsMock.mock.calls[0]!;
      expect(childId).toBe("child-1");
      expect(dayId).toBe("day-new");
    });

    it("transitions from one real dayId to another: unsubscribes from the old, subscribes to the new", () => {
      const unsubA = vi.fn();
      const unsubB = vi.fn();
      watchEventsMock.mockReturnValueOnce(unsubA).mockReturnValueOnce(unsubB);

      const { rerender } = renderHook(({ dayId }) => useV3Events("child-1", dayId), {
        initialProps: { dayId: "day-A" },
      });
      expect(watchEventsMock).toHaveBeenCalledTimes(1);
      expect(watchEventsMock.mock.calls[0]?.[2]).toBe("day-A");
      expect(unsubA).not.toHaveBeenCalled();

      rerender({ dayId: "day-B" });
      // Old subscription torn down, new one started with day-B.
      expect(unsubA).toHaveBeenCalledTimes(1);
      expect(watchEventsMock).toHaveBeenCalledTimes(2);
      expect(watchEventsMock.mock.calls[1]?.[2]).toBe("day-B");
    });

    it("transitions from real dayId back to empty: unsubscribes and does NOT re-subscribe", () => {
      const unsub = vi.fn();
      watchEventsMock.mockReturnValueOnce(unsub);

      const { rerender } = renderHook(({ dayId }) => useV3Events("child-1", dayId), {
        initialProps: { dayId: "day-old" },
      });
      expect(watchEventsMock).toHaveBeenCalledTimes(1);

      rerender({ dayId: "" });
      // Old subscription torn down; no new subscription.
      expect(unsub).toHaveBeenCalledTimes(1);
      expect(watchEventsMock).toHaveBeenCalledTimes(1);
    });
  });

  describe("the events returned belong to the dayId passed in", () => {
    // Recorded ids are positional (`rec_bedtime`, `rec_nap_1`), so yesterday's
    // event and today's share an id.
    const yesterdayBedtime = baseEvent({
      id: "rec_bedtime",
      dayId: "day-A",
      eventKey: "bedtime",
      type: "bedtime",
      kind: "block",
      startTime: 19 * 60,
      label: "Bedtime",
    });

    const watchersByDay = () => {
      const callbacks = new Map<string, (events: Event[]) => void>();
      watchEventsMock.mockImplementation((_db, _cid, dayId: string, callback) => {
        callbacks.set(dayId, callback);
        return () => {};
      });
      return callbacks;
    };

    it("serves no events and reports loading between a day change and the new day's first snapshot", async () => {
      const callbacks = watchersByDay();
      const { result, rerender } = renderHook(({ dayId }) => useV3Events("child-1", dayId), {
        initialProps: { dayId: "day-A" },
      });
      act(() => callbacks.get("day-A")!([yesterdayBedtime]));
      expect(result.current.events).toHaveLength(1);
      expect(result.current.loading).toBe(false);

      rerender({ dayId: "day-B" });
      expect(result.current.events).toEqual([]);
      expect(result.current.loading).toBe(true);

      const todayBottle = baseEvent({ id: "rec_b_425", dayId: "day-B" });
      act(() => callbacks.get("day-B")!([todayBottle]));
      expect(result.current.events).toEqual([todayBottle]);
      expect(result.current.loading).toBe(false);
    });

    it("creates an event saved in that window, even when yesterday holds the same id", async () => {
      const callbacks = watchersByDay();
      const { result, rerender } = renderHook(({ dayId }) => useV3Events("child-1", dayId), {
        initialProps: { dayId: "day-A" },
      });
      act(() => callbacks.get("day-A")!([yesterdayBedtime]));

      rerender({ dayId: "day-B" });
      const todayBedtime = { ...yesterdayBedtime, dayId: "day-B", startTime: 19 * 60 + 15 };
      await act(async () => {
        await result.current.saveEvent(todayBedtime);
      });

      expect(saveEventMock).toHaveBeenCalledWith({}, "child-1", todayBedtime, undefined);
    });

    it("returns the same empty list on every render before the first snapshot", () => {
      watchersByDay();
      const { result, rerender } = renderHook(({ dayId }) => useV3Events("child-1", dayId), {
        initialProps: { dayId: "day-A" },
      });
      const before = result.current.events;
      rerender({ dayId: "day-A" });
      expect(result.current.events).toBe(before);
    });
  });
});
