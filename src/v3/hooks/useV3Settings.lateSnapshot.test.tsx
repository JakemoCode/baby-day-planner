/**
 * Wake windows are one setting, written whole from what the form shows. Two are changed, both saves
 * land, and the snapshot of the second is slow. A third edit must not put the second one back.
 */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { aSettings } from "../__tests__/factories";
import type * as SettingsRepo from "../repositories/settings";
import type { Settings } from "../schemas";
import { useV3Settings } from "./useV3Settings";

const server = vi.hoisted(() => ({
  doc: null as unknown,
  deliver: (_: unknown) => {},
}));
vi.mock("@/lib/firebase/client", () => ({ db: {}, auth: {} }));
vi.mock("../repositories/daySave", () => ({
  // The server takes each save at once. Only its snapshot is late.
  saveDay: async (_db: unknown, _child: string, _day: unknown, change: { settings: object }) => {
    server.doc = { ...(server.doc as object), ...change.settings };
  },
}));
vi.mock("../repositories/settings", async (original) => ({
  ...(await original<typeof SettingsRepo>()),
  watchSettings: (_db: unknown, _child: string, onChange: (s: unknown) => void) => {
    server.deliver = onChange;
    return () => {};
  },
}));

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it("a third wake window edit keeps the second, whose snapshot is still on its way", async () => {
  server.doc = aSettings({ wakeWindowsMinutes: [100, 110, 120] });
  const { result } = renderHook(() => useV3Settings("child-1"));
  act(() => server.deliver(server.doc));
  // As WakeWindowsRow does: the whole list, from what the form shows.
  const setWindow = (i: number, minutes: number) =>
    act(async () => {
      const shown = result.current.settings!;
      const wakeWindowsMinutes = shown.wakeWindowsMinutes.map((m, j) => (j === i ? minutes : m));
      await result.current.save({ ...shown, wakeWindowsMinutes });
    });

  await setWindow(0, 91);
  const afterFirst = server.doc;
  await setWindow(1, 92);
  act(() => server.deliver(afterFirst)); // the first save's snapshot; the second's is slow
  act(() => void vi.advanceTimersByTime(1500));
  await setWindow(2, 93);

  expect((server.doc as Settings).wakeWindowsMinutes, "the second edit was undone").toEqual([
    91, 92, 93,
  ]);
});
