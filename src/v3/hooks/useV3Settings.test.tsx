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
  expect(form.shown()).toBe(2);
});

it("takes the other phone's change when it matches an earlier save of this phone's, before the last one settles", async () => {
  const form = openForm();
  const first = form.save(2);
  const last = form.save(21);
  act(() => server.deliver(every(2)));
  act(() => server.deliver(every(21)));
  act(() => server.deliver(every(2)));
  await act(async () => {
    server.saves.forEach((s) => s.land());
    await Promise.all([first, last]);
  });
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
  expect(form.shown(), "the other phone's change").toBe(150);
});

it("keeps the last value typed when it was also typed before, until the other phone's change", async () => {
  const form = openForm();
  const saves = [form.save(21), form.save(150), form.save(21)];
  act(() => server.deliver(every(21)));
  await act(async () => {
    server.saves.forEach((s) => s.land());
    await Promise.all(saves);
  });
  expect(form.shown()).toBe(21);
  act(() => server.deliver(every(150)));
  expect(form.shown()).toBe(150);
});

it("knows an older save of its own when the server returns the keys in another order", async () => {
  const form = openForm();
  const saves = [form.save(2), form.save(21)];
  await act(async () => {
    server.saves.forEach((s) => s.land());
    await Promise.all(saves);
  });
  const reversed = (value: unknown): unknown =>
    Array.isArray(value)
      ? value.map(reversed)
      : value !== null && typeof value === "object"
        ? Object.fromEntries(
            Object.entries(value)
              .reverse()
              .map(([k, v]) => [k, reversed(v)]),
          )
        : value;
  act(() => server.deliver(reversed(every(2))));
  expect(form.shown()).toBe(21);
});
