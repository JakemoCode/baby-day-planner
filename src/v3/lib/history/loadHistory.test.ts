import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Firestore } from "firebase/firestore";
import { aDay, aRecordedBottle } from "../../__tests__/factories";
import type { Day, Event } from "../../schemas";

const getFirstArchivedDate = vi.fn<(db: Firestore, childId: string) => Promise<string | null>>();
const listArchivedDaysInRange =
  vi.fn<
    (db: Firestore, childId: string, range: { from?: string; to?: string }) => Promise<Day[]>
  >();
const listEvents = vi.fn<(db: Firestore, childId: string, dayId: string) => Promise<Event[]>>();

vi.mock("../../repositories/days", () => ({
  getFirstArchivedDate: (...args: Parameters<typeof getFirstArchivedDate>) =>
    getFirstArchivedDate(...args),
  listArchivedDaysInRange: (...args: Parameters<typeof listArchivedDaysInRange>) =>
    listArchivedDaysInRange(...args),
}));
vi.mock("../../repositories/events", () => ({
  listEvents: (...args: Parameters<typeof listEvents>) => listEvents(...args),
}));

import { clearHistoryCache, loadHistory } from "./loadHistory";

const db = {} as Firestore;
const TODAY = "2026-12-20";

function archived(date: string): Day {
  return aDay({ id: `day-${date}`, childId: "c1", date, status: "archived", wakeTime: 420 });
}

describe("loadHistory", () => {
  beforeEach(() => {
    clearHistoryCache();
    getFirstArchivedDate.mockReset();
    listArchivedDaysInRange.mockReset();
    listEvents.mockReset();
  });

  it("returns null when the child has no archived days", async () => {
    getFirstArchivedDate.mockResolvedValue(null);
    expect(await loadHistory(db, "c1", "7", TODAY)).toBeNull();
    expect(listArchivedDaysInRange).not.toHaveBeenCalled();
  });

  it("loads the preset's range and summarizes each day from its events", async () => {
    getFirstArchivedDate.mockResolvedValue("2026-06-01");
    listArchivedDaysInRange.mockResolvedValue([archived("2026-12-19"), archived("2026-12-18")]);
    listEvents.mockImplementation(async (_db, _child, dayId) =>
      dayId === "day-2026-12-19"
        ? [aRecordedBottle({ amountOz: 5 }), aRecordedBottle({ amountOz: 6 })]
        : [aRecordedBottle({ amountOz: 4 })],
    );

    const history = await loadHistory(db, "c1", "7", TODAY);

    expect(listArchivedDaysInRange).toHaveBeenCalledWith(db, "c1", {
      from: "2026-12-13",
      to: "2026-12-19",
    });
    expect(history?.range).toEqual({ from: "2026-12-13", to: "2026-12-19" });
    expect(history?.firstDate).toBe("2026-06-01");
    expect(history?.summaries.map((s) => [s.date, s.bottleOz])).toEqual([
      ["2026-12-19", 11],
      ["2026-12-18", 4],
    ]);
  });

  it("rereads yesterday, whose bedtime can still move until the morning wake", async () => {
    getFirstArchivedDate.mockResolvedValue("2026-06-01");
    listArchivedDaysInRange.mockResolvedValue([archived("2026-12-19")]);
    listEvents.mockResolvedValueOnce([]).mockResolvedValueOnce([aRecordedBottle({ amountOz: 5 })]);

    await loadHistory(db, "c1", "7", TODAY);
    const after = await loadHistory(db, "c1", "7", TODAY);

    expect(after?.summaries[0]?.bottleOz).toBe(5);
  });

  it("reads each day's events once across overlapping ranges", async () => {
    getFirstArchivedDate.mockResolvedValue("2026-06-01");
    listArchivedDaysInRange
      .mockResolvedValueOnce([archived("2026-12-18")])
      .mockResolvedValueOnce([archived("2026-12-18"), archived("2026-12-10")]);
    listEvents.mockResolvedValue([]);

    await loadHistory(db, "c1", "7", TODAY);
    await loadHistory(db, "c1", "14", TODAY);

    expect(getFirstArchivedDate).toHaveBeenCalledTimes(1);
    expect(listEvents.mock.calls.map((c) => c[2])).toEqual(["day-2026-12-18", "day-2026-12-10"]);
  });

  it("keeps caches separate per child", async () => {
    getFirstArchivedDate.mockResolvedValue("2026-06-01");
    listArchivedDaysInRange.mockResolvedValue([archived("2026-12-19")]);
    listEvents.mockResolvedValue([]);

    await loadHistory(db, "c1", "7", TODAY);
    await loadHistory(db, "c2", "7", TODAY);

    expect(getFirstArchivedDate).toHaveBeenCalledTimes(2);
    expect(listEvents).toHaveBeenCalledTimes(2);
  });

  it("never runs more than eight event reads at once", async () => {
    const days = Array.from({ length: 30 }, (_, i) =>
      archived(`2026-11-${String(i + 1).padStart(2, "0")}`),
    );
    getFirstArchivedDate.mockResolvedValue("2026-06-01");
    listArchivedDaysInRange.mockResolvedValue(days);
    let inFlight = 0;
    let peak = 0;
    listEvents.mockImplementation(async () => {
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 1));
      inFlight -= 1;
      return [];
    });

    const history = await loadHistory(db, "c1", "all", TODAY);

    expect(history?.summaries).toHaveLength(30);
    expect(peak).toBeLessThanOrEqual(8);
    expect(peak).toBeGreaterThan(1);
  });

  it("does not cache a failed read", async () => {
    getFirstArchivedDate.mockResolvedValue("2026-06-01");
    listArchivedDaysInRange.mockResolvedValue([archived("2026-12-19")]);
    listEvents.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce([]);

    await expect(loadHistory(db, "c1", "7", TODAY)).rejects.toThrow("offline");
    const history = await loadHistory(db, "c1", "7", TODAY);
    expect(history?.summaries).toHaveLength(1);
  });
});
