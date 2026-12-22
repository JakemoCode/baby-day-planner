import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent } from "@testing-library/react";
import { useState } from "react";
import { renderWithAuth, screen, userEvent } from "@/test-utils";
import { aSettings } from "@/v3/__tests__/factories";
import { MIN_WAKE_WINDOW_MINUTES, type Settings } from "@/v3/schemas";
import SettingsPage from "./page";

const saved: Settings[] = [];
let publish: (next: Settings) => void = () => {};

vi.mock("@/v3/hooks/useV3Settings", () => ({
  useV3Settings: () => {
    const [settings, setSettings] = useState(() => aSettings({ wakeWindowsMinutes: [95, 100] }));
    publish = setSettings;
    return { settings, loading: false };
  },
}));
vi.mock("@/v3/repositories/settings", () => ({
  saveSettings: (_db: unknown, _childId: string, next: Settings) => {
    saved.push(next);
    publish(next);
    return Promise.resolve();
  },
}));
vi.mock("@/v3/components/Settings/InviteCoParentSection", () => ({
  InviteCoParentSection: () => null,
}));
vi.mock("@/lib/firebase/client", () => ({ db: {} }));

const savedWindows = () => saved.map((s) => s.wakeWindowsMinutes);

describe("Settings: wake windows", () => {
  beforeEach(() => {
    saved.length = 0;
    localStorage.setItem("bdp.settings.accordion.openSlug", "wake-windows-by-nap");
  });

  it("lets a parent clear the field and type a new value without saving anything below the floor", async () => {
    renderWithAuth(<SettingsPage />);
    const input = screen.getByLabelText("After nap 1");
    await userEvent.clear(input);
    expect(input).toHaveValue(null);
    await userEvent.type(input, "85");
    expect(input).toHaveValue(85);
    expect(savedWindows()).toEqual([
      [95, MIN_WAKE_WINDOW_MINUTES],
      [95, 85],
    ]);
  });

  it.each(["0", "-20", "5"])(
    "saves %s as the floor and shows it once the parent leaves the field",
    (typed) => {
      renderWithAuth(<SettingsPage />);
      const input = screen.getByLabelText("After nap 1");
      fireEvent.change(input, { target: { value: typed } });
      expect(input).toHaveValue(Number(typed));
      fireEvent.blur(input);
      expect(savedWindows()).toEqual([[95, MIN_WAKE_WINDOW_MINUTES]]);
      expect(input).toHaveValue(MIN_WAKE_WINDOW_MINUTES);
    },
  );

  it("puts the saved value back when the field is left empty", async () => {
    renderWithAuth(<SettingsPage />);
    const input = screen.getByLabelText("After nap 1");
    await userEvent.clear(input);
    await userEvent.tab();
    expect(input).toHaveValue(100);
    expect(savedWindows()).toEqual([]);
  });
});
