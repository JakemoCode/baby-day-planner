import { describe, expect, it } from "vitest";
import { formToEvent } from "../components/shared/formToEvent";
import { projectDay } from "../engine/projectDay";
import { ALL_RULES } from "../engine/rules";
import { withV3EventDefaults } from "../firestore/eventDefaults";
import { normalizeSettingsDoc } from "../firestore/settingsDefaults";
import { recordedIdForEvent } from "../lib/eventConventions";
import type { Event, Settings } from "../schemas";
import { aDay, aSettings } from "./factories";

const day = aDay({ wakeTime: 7 * 60 });

function nextNap(settings: Settings, actuals: Event[], nowMinutes: number, eventKey: string) {
  return projectDay({ day, settings, actuals, nowMinutes }, { rules: [...ALL_RULES] }).find(
    (e) => e.eventKey === eventKey && e.type === "nap",
  )!;
}

/** What the drawer saves when the forecast is logged without changing its times. */
function logged(nap: Event, nowMinutes: number): Event {
  const saved = formToEvent(
    {
      startTime: nap.startTime,
      endTime: nap.endTime,
      amountOz: undefined,
      owner: nap.owner,
      label: nap.label,
    },
    nap,
    nowMinutes,
  );
  return { ...saved, id: recordedIdForEvent(saved) };
}

describe("a nap logged while the nap length was stored as 45.5", () => {
  it("does not leave the next nap with a start time the rules refuse", () => {
    const raw = aSettings({ defaultNapLengthMinutes: 45.5 });
    // Unrepaired settings, as the engine saw them when this nap was logged.
    const first = logged(nextNap(raw, [], 9 * 60, "nap_1"), 9 * 60);
    expect(Number.isInteger(first.startTime)).toBe(true); // so the create rule took it

    // Both docs are now read through their defaulters.
    const settings = normalizeSettingsDoc(raw);
    const stored = withV3EventDefaults(first);
    const second = logged(nextNap(settings, [stored], 11 * 60, "nap_2"), 11 * 60);
    expect(second.startTime % 1).toBe(0);
  });
});
