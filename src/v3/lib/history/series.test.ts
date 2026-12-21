import { describe, expect, it } from "vitest";
import type { DaySummary } from "./daySummary";
import { metricById } from "./metrics";
import {
  addDays,
  buildSeries,
  daysInclusive,
  formatDateRange,
  resolveRange,
  seriesStats,
} from "./series";

const milk = metricById("milk")!;

function summary(date: string, bottleOz: number, bottleCount = 5): DaySummary {
  return {
    dayId: `day-${date}`,
    date,
    wakeTime: 420,
    bottleCount,
    bottleOz,
    napCount: 0,
    napMinutes: 0,
    naps: [],
    bedtime: null,
    nightSleepMinutes: null,
    pumpCount: 0,
    pumpOz: 0,
  };
}

describe("date helpers", () => {
  it("adds days across month and year boundaries", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("adds days across a daylight-saving change without drifting", () => {
    expect(addDays("2026-03-07", 2)).toBe("2026-03-09");
    expect(addDays("2026-10-31", 2)).toBe("2026-11-02");
  });

  it("counts days inclusively", () => {
    expect(daysInclusive("2026-12-01", "2026-12-07")).toBe(7);
    expect(daysInclusive("2026-12-01", "2026-12-01")).toBe(1);
  });

  it("formats a date range compactly", () => {
    expect(formatDateRange("2026-12-01", "2026-12-07")).toBe("Dec 1 - 7");
    expect(formatDateRange("2026-11-28", "2026-12-04")).toBe("Nov 28 - Dec 4");
    expect(formatDateRange("2025-12-28", "2026-01-03")).toBe("Dec 28, 2025 - Jan 3, 2026");
    expect(formatDateRange("2026-12-01", "2026-12-01")).toBe("Dec 1");
  });
});

describe("resolveRange", () => {
  const today = "2026-12-20";

  it("ends yesterday and spans the preset's day count", () => {
    expect(resolveRange("7", today, "2026-01-01")).toEqual({
      from: "2026-12-13",
      to: "2026-12-19",
    });
    expect(resolveRange("30", today, "2026-01-01")).toEqual({
      from: "2026-11-20",
      to: "2026-12-19",
    });
  });

  it("clamps the start to the child's first recorded day", () => {
    expect(resolveRange("90", today, "2026-12-10")).toEqual({
      from: "2026-12-10",
      to: "2026-12-19",
    });
  });

  it("runs 'all' from the first recorded day", () => {
    expect(resolveRange("all", today, "2026-06-02")).toEqual({
      from: "2026-06-02",
      to: "2026-12-19",
    });
  });

  it("returns null when there is no history before today", () => {
    expect(resolveRange("7", today, null)).toBeNull();
    expect(resolveRange("all", today, "2026-12-20")).toBeNull();
  });
});

describe("buildSeries", () => {
  it("emits one point per calendar day, with gaps for unlogged days", () => {
    const series = buildSeries(
      [summary("2026-12-01", 24), summary("2026-12-03", 26)],
      { from: "2026-12-01", to: "2026-12-03" },
      milk,
    );
    expect(series.granularity).toBe("day");
    expect(series.points.map((p) => [p.from, p.value])).toEqual([
      ["2026-12-01", 24],
      ["2026-12-02", null],
      ["2026-12-03", 26],
    ]);
    expect(series.points[0]?.summary?.dayId).toBe("day-2026-12-01");
    expect(series.points[1]?.summary).toBeUndefined();
  });

  it("stays daily up to 45 days", () => {
    const series = buildSeries([], { from: "2026-11-05", to: "2026-12-19" }, milk);
    expect(series.granularity).toBe("day");
    expect(series.points).toHaveLength(45);
  });

  it("averages into weeks ending on the range end beyond 45 days", () => {
    const from = "2026-10-01";
    const to = "2026-12-19"; // 80 days
    const summaries: DaySummary[] = [];
    // Last week: 20 oz on every day except one unlogged day.
    for (let i = 0; i < 7; i++) {
      if (i === 3) continue;
      summaries.push(summary(addDays(to, -i), 20));
    }
    // Week before: a 10 and a 30.
    summaries.push(summary(addDays(to, -7), 10), summary(addDays(to, -8), 30));
    const series = buildSeries(summaries, { from, to }, milk);
    expect(series.granularity).toBe("week");
    expect(series.points).toHaveLength(12); // 11 full weeks + 3 leading days
    const last = series.points.at(-1)!;
    expect(last.from).toBe("2026-12-13");
    expect(last.to).toBe("2026-12-19");
    expect(last.value).toBe(20);
    expect(last.loggedDays).toBe(6);
    const prior = series.points.at(-2)!;
    expect(prior.value).toBe(20);
    expect(prior.loggedDays).toBe(2);
    const first = series.points[0]!;
    expect(first.from).toBe("2026-10-01");
    expect(first.to).toBe("2026-10-03");
    expect(first.value).toBeNull();
  });
});

describe("seriesStats", () => {
  it("averages logged days only and names the low and high days", () => {
    const stats = seriesStats(
      [summary("2026-12-01", 20), summary("2026-12-02", 0, 0), summary("2026-12-03", 28)],
      { from: "2026-12-01", to: "2026-12-04" },
      milk,
    );
    expect(stats).toEqual({
      average: 24,
      low: { value: 20, date: "2026-12-01" },
      high: { value: 28, date: "2026-12-03" },
      loggedDays: 2,
      totalDays: 4,
    });
  });

  it("ignores days outside the range", () => {
    const stats = seriesStats(
      [summary("2026-11-30", 99), summary("2026-12-01", 20)],
      { from: "2026-12-01", to: "2026-12-02" },
      milk,
    );
    expect(stats?.average).toBe(20);
    expect(stats?.loggedDays).toBe(1);
  });

  it("returns null when nothing was logged", () => {
    expect(seriesStats([], { from: "2026-12-01", to: "2026-12-02" }, milk)).toBeNull();
  });
});
