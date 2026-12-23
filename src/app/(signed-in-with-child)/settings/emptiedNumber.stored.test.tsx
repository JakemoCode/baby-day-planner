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
  return {
    db: getFirestore(initializeApp({ projectId: "demo-emptied-number" }, "emptied-number")),
  };
});
vi.mock("@/v3/components/Settings/InviteCoParentSection", () => ({
  InviteCoParentSection: () => null,
}));

// The real hook and converter: a mock cannot show a late echo, a co-parent or the read repair.
describe("Settings: a number field against the stored doc", () => {
  let stored: Settings | undefined;
  let stop: () => void = () => {};

  const hold = (patch: Partial<Settings>) =>
    void saveSettings(db, TEST_CHILD.id, aSettings({ childId: TEST_CHILD.id, ...patch }));
  const settle = () => new Promise((resolve) => setTimeout(resolve, 100));

  async function field(label: string, held: number) {
    renderWithAuth(<SettingsPage />);
    const input = await screen.findByLabelText<HTMLInputElement>(label);
    await waitFor(() => expect(input).toHaveValue(held));
    return input;
  }

  beforeEach(async () => {
    stored = undefined;
    await disableNetwork(db as Firestore);
    hold({ defaultNapLengthMinutes: 60 });
    stop = onSnapshot(doc(db as Firestore, settingsPath(TEST_CHILD.id)), (s) => {
      stored = s.data() as Settings;
    });
    await waitFor(() => expect(stored).toBeDefined());
  });
  afterEach(() => stop());

  it("keeps a co-parent's change made while the field had focus", async () => {
    const input = await field("Default nap length (min)", 60);
    await userEvent.click(input);
    hold({ defaultNapLengthMinutes: 75 });
    await waitFor(() => expect(input).toHaveValue(75));
    await userEvent.clear(input);
    await userEvent.tab();
    await settle();
    expect(stored!.defaultNapLengthMinutes).toBe(75);
  });

  it("puts back the old value when the field empties before the partial save echoes", async () => {
    const input = await field("Default nap length (min)", 60);
    const user = userEvent.setup({ delay: null });
    await user.type(input, "{Backspace}{Backspace}");
    await user.tab();
    await settle();
    expect(stored!.defaultNapLengthMinutes).toBe(60);
  });

  it("keeps a co-parent's change when the field is then backspaced to empty", async () => {
    const input = await field("Default nap length (min)", 60);
    await userEvent.click(input);
    hold({ defaultNapLengthMinutes: 75 });
    await waitFor(() => expect(input).toHaveValue(75));
    await userEvent.type(input, "{Backspace}{Backspace}");
    await userEvent.tab();
    await settle();
    expect(stored!.defaultNapLengthMinutes).toBe(75);
  });

  it("keeps the old value when digits are deleted down to a 0 that is refused", async () => {
    hold({ defaultNapLengthMinutes: 120 });
    const input = await field("Default nap length (min)", 120);
    await userEvent.type(input, "{Delete}{Delete}", {
      initialSelectionStart: 0,
      initialSelectionEnd: 0,
    });
    await userEvent.tab();
    await settle();
    expect(stored!.defaultNapLengthMinutes).toBe(120);
  });

  // Each held value differs from the default, so a reset shows.
  it.each([
    ["Default nap length (min)", "defaultNapLengthMinutes", 60],
    ["Default pump duration (min)", "defaultPumpDurationMinutes", 35],
    ["Default interval (min)", "defaultBottleIntervalMinutes", 150],
    ["Default amount (oz)", "defaultBottleAmountOz", 4],
    ["Timeline space — px per hour", "timelinePxPerHour", 100],
  ] as const)("%s keeps its value when 0 is typed", async (label, key, held) => {
    hold({ [key]: held });
    const input = await field(label, held);
    await userEvent.clear(input);
    await userEvent.type(input, "0");
    await userEvent.tab();
    await settle();
    expect(input).toHaveValue(held);
    expect(stored![key]).toBe(held);
  });
});
