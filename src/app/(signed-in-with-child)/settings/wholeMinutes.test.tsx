import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { disableNetwork, doc, onSnapshot, type Firestore } from "firebase/firestore";
import { fireEvent, renderWithAuth, screen, TEST_CHILD, waitFor } from "@/test-utils";
import { settingsPath } from "@/lib/firestore/paths";
import { aSettings } from "@/v3/__tests__/factories";
import { db } from "@/lib/firebase/client";
import { saveSettings } from "@/v3/repositories/settings";
import SettingsPage from "./page";

vi.mock("@/lib/firebase/client", async () => {
  const { initializeApp } = await import("firebase/app");
  const { getFirestore } = await import("firebase/firestore");
  return { db: getFirestore(initializeApp({ projectId: "demo-whole-minutes" }, "whole-minutes")) };
});
vi.mock("@/v3/components/Settings/InviteCoParentSection", () => ({
  InviteCoParentSection: () => null,
}));

describe("Settings: typing a decimal", () => {
  // Read without the converter: the read repair would hide a decimal that was saved.
  let stored: Record<string, unknown> | undefined;
  let stop: () => void = () => {};

  beforeEach(async () => {
    localStorage.setItem("bdp.settings.accordion.openSlug", "bottles");
    await disableNetwork(db as Firestore);
    void saveSettings(db, TEST_CHILD.id, aSettings({ childId: TEST_CHILD.id }));
    stop = onSnapshot(doc(db as Firestore, settingsPath(TEST_CHILD.id)), (s) => {
      stored = s.data();
    });
    await waitFor(() => expect(stored).toBeDefined());
  });
  afterEach(() => stop());

  it("saves whole minutes", async () => {
    renderWithAuth(<SettingsPage />);
    fireEvent.change(await screen.findByLabelText("Default interval (min)"), {
      target: { value: "187.5" },
    });
    await waitFor(() => expect(stored?.["defaultBottleIntervalMinutes"]).toBe(188));
  });

  it("saves quarter ounces as typed", async () => {
    renderWithAuth(<SettingsPage />);
    fireEvent.change(await screen.findByLabelText("Default amount (oz)"), {
      target: { value: "4.25" },
    });
    await waitFor(() => expect(stored?.["defaultBottleAmountOz"]).toBe(4.25));
  });
});
