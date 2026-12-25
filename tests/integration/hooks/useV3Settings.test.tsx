// @vitest-environment jsdom
/**
 * Seam test: real Firestore emulator → real settings repo → useV3Settings →
 * withV3SettingsDefaults. settingsDefaults.test.ts covers the defaulter in
 * isolation; this proves the hook→repo→defaulter wiring with real data.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { disableNetwork, enableNetwork, type Firestore } from "firebase/firestore";
import { ALLOWED_USER, seedAllowedUser, startTestEnv } from "../firestore-test-utils";
import { getSettings, saveSettings } from "../../../src/v3/repositories/settings";
import { makeDefaultSettings } from "../../../src/v3/firestore/settingsDefaults";
import type { Settings } from "../../../src/v3/schemas";
import { useSettingsForm } from "../../../src/v3/hooks/useSettingsForm";
import { useV3Settings } from "../../../src/v3/hooks/useV3Settings";

let testDb: Firestore;

// Point the Firebase singleton at the emulator db. Getter defers resolution to
// call time so beforeAll can populate `testDb` before the hoisted mock is read.
vi.mock("@/lib/firebase/client", () => ({
  get db() {
    return testDb;
  },
  auth: { currentUser: null },
}));

// ---------------------------------------------------------------------------
// Emulator lifecycle
// ---------------------------------------------------------------------------

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await startTestEnv();
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  // The emulator can answer 500 while it is still dropping the last test's client.
  await vi.waitFor(() => env.clearFirestore());
  await seedAllowedUser(env, ALLOWED_USER.uid, ["child-1"]);
  const ctx = env.authenticatedContext(ALLOWED_USER.uid, { email: ALLOWED_USER.email });
  testDb = ctx.firestore() as unknown as Firestore;
});

/** Minimal doc that omits bottleChain/owners/daycare so the defaulter must fill them. */
const minimalSettings = {
  childId: "child-1",
  defaultWakeTime: 7 * 60,
} as unknown as Settings;

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("useV3Settings (emulator-backed)", () => {
  it("starts in a loading state before any Firestore data arrives", () => {
    const { result } = renderHook(() => useV3Settings("child-1"));
    expect(result.current.loading).toBe(true);
    expect(result.current.settings).toBeNull();
  });

  it("delivers null when no settings doc exists", async () => {
    const { result } = renderHook(() => useV3Settings("child-1"));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
      expect(result.current.settings).toBeNull();
    });
  });

  it("delivers settings with withV3SettingsDefaults applied after a write", async () => {
    const { result } = renderHook(() => useV3Settings("child-1"));

    // Write a partial doc through the real repository.
    await saveSettings(testDb, "child-1", minimalSettings);

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
      expect(result.current.settings).not.toBeNull();

      // Explicitly-written field is preserved.
      expect(result.current.settings?.defaultWakeTime).toBe(7 * 60);

      // Defaulter fills bottleChain through the real wiring — the seam under test.
      expect(result.current.settings?.bottleChain).toEqual({
        bufferAfterWakeMinutes: 10,
      });

      // owners color is slot-keyed now, so only displayName is asserted.
      expect(result.current.settings?.owners.parent1).toMatchObject({
        displayName: expect.any(String),
      });
      expect(result.current.settings?.owners.other).toEqual([]);
    });
  });

  it("delivers updated settings when the doc changes in Firestore", async () => {
    const { result } = renderHook(() => useV3Settings("child-1"));

    await saveSettings(testDb, "child-1", minimalSettings);

    await waitFor(() => {
      expect(result.current.settings?.defaultWakeTime).toBe(7 * 60);
    });

    // Update the doc — hook should reflect the new value.
    await saveSettings(testDb, "child-1", {
      ...minimalSettings,
      defaultWakeTime: 6 * 60 + 30,
    } as unknown as Settings);

    await waitFor(() => {
      expect(result.current.settings?.defaultWakeTime).toBe(6 * 60 + 30);
    });
  });
});

describe("a setting is shown from the moment it is typed (emulator-backed)", () => {
  const phone = () =>
    env
      .authenticatedContext(ALLOWED_USER.uid, { email: ALLOWED_USER.email })
      .firestore() as unknown as Firestore;
  const interval = (s: Settings | null) => s?.defaultBottleIntervalMinutes;
  const onServer = async () => (await getSettings(phone(), "child-1"))!;

  async function openForm() {
    const { result, unmount } = renderHook(() => useSettingsForm("child-1"));
    await waitFor(() => expect(result.current.settings).not.toBeNull());
    return {
      shown: () => result.current.settings!,
      leave: unmount,
      /** As the page does: the whole doc, from what the form shows. */
      set: (patch: Partial<Settings>) => {
        let saved!: Promise<void>;
        act(() => void (saved = result.current.save({ ...result.current.settings!, ...patch })));
        return saved;
      },
    };
  }

  beforeEach(() => saveSettings(testDb, "child-1", makeDefaultSettings("child-1")));

  it("a value put back while its first save is on its way stays put back", async () => {
    const form = await openForm();
    const first = form.set({ defaultBottleIntervalMinutes: 21 });
    expect(interval(form.shown())).toBe(21);
    await act(() => Promise.all([first, form.set({ defaultBottleIntervalMinutes: 180 })]));
    expect(interval(form.shown())).toBe(180);
    await act(() => form.set({ defaultBottleAmountOz: 6 }));
    expect(await onServer()).toMatchObject({
      defaultBottleIntervalMinutes: 180,
      defaultBottleAmountOz: 6,
    });
  });

  it("a save on its way when the form is left is there when it opens again", async () => {
    const before = await openForm();
    const saved = before.set({ defaultBottleIntervalMinutes: 150 });
    before.leave();
    const form = await openForm();
    expect(interval(form.shown())).toBe(150);
    await act(() => Promise.all([saved, form.set({ defaultBottleAmountOz: 6 })]));
    expect(await onServer()).toMatchObject({
      defaultBottleIntervalMinutes: 150,
      defaultBottleAmountOz: 6,
    });
  });

  it("a save that lands after the form is left is the first thing the next one shows", async () => {
    const before = await openForm();
    const saved = before.set({ defaultBottleIntervalMinutes: 150 });
    before.leave();
    await saved;
    await new Promise((r) => setTimeout(r, 200));
    expect(interval((await openForm()).shown())).toBe(150);
  });

  it("a refused save goes back to the one that landed before it", async () => {
    const form = await openForm();
    const landed = form.set({ defaultBottleIntervalMinutes: 150 });
    const refused = form.set({ wakeWindowsMinutes: [0] });
    await act(async () => {
      await landed;
      await expect(refused).rejects.toThrow("wake window");
    });
    await waitFor(() =>
      expect(form.shown()).toMatchObject({
        defaultBottleIntervalMinutes: 150,
        wakeWindowsMinutes: makeDefaultSettings("child-1").wakeWindowsMinutes,
      }),
    );
  });

  it("edits made as fast as possible, leaving the form at random, are all kept", async () => {
    const wanted: Partial<Settings> = {};
    const saves: Promise<void>[] = [];
    let form = await openForm();
    for (let i = 0; i < 40; i++) {
      const patch =
        i % 3 === 0
          ? { defaultBottleAmountOz: 1 + (i % 7) }
          : i % 3 === 1
            ? { defaultBottleIntervalMinutes: 60 + (i % 5) * 30 }
            : { defaultNapLengthMinutes: 30 + (i % 4) * 15 };
      Object.assign(wanted, patch);
      saves.push(form.set(patch));
      expect(form.shown()).toMatchObject(wanted);
      if (i % 4 === 0) await act(() => saves[i - (i % 8)]!);
      expect(form.shown()).toMatchObject(wanted);
      if (i % 11 === 0) {
        form.leave();
        form = await openForm();
      }
    }
    await act(() => Promise.all(saves));
    // Through the moment the typed value is let go.
    for (let i = 0; i < 100; i++) {
      await act(() => new Promise((r) => setTimeout(r, 2)));
      expect(form.shown()).toMatchObject(wanted);
    }
    expect(await onServer()).toMatchObject(wanted);
  });

  it("the other phone's change shows once this phone's save has landed", async () => {
    const form = await openForm();
    const saved = form.set({ defaultBottleIntervalMinutes: 21 });
    const other = phone();
    await act(async () => {
      await saved;
      const theirs = {
        ...(await getSettings(other, "child-1"))!,
        defaultBottleIntervalMinutes: 180,
      };
      await saveSettings(other, "child-1", theirs);
    });
    await waitFor(() => expect(interval(form.shown())).toBe(180));
  });

  it("one that lands just before the connection goes is not sent again later", async () => {
    const form = await openForm();
    const saved = form.set({ defaultBottleIntervalMinutes: 21 });
    await act(async () => {
      await saved;
      await disableNetwork(testDb);
    });
    expect(interval(form.shown())).toBe(21);
    const other = phone();
    const theirs = { ...(await getSettings(other, "child-1"))!, defaultBottleIntervalMinutes: 150 };
    await saveSettings(other, "child-1", theirs);
    await act(() => enableNetwork(testDb));
    await waitFor(() => expect(interval(form.shown())).toBe(150));
    expect(interval(await onServer())).toBe(150);
  });
});
