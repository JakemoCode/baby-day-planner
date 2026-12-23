/**
 * Seam test: a drawer save must not store "Dream Feed" on an ordinary bottle whose doc the
 * other phone deleted while the drawer was open. saveEvent then writes the doc again.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { projectDay } from "../engine/projectDay";
import { forecastIntervalMinutes } from "../engine/bottleIntervalRules";
import { makeDefaultSettings } from "../firestore/settingsDefaults";
import { useDrawer } from "../hooks/useDrawer";
import { recordedLifecycle } from "../lifecycle";
import { NO_OWNER, type Event } from "../schemas";
import { renderProjection } from "../ui/renderProjection";
import { aDay } from "./factories";

const NOW = 19 * 60 + 30;
const DAY = aDay({ wakeTime: 7 * 60 });
const SETTINGS = { ...makeDefaultSettings("child_test"), dreamFeedEnabled: true };

const BEDTIME: Event = {
  id: "recorded_bedtime",
  dayId: DAY.id,
  eventKey: "bedtime",
  type: "bedtime",
  kind: "block",
  label: "Bedtime",
  startTime: 18 * 60 + 30,
  endTime: 31 * 60,
  hasPutdown: false,
  owner: NO_OWNER,
  lifecycle: recordedLifecycle(NOW),
};
const BOTTLE: Event = {
  id: "bottle_added_by_hand",
  dayId: DAY.id,
  eventKey: "bottle_5",
  type: "bottle",
  kind: "instant",
  label: "Bottle 5",
  startTime: 19 * 60,
  amountOz: 5,
  hasPutdown: false,
  owner: NO_OWNER,
  lifecycle: recordedLifecycle(NOW),
};

const project = (actuals: Event[]) =>
  renderProjection(
    projectDay({ day: DAY, settings: SETTINGS, actuals, nowMinutes: NOW }),
    SETTINGS,
    NOW,
  );

describe("seam: a bottle showing Dream Feed is deleted elsewhere while its drawer is open", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 4, 8, 19, 30));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("the save does not store the render-only label", async () => {
    const saveEvent = vi.fn<(e: Event) => void>();
    const { result, rerender } = renderHook(
      ({ actuals }: { actuals: Event[] }) =>
        useDrawer({
          saveEvent,
          deleteOptimistic: vi.fn(),
          forecast: {
            projection: project(actuals),
            intervalMinutes: forecastIntervalMinutes(SETTINGS),
            projectWithout: (id) => project(actuals.filter((e) => e.id !== id)),
          },
        }),
      { initialProps: { actuals: [BEDTIME, BOTTLE] } },
    );
    const shown = project([BEDTIME, BOTTLE]).find((e) => e.id === BOTTLE.id)!;
    expect(shown.label).toBe("Dream Feed");
    act(() => result.current.openEdit(shown));

    rerender({ actuals: [BEDTIME] });
    await act(async () => result.current.onSave({ ...shown, amountOz: 4 }));

    expect(saveEvent).toHaveBeenCalledTimes(1);
    expect(saveEvent.mock.calls[0]![0].label).not.toBe("Dream Feed");
  });
});
