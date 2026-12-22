import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { disableNetwork, type Firestore } from "firebase/firestore";
import { fireEvent, renderWithAuth, screen, TEST_CHILD, waitFor } from "@/test-utils";
import { aSettings } from "@/v3/__tests__/factories";
import { MIN_WAKE_WINDOW_MINUTES } from "@/v3/schemas";
import { db } from "@/lib/firebase/client";
import { saveSettings, watchSettings } from "@/v3/repositories/settings";
import SettingsPage from "./page";

// The real SDK, hook and repository, offline: writes land in the local cache and
// reach the watcher on a later task, as they do in the browser.
vi.mock("@/lib/firebase/client", async () => {
  const { initializeApp } = await import("firebase/app");
  const { getFirestore } = await import("firebase/firestore");
  return { db: getFirestore(initializeApp({ projectId: "demo-wake-windows" }, "wake-windows")) };
});
vi.mock("@/v3/components/Settings/InviteCoParentSection", () => ({
  InviteCoParentSection: () => null,
}));

const nextTask = () => new Promise((resolve) => setTimeout(resolve, 50));
const microtasks = async () => {
  for (let i = 0; i < 200; i++) await Promise.resolve();
};

describe("Settings: a wake window under the floor, left by pressing a button", () => {
  let stored: number[] | undefined;
  let stop: () => void = () => {};

  beforeEach(async () => {
    localStorage.setItem("bdp.settings.accordion.openSlug", "wake-windows-by-nap");
    await disableNetwork(db as Firestore);
    void saveSettings(
      db,
      TEST_CHILD.id,
      aSettings({ childId: TEST_CHILD.id, wakeWindowsMinutes: [95, 100] }),
    );
    stop = watchSettings(db, TEST_CHILD.id, (s) => {
      stored = s?.wakeWindowsMinutes;
    });
    await waitFor(() => expect(stored).toEqual([95, 100]));
  });
  afterEach(() => stop());

  async function typeFiveThenPressAdd(betweenBlurAndClick: () => Promise<unknown>) {
    renderWithAuth(<SettingsPage />);
    const input = await screen.findByLabelText("After nap 1");
    fireEvent.change(input, { target: { value: "5" } });
    await nextTask();
    fireEvent.blur(input);
    await betweenBlurAndClick();
    fireEvent.click(screen.getByRole("button", { name: "+ Add wake window" }));
    await waitFor(() => expect(stored).toHaveLength(3));
    await nextTask();
  }

  it("keeps the raised value when blur and click are separate tasks (mouse)", async () => {
    await typeFiveThenPressAdd(nextTask);
    expect(stored?.[1]).toBe(MIN_WAKE_WINDOW_MINUTES);
  });

  it("keeps the raised value when a tap sends blur and click in one task (touch)", async () => {
    await typeFiveThenPressAdd(microtasks);
    expect(stored?.[1], "the add wrote over the raised wake window").toBe(MIN_WAKE_WINDOW_MINUTES);
  });
});
