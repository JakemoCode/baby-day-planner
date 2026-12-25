/**
 * Seam test: last night's day stays on screen for up to a minute after midnight, and the drawer
 * must judge its bottles by that day, whose times have all passed.
 */

import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { makeDefaultSettings } from "../firestore/settingsDefaults";
import { projectDay } from "../engine/projectDay";
import { useDrawer } from "../hooks/useDrawer";
import { applyChange, closeDay, type DayState } from "../lib/fixPast";
import { aDay } from "./factories";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 4, 8, 23, 59));
});
afterEach(() => void vi.useRealTimers());

it("a passed forecast deleted in the minute after midnight is not in History", async () => {
  let state: DayState = {
    day: aDay({ wakeTime: 420, date: "2026-05-08" }),
    stored: [],
    settings: makeDefaultSettings("child_test"),
  };
  const END = 23 * 60 + 59; // What `saveDay` gives the step for a day that is over.
  const shown = projectDay({ ...state, actuals: state.stored, nowMinutes: END });
  const last = shown
    .filter((e) => e.type === "bottle" && e.eventKey !== "bottle_dream")
    .sort((a, b) => b.startTime - a.startTime)[0]!;
  const { result } = renderHook(() =>
    useDrawer({
      saveEvent: () => {},
      deleteEvent: (id) => void (state = applyChange(state, { kind: "delete", ids: [id] }, END)),
      projection: shown,
      dayDate: state.day.date,
    }),
  );
  act(() => result.current.openEdit(last));

  vi.setSystemTime(new Date(2026, 4, 9, 0, 0, 20));
  await act(async () => result.current.onDelete(last));

  expect(result.current.drawer.open, "the drawer closes as if it had deleted").toBe(false);
  const history = closeDay(state).stored.map((e) => e.startTime);
  expect(history, "the deleted bottle").not.toContain(last.startTime);
});
