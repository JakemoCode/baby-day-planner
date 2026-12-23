/**
 * Seam test: editing a bottle that shows "Dream Feed" must not store a number that is not the
 * bottle's own. History renders the stored label (ArchivedDayView skips renderProjection).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { DrawerShell } from "../components/shared/DrawerShell";
import { projectDay } from "../engine/projectDay";
import { forecastIntervalMinutes } from "../engine/bottleIntervalRules";
import { makeDefaultSettings } from "../firestore/settingsDefaults";
import { useDrawer, type UseDrawerResult } from "../hooks/useDrawer";
import { renderProjection } from "../ui/renderProjection";
import { aDay } from "./factories";
import type { Event } from "../schemas";

const NOW = 19 * 60 + 30;
const DAY = aDay({ wakeTime: 7 * 60 });
const SETTINGS = { ...makeDefaultSettings("child_test"), dreamFeedEnabled: true };

function openDay() {
  const stored = new Map<string, Event>();
  const project = (actuals: Event[]) =>
    renderProjection(
      projectDay({ day: DAY, settings: SETTINGS, actuals, nowMinutes: NOW }),
      SETTINGS,
      NOW,
    );
  const shown = () => project([...stored.values()]);
  const find = (match: (e: Event) => boolean) => {
    const found = shown().find(match);
    if (!found) throw new Error(`not shown: ${shown().map((e) => `${e.type}@${e.startTime}`)}`);
    return found;
  };

  const saveInDrawer = async (
    open: (drawer: UseDrawerResult) => void,
    fields: Record<string, string>,
  ) => {
    let api!: UseDrawerResult;
    function Page() {
      api = useDrawer({
        saveEvent: (e) => void stored.set(e.id, { ...stored.get(e.id), ...e }),
        deleteOptimistic: (id) => void stored.delete(id),
        forecast: {
          projection: shown(),
          intervalMinutes: forecastIntervalMinutes(SETTINGS),
          projectWithout: (id) => project([...stored.values()].filter((e) => e.id !== id)),
        },
      });
      return (
        <DrawerShell
          drawer={api.drawer}
          settings={SETTINGS}
          day={DAY}
          nowMinutes={NOW}
          projected={shown()}
          onSave={api.onSave}
          onDelete={api.onDelete}
          onCancel={api.close}
        />
      );
    }
    render(<Page />);
    act(() => open(api));
    for (const [label, value] of Object.entries(fields)) {
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    }
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save" })));
    cleanup();
  };

  const editBottleAt = (startTime: number, fields: Record<string, string>) =>
    saveInDrawer(
      (d) => d.openEdit(find((e) => e.type === "bottle" && e.startTime === startTime)),
      fields,
    );
  const setBedtime = (time: string) =>
    saveInDrawer((d) => d.openEdit(find((e) => e.type === "bedtime")), { "Start time": time });
  const shownLabelAt = (startTime: number) =>
    find((e) => e.type === "bottle" && e.startTime === startTime).label;
  const storedLabelAt = (startTime: number) =>
    [...stored.values()].find((e) => e.type === "bottle" && e.startTime === startTime)?.label;

  return { editBottleAt, setBedtime, shownLabelAt, storedLabelAt };
}

describe("seam: the number stored for a bottle that shows Dream Feed", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 4, 8, 19, 30));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("an amount edit stores the number on screen, not the key slot, for a logged forecast", async () => {
    const day = openDay();
    await day.setBedtime("18:30");
    // The 7:10 and 10:10 feeds are left as forecast; the 13:10 one is logged.
    await day.editBottleAt(13 * 60 + 10, { "Amount (oz)": "4" });
    // The 16:10 feed really happened at 19:00: the day's fourth bottle.
    await day.editBottleAt(16 * 60 + 10, { "Start time": "19:00" });
    expect(day.storedLabelAt(19 * 60)).toBe("Bottle 4");
    expect(day.shownLabelAt(19 * 60)).toBe("Dream Feed");

    await day.editBottleAt(19 * 60, { "Amount (oz)": "5" });

    // Fifth on screen: the 16:10 forecast is back, since a post-bedtime feed absorbs none.
    expect(day.storedLabelAt(19 * 60)).toBe("Bottle 5");
  });
});
