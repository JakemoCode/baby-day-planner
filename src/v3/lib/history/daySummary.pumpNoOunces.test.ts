import { describe, expect, it } from "vitest";
import { aDay, aSettings } from "@/v3/__tests__/factories";
import { projectDay } from "@/v3/engine/projectDay";
import { formToEvent } from "@/v3/components/shared/formToEvent";
import { pumpTotals } from "@/v3/components/Dashboard/dashboardStats";
import { recordedIdForEvent } from "@/v3/lib/eventConventions";
import { summarizeDay } from "@/v3/lib/history/daySummary";
import { metricById } from "@/v3/lib/history/metrics";

describe("a pump saved with no ounces", () => {
  it("is no pump in History either, once the day is archived", () => {
    const settings = aSettings();
    const day = aDay({ wakeTime: 7 * 60, date: "2026-12-21" });
    const forecast = projectDay({ day, settings, actuals: [], nowMinutes: 14 * 60 }).find(
      (e) => e.id === "proj_pump_14:30",
    )!;
    // The drawer's Save after only the time moved: it writes 0 and 0 for the volumes.
    const saved = formToEvent(
      {
        startTime: 16 * 60,
        endTime: 16 * 60 + 25,
        amountOz: undefined,
        owner: forecast.owner,
        label: forecast.label,
        pumpVolumeOz: { left: 0, right: 0 },
      },
      forecast,
      14 * 60,
    );
    const doc = { ...saved, id: recordedIdForEvent(saved) };

    // The dashboard, that same evening.
    expect(pumpTotals([doc], 20 * 60)).toEqual({ count: 0, oz: 0 });

    // History, the next day.
    const summary = summarizeDay({ ...day, status: "archived" }, [doc]);
    const pumped = metricById("pumped")!;
    expect(
      { count: summary.pumpCount, value: pumped.value(summary), detail: pumped.detail(summary) },
      "History reports a session and charts 0 oz for a pump the dashboard does not count",
    ).toEqual({ count: 0, value: null, detail: null });
  });
});
