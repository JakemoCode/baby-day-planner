import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { aSettings } from "../__tests__/factories";
import type { Settings } from "../schemas";
import { useV3Settings } from "./useV3Settings";

const server = vi.hoisted(() => ({
  deliver: (_: unknown) => {},
  saves: [] as { land: () => void; refuse: (e: Error) => void }[],
}));
vi.mock("@/lib/firebase/client", () => ({ db: {} }));
vi.mock("../repositories/settings", () => ({
  watchSettings: (_db: unknown, _child: string, onChange: (s: unknown) => void) => {
    server.deliver = onChange;
    return () => {};
  },
  saveSettings: () => new Promise<void>((land, refuse) => void server.saves.push({ land, refuse })),
}));

const every = (minutes: number): Settings => aSettings({ defaultBottleIntervalMinutes: minutes });

beforeEach(() => {
  vi.useFakeTimers();
  server.saves.length = 0;
});
afterEach(() => vi.useRealTimers());

function openForm() {
  const { result } = renderHook(() => useV3Settings("child-1"));
  act(() => server.deliver(every(180)));
  return {
    save: (minutes: number) => {
      let saved!: Promise<void>;
      act(() => void (saved = result.current.save(every(minutes))));
      return saved;
    },
    shown: () => result.current.settings?.defaultBottleIntervalMinutes,
  };
}

it("shows a typed value at once, and through an older one arriving from the server", async () => {
  const form = openForm();
  void form.save(2);
  const last = form.save(21);
  expect(form.shown()).toBe(21);
  act(() => server.deliver(every(2)));
  expect(form.shown()).toBe(21);
  await act(async () => {
    server.saves.forEach((s) => s.land());
    await last;
  });
  act(() => server.deliver(every(21)));
  expect(form.shown()).toBe(21);
  act(() => server.deliver(every(150)));
  act(() => void vi.advanceTimersByTime(1000));
  expect(form.shown(), "the other phone's change").toBe(150);
});

it("shows the other phone's change that arrives before this phone's save settles", async () => {
  const form = openForm();
  const saved = form.save(21);
  act(() => server.deliver(every(21)));
  act(() => server.deliver(every(150)));
  await act(async () => {
    server.saves[0]!.land();
    await saved;
  });
  act(() => void vi.advanceTimersByTime(1000));
  expect(form.shown()).toBe(150);
});

it("keeps a typed value through the other phone's change, until its own save lands", async () => {
  const form = openForm();
  const saved = form.save(21);
  act(() => server.deliver(every(150)));
  act(() => void vi.advanceTimersByTime(5000));
  expect(form.shown()).toBe(21);
  await act(async () => {
    server.saves[0]!.land();
    await saved;
  });
  act(() => server.deliver(every(21)));
  expect(form.shown()).toBe(21);
});

it("takes the other phone's change when it matches an earlier save of this phone's", async () => {
  const form = openForm();
  const first = form.save(2);
  const last = form.save(21);
  act(() => server.deliver(every(2)));
  act(() => server.deliver(every(21)));
  await act(async () => {
    server.saves.forEach((s) => s.land());
    await Promise.all([first, last]);
  });
  act(() => server.deliver(every(2)));
  act(() => void vi.advanceTimersByTime(1000));
  expect(form.shown()).toBe(2);
});

it("goes back to the stored value when the save is refused", async () => {
  const form = openForm();
  const saved = form.save(21);
  await act(async () => {
    server.saves[0]!.refuse(new Error("denied"));
    await expect(saved).rejects.toThrow("denied");
  });
  expect(form.shown()).toBe(180);
});

it("keeps a saved value while its snapshot is still on its way", async () => {
  const form = openForm();
  const first = form.save(2);
  const last = form.save(21);
  await act(async () => {
    server.saves.forEach((s) => s.land());
    await Promise.all([first, last]);
  });
  act(() => void vi.advanceTimersByTime(5000));
  expect(form.shown()).toBe(21);
  act(() => server.deliver(every(2)));
  expect(form.shown(), "the first save's snapshot").toBe(21);
  act(() => server.deliver(every(21)));
  act(() => server.deliver(every(150)));
  act(() => void vi.advanceTimersByTime(1000));
  expect(form.shown(), "the other phone's change").toBe(150);
});
