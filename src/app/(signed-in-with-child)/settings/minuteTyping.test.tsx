import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { disableNetwork, doc, onSnapshot, type Firestore } from "firebase/firestore";
import { renderWithAuth, screen, TEST_CHILD, userEvent, waitFor } from "@/test-utils";
import { settingsPath } from "@/lib/firestore/paths";
import { aSettings } from "@/v3/__tests__/factories";
import { db } from "@/lib/firebase/client";
import { saveSettings } from "@/v3/repositories/settings";
import type { Settings } from "@/v3/schemas";
import SettingsPage from "./page";

vi.mock("@/lib/firebase/client", async () => {
  const { initializeApp } = await import("firebase/app");
  const { getFirestore } = await import("firebase/firestore");
  return { db: getFirestore(initializeApp({ projectId: "demo-minute-typing" }, "minute-typing")) };
});
vi.mock("@/v3/components/Settings/InviteCoParentSection", () => ({
  InviteCoParentSection: () => null,
}));

const CASES = [
  {
    section: "bottles",
    field: "Default interval (min)",
    read: (s: Settings) => s.defaultBottleIntervalMinutes,
  },
  {
    section: "bottles",
    field: "Rule 1 interval minutes",
    read: (s: Settings) => s.bottleIntervalRules[0]?.intervalMinutes,
  },
  {
    section: "pumps",
    field: /^Pump 1 duration/,
    read: (s: Settings) => s.pumpTimes[0]?.durationMinutes,
  },
  {
    section: "daily-recurring",
    field: "Duration (min)",
    read: (s: Settings) => s.dailyRecurring[0]?.durationMinutes,
  },
];

describe("Settings: typing decimals into a minutes field", () => {
  // Read without the converter: the read repair would hide a decimal that was saved.
  let stored: Settings | undefined;
  let stop: () => void = () => {};

  beforeEach(async () => {
    await disableNetwork(db as Firestore);
    void saveSettings(
      db,
      TEST_CHILD.id,
      aSettings({
        childId: TEST_CHILD.id,
        bottleIntervalRules: [{ minOz: 0, intervalMinutes: 180 }],
        pumpTimes: [{ time: 480, durationMinutes: 20 }],
        dailyRecurring: [
          { id: "walk", label: "Walk", time: 600, durationMinutes: 30, enabled: true },
        ],
      }),
    );
    stop = onSnapshot(doc(db as Firestore, settingsPath(TEST_CHILD.id)), (s) => {
      stored = s.data() as Settings;
    });
    await waitFor(() => expect(stored).toBeDefined());
  });
  afterEach(() => stop());

  it.each(CASES)("saves 45.25 as 45 in $field", async ({ section, field, read }) => {
    localStorage.setItem("bdp.settings.accordion.openSlug", section);
    renderWithAuth(<SettingsPage />);
    const input = await screen.findByLabelText<HTMLInputElement>(field);
    const user = userEvent.setup({ delay: 20 });
    await user.type(input, "45.25", {
      initialSelectionStart: 0,
      initialSelectionEnd: input.value.length,
    });
    await user.tab();
    await waitFor(() => expect(input.value).toBe("45"));
    expect(read(stored!)).toBe(45);
  });
});
