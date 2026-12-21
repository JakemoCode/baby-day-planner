import { describe, expect, it } from "vitest";
import type { DaySummary } from "./daySummary";
import { HISTORY_METRICS, metricById } from "./metrics";

const summary: DaySummary = {
  dayId: "d",
  date: "2026-12-01",
  wakeTime: 6 * 60 + 45,
  bottleCount: 5,
  bottleOz: 24.5,
  napCount: 3,
  napMinutes: 185,
  naps: [],
  bedtime: 19 * 60 + 15,
  nightSleepMinutes: 11 * 60 + 20,
  pumpCount: 4,
  pumpOz: 18.25,
};

const empty: DaySummary = {
  dayId: "e",
  date: "2026-12-02",
  wakeTime: null,
  bottleCount: 0,
  bottleOz: 0,
  napCount: 0,
  napMinutes: 0,
  naps: [],
  bedtime: null,
  nightSleepMinutes: null,
  pumpCount: 0,
  pumpOz: 0,
};

describe("history metrics", () => {
  it("exposes one metric per tracked field, in display order", () => {
    expect(HISTORY_METRICS.map((m) => m.id)).toEqual([
      "milk",
      "naps",
      "nightSleep",
      "wakeTime",
      "bedtime",
      "pumped",
    ]);
  });

  it("looks a metric up by id and rejects unknown ids", () => {
    expect(metricById("naps")?.label).toBe("Nap time");
    expect(metricById("nope")).toBeUndefined();
  });

  it.each([
    ["milk", 24.5, "24.5 oz", "5 bottles"],
    ["naps", 185, "3h 5m", "3 naps"],
    ["nightSleep", 680, "11h 20m", null],
    ["wakeTime", 405, "6:45 AM", null],
    ["bedtime", 1155, "7:15 PM", null],
    ["pumped", 18.25, "18.3 oz", "4 sessions"],
  ] as const)("%s reads, formats and details a day", (id, value, text, detail) => {
    const metric = metricById(id)!;
    expect(metric.value(summary)).toBe(value);
    expect(metric.format(value)).toBe(text);
    expect(metric.detail(summary)).toBe(detail);
  });

  it("treats a day with nothing logged for a metric as no data", () => {
    for (const metric of HISTORY_METRICS) {
      expect(metric.value(empty)).toBeNull();
    }
  });

  it("formats whole ounces without a decimal and rounds averaged minutes", () => {
    expect(metricById("milk")!.format(24)).toBe("24 oz");
    expect(metricById("naps")!.format(184.6)).toBe("3h 5m");
    expect(metricById("wakeTime")!.format(404.5)).toBe("6:45 AM");
  });

  it("singularises a detail count of one", () => {
    const one = { ...summary, bottleCount: 1, napCount: 1, pumpCount: 1 };
    expect(metricById("milk")!.detail(one)).toBe("1 bottle");
    expect(metricById("naps")!.detail(one)).toBe("1 nap");
    expect(metricById("pumped")!.detail(one)).toBe("1 session");
  });
});
