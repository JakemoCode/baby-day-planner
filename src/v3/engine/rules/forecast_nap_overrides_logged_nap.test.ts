import { describe, expect, it } from "vitest";
import { aDay, aRecordedNap } from "../../__tests__/factories";
import { makeDefaultSettings } from "../../firestore/settingsDefaults";
import type { Event } from "../../schemas";
import { projectDay } from "../projectDay";
import { ALL_RULES } from "./index";

describe("R3.1, R3.7: a logged nap that ends inside a forecast nap still anchors the day", () => {
  const settings = makeDefaultSettings("child_test");
  const run = (actuals: Event[]) =>
    projectDay(
      { day: aDay({ wakeTime: 7 * 60 }), settings, actuals, nowMinutes: 7 * 60 },
      { rules: ALL_RULES },
    );
  const logged = (slot: number, start: number, end: number) =>
    aRecordedNap({ id: `recorded_nap_${slot}`, eventKey: `nap_${slot}`, start, end });

  it("bedtime counts from the latest logged nap's end, with that nap's short-nap cut", () => {
    // Naps 1 to 3 end 14:20, so nap_4 is forecast 16:20 to 17:05. Nap 5 is logged 16:30 to 16:50.
    // 16:50 + wake window 6 (120) - short-nap cut (10) = 18:40.
    const out = run([
      logged(1, 8 * 60 + 35, 9 * 60 + 20),
      logged(2, 11 * 60, 11 * 60 + 45),
      logged(3, 13 * 60 + 35, 14 * 60 + 20),
      logged(5, 16 * 60 + 30, 16 * 60 + 50),
    ]);
    expect(out.find((e) => e.eventKey === "bedtime")?.startTime).toBe(18 * 60 + 40);
  });

  it("the window after a short logged nap starts at that nap's end", () => {
    // nap_1 is forecast 8:35 to 9:20. Nap 2 is logged 8:50 to 9:10.
    const out = run([logged(2, 8 * 60 + 50, 9 * 60 + 10)]);
    expect(out.find((e) => e.eventKey === "wake_window_3")?.startTime).toBe(9 * 60 + 10);
  });
});
