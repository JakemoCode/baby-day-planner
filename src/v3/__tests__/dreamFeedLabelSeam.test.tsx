/**
 * Seam test for DOMAIN.md §5: "Dream Feed" is a render-time label and is never saved. The REAL drawer and
 * useDrawer write into a store keyed by doc id, over the REAL projectDay and
 * renderProjection, on a new household's settings with dream feed switched on.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { DrawerShell } from "../components/shared/DrawerShell";
import { buildCreateTemplate } from "../components/shared/createEventTemplate";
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

  const find = (match: (e: Event) => boolean) => {
    const found = shown().find(match);
    if (!found) throw new Error(`not shown: ${shown().map((e) => `${e.type}@${e.startTime}`)}`);
    return found;
  };
  const addBottle = (time: string) =>
    saveInDrawer(
      (d) =>
        d.openCreate(
          buildCreateTemplate({
            type: "bottle",
            dayId: DAY.id,
            actuals: [...stored.values()],
            settings: SETTINGS,
            nowMinutes: NOW,
            projected: shown(),
          }),
        ),
      { "Start time": time },
    );
  const editBottleAt = (startTime: number, fields: Record<string, string>) =>
    saveInDrawer(
      (d) => d.openEdit(find((e) => e.type === "bottle" && e.startTime === startTime)),
      fields,
    );
  const setBedtime = (time: string) =>
    saveInDrawer((d) => d.openEdit(find((e) => e.type === "bedtime")), { "Start time": time });
  const labelAt = (startTime: number) =>
    find((e) => e.type === "bottle" && e.startTime === startTime).label;
  const storedBottleLabels = () =>
    [...stored.values()].filter((e) => e.type === "bottle").map((e) => e.label);

  return { addBottle, editBottleAt, setBedtime, labelAt, storedBottleLabels };
}

describe("seam: bedtime moved past a bottle that was showing Dream Feed (DOMAIN §5)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 4, 8, 19, 30));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const BOTTLE_AT = 19 * 60;

  it("saves the number the bottle was added with, not the label it was showing", async () => {
    const day = openDay();
    await day.setBedtime("18:30");
    await day.addBottle("19:00");
    const added = day.storedBottleLabels();
    expect(day.labelAt(BOTTLE_AT)).toBe("Dream Feed");

    await day.editBottleAt(BOTTLE_AT, { "Amount (oz)": "4" });
    expect(day.storedBottleLabels()).toEqual(added);
    expect(day.labelAt(BOTTLE_AT)).toBe("Dream Feed");

    await day.editBottleAt(BOTTLE_AT, { "Start time": "19:05" });
    expect(day.storedBottleLabels()).toEqual(added);
  });

  it("shows an ordinary bottle once bedtime is moved past it", async () => {
    const day = openDay();
    await day.setBedtime("18:30");
    await day.addBottle("19:00");
    await day.editBottleAt(BOTTLE_AT, { "Amount (oz)": "4" });

    await day.setBedtime("19:15");

    // 7:10, 10:10 and 13:10 are forecast; this feed stands in for the 16:10 one.
    expect(day.labelAt(BOTTLE_AT)).toBe("Bottle 4");
  });

  it("keeps the label on the forecast dream-feed slot itself, which is that feed", async () => {
    const day = openDay();
    await day.setBedtime("18:30");

    await day.editBottleAt(SETTINGS.dreamFeedTime, { "Amount (oz)": "4" });

    expect(day.storedBottleLabels()).toEqual(["Dream Feed"]);
  });
});
