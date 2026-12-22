/**
 * Seam test (R3.11, DOMAIN.md §3): at 13:00 the engine has auto-promoted the
 * 12:30 nap_2 to "recorded", so the dashboard reads it as in progress and counts
 * it in today's nap total. The household taps it and skips it. Wires the rendered
 * event through the drawer policy and the suppression matcher, then the real
 * projectDay and renderProjection, into the dashboard's stats helpers.
 */

import { describe, expect, it } from "vitest";
import type { Firestore } from "firebase/firestore";
import { projectDay } from "../engine/projectDay";
import { ALL_RULES } from "../engine/rules";
import { renderProjection } from "../ui/renderProjection";
import { drawerDestructiveAction } from "../components/shared/drawerDeletePolicy";
import { useDayDrawerSuppressions } from "../hooks/useDayDrawerSuppressions";
import { comingUp, napTotals } from "../components/Dashboard/dashboardStats";
import { isInProgress } from "../lib/effectiveEnd";
import { isRenderSynthetic } from "../lib/syntheticEvents";
import { aDay, aRecordedNap, aSettings } from "./factories";
import { withRealizeTag } from "../lib/realizeForecast";
import type { Event } from "../schemas";

// wake 07:00, WWs [120,150,180], 60-min naps: nap_1 09:00, nap_2 12:30, nap_3 16:30.
const NOW = 13 * 60;
const settings = aSettings({ wakeWindowsMinutes: [120, 150, 180], defaultNapLengthMinutes: 60 });

function dashboardView(suppressedNapKeys: string[]): Event[] {
  const day = aDay({ wakeTime: 7 * 60, suppressedNapKeys });
  const events = projectDay({ day, settings, actuals: [], nowMinutes: NOW }, { rules: ALL_RULES });
  return renderProjection(events, settings, NOW);
}

const inProgressNap = (view: Event[]) =>
  view.find((e) => e.type === "nap" && !isRenderSynthetic(e) && isInProgress(e, settings, NOW));

describe("seam: skip an auto-promoted nap → dashboard moves on to the next real sleep", () => {
  it("before the skip, nap_2 reads as in progress and counts toward today's naps", () => {
    const view = dashboardView([]);
    expect(inProgressNap(view)?.eventKey).toBe("nap_2");
    expect(napTotals(view, NOW)).toEqual({ count: 2, totalMinutes: 90 });
  });

  it("the tapped nap offers Delete and routes to the nap suppression keyed by its slot", () => {
    const nap2 = dashboardView([]).find((e) => e.eventKey === "nap_2" && !isRenderSynthetic(e))!;
    expect(drawerDestructiveAction(nap2, { mode: "edit", hasOnDelete: true })).toBe("delete");
    const matching = useDayDrawerSuppressions({} as Firestore, "child_test", "day_test").filter(
      (s) => s.matches(nap2),
    );
    expect(matching).toHaveLength(1);
  });

  it("after the skip, nothing renders for nap_2, totals drop it and the next sleep is nap_3", () => {
    const view = dashboardView(["nap_2"]);
    expect(view.filter((e) => e.eventKey === "nap_2")).toEqual([]);
    expect(inProgressNap(view)).toBeUndefined();
    expect(napTotals(view, NOW)).toEqual({ count: 1, totalMinutes: 60 });
    const next = comingUp(view, NOW).find((e) => e.type === "nap" || e.type === "bedtime");
    expect([next?.eventKey, next?.startTime]).toEqual(["nap_3", 16 * 60 + 30]);
  });
});

describe("seam: after deleting nap_2 the FAB re-adds the nap into the slot the cascade expects (R3.12)", () => {
  it("a 12:50 FAB nap records as nap_3 and the day re-flows in slot order", () => {
    const day = aDay({ wakeTime: 7 * 60, suppressedNapKeys: ["nap_2"] });
    const before = projectDay(
      { day, settings, actuals: [], nowMinutes: NOW },
      { rules: ALL_RULES },
    );
    const template = aRecordedNap({ id: "nap_9b2c", eventKey: "nap_4", start: NOW, end: NOW + 45 });
    const saved = withRealizeTag({
      mode: "create",
      source: template,
      saved: aRecordedNap({
        id: "nap_9b2c",
        eventKey: "nap_4",
        start: 12 * 60 + 50,
        end: 13 * 60 + 35,
      }),
      projection: before,
      nowMinutes: NOW,
      intervalMinutes: 180,
    });
    expect([saved.eventKey, saved.id]).toEqual(["nap_3", "recorded_nap_3"]);

    const after = projectDay(
      { day, settings, actuals: [saved], nowMinutes: NOW },
      { rules: ALL_RULES },
    );
    const naps = after.filter((e) => e.type === "nap" && !isRenderSynthetic(e));
    const inTimeOrder = [...naps].sort((a, b) => a.startTime - b.startTime).map((e) => e.eventKey);
    expect(inTimeOrder).toEqual(naps.map((e) => e.eventKey));
    expect(inTimeOrder.slice(0, 2)).toEqual(["nap_1", "nap_3"]);
    const ww2 = after.find((e) => e.eventKey === "wake_window_2");
    expect([ww2?.startTime, ww2?.endTime]).toEqual([10 * 60, 12 * 60 + 50]);
  });
});
