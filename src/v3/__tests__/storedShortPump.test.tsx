import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@/test-utils";
import { EventEditDrawerV3 } from "../components/shared/EventEditDrawerV3";
import { formToEvent } from "../components/shared/formToEvent";
import { projectDay } from "../engine/projectDay";
import { ALL_RULES } from "../engine/rules";
import { withV3EventDefaults } from "../firestore/eventDefaults";
import { recordedIdForEvent } from "../lib/eventConventions";
import { aDay, aSettings } from "./factories";

describe("a pump logged while its length was stored as 0.4", () => {
  it("still opens in a drawer that can save its volumes", async () => {
    const settings = aSettings({ pumpTimes: [{ time: 480, durationMinutes: 0.4 }] });
    const nowMinutes = 9 * 60;
    // Unrepaired settings, as the engine saw them when this pump was logged.
    const forecast = projectDay(
      { day: aDay({ wakeTime: 7 * 60 }), settings, actuals: [], nowMinutes },
      { rules: [...ALL_RULES] },
    ).find((e) => e.type === "pump")!;
    const saved = formToEvent(
      {
        startTime: forecast.startTime,
        endTime: forecast.endTime,
        amountOz: undefined,
        owner: forecast.owner,
        label: forecast.label,
      },
      forecast,
      nowMinutes,
    );
    expect(Number.isInteger(saved.startTime)).toBe(true); // so the create rule took it
    expect(saved.endTime).toBeGreaterThan(saved.startTime); // so the drawer took it

    const onSave = vi.fn();
    render(
      <EventEditDrawerV3
        open
        mode="edit"
        event={withV3EventDefaults({ ...saved, id: recordedIdForEvent(saved) })}
        owners={settings.owners}
        nowMinutes={nowMinutes}
        bedtimeThreshold={settings.bedtimeThreshold}
        defaultWakeTime={settings.defaultWakeTime}
        onSave={onSave}
        onCancel={() => {}}
      />,
    );
    fireEvent.change(screen.getByLabelText("Left"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
  });
});
