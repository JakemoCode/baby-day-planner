/**
 * What the form shows while a save is on its way. The real repository runs over a stand-in for the
 * SDK that keeps its rule: a transaction shows only once the SDK has heard it back.
 * `tests/integration/hooks/useV3Settings.test.tsx` runs the same on the emulator.
 */

import { beforeEach, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { aSettings } from "../__tests__/factories";
import type * as DaySave from "../repositories/daySave";
import type { Settings } from "../schemas";
import { useSettingsForm } from "./useSettingsForm";

const sdk = vi.hoisted(() => ({
  cache: null as unknown,
  watching: new Set<(snap: unknown) => void>(),
  asking: new Set<(snap: unknown) => void>(),
  steps: [] as { land: () => void; refuse: (e: Error) => void }[],
}));
const snapOf = (doc: unknown) => ({ exists: () => true, data: () => doc });

vi.mock("@/lib/firebase/client", () => ({ db: {}, auth: {} }));
vi.mock("../repositories/refs", () => ({ settingsRef: () => "settings", daysRef: () => "days" }));
vi.mock("firebase/firestore", () => ({
  query: () => "a query",
  where: () => undefined,
  onSnapshot: (target: unknown, ...rest: unknown[]) => {
    const cb = rest.find((r) => typeof r === "function") as (snap: unknown) => void;
    const list = target === "settings" ? sdk.watching : sdk.asking;
    list.add(cb);
    cb(target === "settings" ? snapOf(sdk.cache) : { metadata: { fromCache: true } });
    return () => list.delete(cb);
  },
}));
vi.mock("../repositories/daySave", () => ({
  saveDay: (..._args: Parameters<typeof DaySave.saveDay>) =>
    new Promise<void>((land, refuse) => void sdk.steps.push({ land, refuse })),
}));

const every = (minutes: number) => aSettings({ defaultBottleIntervalMinutes: minutes });
/** An older doc on its way when the save landed. */
const hear = (doc: Settings) =>
  act(async () => {
    sdk.cache = doc;
    sdk.watching.forEach((cb) => cb(snapOf(doc)));
  });
/** The SDK is level with the server, which has `doc`. */
const catchUp = async (doc: Settings) => {
  await hear(doc);
  await act(async () => sdk.asking.forEach((cb) => cb({ metadata: { fromCache: false } })));
};

beforeEach(() => {
  sdk.cache = every(180);
  sdk.watching.clear();
  sdk.asking.clear();
  sdk.steps.length = 0;
});

function openForm() {
  const { result, unmount } = renderHook(() => useSettingsForm("child-1"));
  return {
    leave: unmount,
    shown: () => result.current.settings?.defaultBottleIntervalMinutes,
    save: (minutes: number) => {
      let saved!: Promise<void>;
      act(() => void (saved = result.current.save(every(minutes))));
      return saved;
    },
  };
}
const land = (i: number, saved: Promise<void>) =>
  act(async () => {
    sdk.steps[i]!.land();
    await saved;
  });

it("shows a typed value until the server's own copy has it, then the other phone's", async () => {
  const form = openForm();
  const first = form.save(2);
  const last = form.save(21);
  expect(form.shown()).toBe(21);
  await land(0, first);
  await catchUp(every(2));
  expect(form.shown(), "the first save heard back").toBe(21);
  await land(1, last);
  expect(form.shown(), "landed, and not heard back").toBe(21);
  await hear(every(2));
  expect(form.shown(), "an older snapshot").toBe(21);
  await catchUp(every(21));
  expect(form.shown()).toBe(21);
  await hear(every(2));
  expect(form.shown(), "the other phone's change").toBe(2);
});

it("a value put back stays put back when both saves land before a snapshot", async () => {
  const form = openForm();
  const first = form.save(2);
  const last = form.save(180);
  await land(0, first);
  await land(1, last);
  await hear(every(2));
  expect(form.shown()).toBe(180);
});

it("shows the other phone's change that came with the answer", async () => {
  const form = openForm();
  const saved = form.save(21);
  await land(0, saved);
  await catchUp(every(180));
  expect(form.shown()).toBe(180);
});

it("a save on its way when the form is left shows when it opens again", async () => {
  const before = openForm();
  const saved = before.save(150);
  before.leave();
  const form = openForm();
  expect(form.shown()).toBe(150);
  await land(0, saved);
  await catchUp(every(150));
  expect(form.shown()).toBe(150);
});

it("a refused save goes back to the one that landed before it", async () => {
  const form = openForm();
  const landed = form.save(150);
  await land(0, landed);
  const refused = form.save(21);
  await act(async () => {
    sdk.steps[1]!.refuse(new Error("denied"));
    await expect(refused).rejects.toThrow("denied");
  });
  await catchUp(every(150));
  expect(form.shown()).toBe(150);
});
