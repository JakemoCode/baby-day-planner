import { describe, expect, it } from "vitest";
import { aSummary } from "../../components/History/historyFixtures";
import { buildNapGrid, NAP_STEP_MIN } from "./napTiming";

const week = { from: "2026-12-13", to: "2026-12-19" };

/** Index of the row that starts at `minute`. */
const row = (grid: ReturnType<typeof buildNapGrid>, minute: number) =>
  (minute - grid.startMin) / NAP_STEP_MIN;

describe("buildNapGrid", () => {
  it("has one column per day on a short period, oldest first", () => {
    const grid = buildNapGrid([aSummary("2026-12-19"), aSummary("2026-12-13")], week);
    expect(grid.granularity).toBe("day");
    expect(grid.columns).toHaveLength(7);
    expect(grid.columns[0]!.from).toBe("2026-12-13");
    expect(grid.columns[6]!.to).toBe("2026-12-19");
  });

  it("fills the rows a nap covers and leaves the rest empty", () => {
    const grid = buildNapGrid(
      [
        aSummary("2026-12-19", { naps: [{ start: 9 * 60, end: 10 * 60 }] }),
        // A longer nap the day before widens the window to 8:00 - 11:00.
        aSummary("2026-12-18", { naps: [{ start: 8 * 60, end: 11 * 60 }] }),
      ],
      week,
    );
    const day = grid.columns[6]!.cells!;
    expect(day[row(grid, 9 * 60)]).toBe(1);
    expect(day[row(grid, 9 * 60 + 30)]).toBe(1);
    expect(day[row(grid, 10 * 60)]).toBe(0);
    expect(day[row(grid, 8 * 60 + 30)]).toBe(0);
  });

  it("shades a partly covered row by the share of it asleep", () => {
    const grid = buildNapGrid(
      [aSummary("2026-12-19", { naps: [{ start: 9 * 60 + 10, end: 9 * 60 + 25 }] })],
      week,
    );
    expect(grid.columns[6]!.cells![row(grid, 9 * 60)]).toBeCloseTo(0.5);
  });

  it("leaves a day with no recorded naps as a gap, not a row of zeros", () => {
    const grid = buildNapGrid([aSummary("2026-12-19", { naps: [], napCount: 0 })], week);
    expect(grid.columns[6]!.cells).toBeNull();
    expect(grid.columns[0]!.cells).toBeNull();
  });

  it("spans whole hours around the earliest start and latest end", () => {
    const grid = buildNapGrid(
      [
        aSummary("2026-12-18", { naps: [{ start: 8 * 60 + 40, end: 9 * 60 + 20 }] }),
        aSummary("2026-12-19", { naps: [{ start: 15 * 60, end: 16 * 60 + 5 }] }),
      ],
      week,
    );
    expect(grid.startMin).toBe(8 * 60);
    expect(grid.endMin).toBe(17 * 60);
  });

  it("falls back to a daytime window when nothing was logged", () => {
    const grid = buildNapGrid([], week);
    expect(grid.startMin).toBe(7 * 60);
    expect(grid.endMin).toBe(19 * 60);
    expect(grid.columns.every((c) => c.cells === null)).toBe(true);
  });

  it("shades weekly columns by the share of logged days asleep at that time", () => {
    const range = { from: "2026-09-21", to: "2026-12-19" };
    const summaries = [
      aSummary("2026-12-19", { naps: [{ start: 9 * 60, end: 10 * 60 }] }),
      aSummary("2026-12-18", { naps: [{ start: 13 * 60, end: 14 * 60 }] }),
    ];
    const grid = buildNapGrid(summaries, range);
    expect(grid.granularity).toBe("week");
    const last = grid.columns.at(-1)!;
    expect(last.from).toBe("2026-12-13");
    expect(last.to).toBe("2026-12-19");
    expect(last.loggedDays).toBe(2);
    expect(last.cells![row(grid, 9 * 60)]).toBeCloseTo(0.5);
    expect(last.cells![row(grid, 13 * 60)]).toBeCloseTo(0.5);
    expect(last.cells![row(grid, 11 * 60)]).toBe(0);
  });
});
