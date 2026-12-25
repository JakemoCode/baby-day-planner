/**
 * Seam test: "Yes, change to bedtime" on a logged nap deletes the nap, then saves a bedtime from the
 * same open drawer. The real drawer hook writes through the real step.
 */

import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { makeDefaultSettings } from "../firestore/settingsDefaults";
import { useDrawer } from "../hooks/useDrawer";
import { applyChange, type DayState } from "../lib/fixPast";
import { aDay, aRecordedBedtime, aRecordedNap } from "./factories";

const NOW = 18 * 60 + 30;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 4, 8, 18, 30));
});
afterEach(() => void vi.useRealTimers());

it("a logged nap changed to bedtime leaves the bedtime, and no nap", async () => {
  const nap = aRecordedNap({ id: "recorded_nap_4", eventKey: "nap_4", start: 1080, end: 1110 });
  let state: DayState = {
    day: aDay({ wakeTime: 420 }),
    stored: [nap],
    settings: makeDefaultSettings("child_test"),
  };
  const { result } = renderHook(() =>
    useDrawer({
      saveEvent: (event, source) => {
        state = applyChange(state, { kind: "save", event, ...(source ? { source } : {}) }, NOW);
      },
      deleteEvent: (id) => {
        state = applyChange(state, { kind: "delete", ids: [id] }, NOW);
      },
    }),
  );
  act(() => result.current.openEdit(nap));
  const opened = result.current;
  await act(async () => {
    await opened.onDelete(nap);
    await opened.onSave(aRecordedBedtime({ id: "recorded_bedtime", start: 1080, end: 1860 }));
  });
  const sleeps = state.stored.filter((e) => e.type !== "bottle");
  expect(sleeps.map((e) => [e.id, e.type, e.startTime])).toEqual([
    ["recorded_bedtime", "bedtime", 1080],
  ]);
});
