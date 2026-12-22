import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent } from "@testing-library/react";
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
    expect(savedWindows()).toEqual([[95, 85]]);
  });

  it.each(["0", "-20", "5"])("never saves %s, and shows the saved value on blur", (typed) => {
    renderWithAuth(<SettingsPage />);
    const input = screen.getByLabelText("After nap 1");
    fireEvent.change(input, { target: { value: typed } });
    expect(input).toHaveValue(Number(typed));
    fireEvent.blur(input);
    expect(input).toHaveValue(100);
    expect(savedWindows()).toEqual([]);
  });

  it("saves the floor itself", () => {
    renderWithAuth(<SettingsPage />);
    fireEvent.change(screen.getByLabelText("After nap 1"), {
      target: { value: String(MIN_WAKE_WINDOW_MINUTES) },
    });
    expect(savedWindows()).toEqual([[95, MIN_WAKE_WINDOW_MINUTES]]);
  });

  it("keeps the saved value when the parent backspaces the field to empty", async () => {
    renderWithAuth(<SettingsPage />);
    const input = screen.getByLabelText("After nap 1");
    await userEvent.type(input, "{Backspace}{Backspace}{Backspace}");
    expect(input).toHaveValue(null);
    await userEvent.tab();
    expect(input).toHaveValue(100);
    expect(savedWindows()).toEqual([]);
  });

  it("saves nothing half-typed when the co-parent adds a row mid-edit", async () => {
    renderWithAuth(<SettingsPage />);
    await userEvent.clear(screen.getByLabelText("After nap 1"));
    await userEvent.keyboard("8");
    act(() => publish(aSettings({ wakeWindowsMinutes: [95, 100, 120] })));
    await userEvent.keyboard("5");
    expect(savedWindows()).toEqual([]);
    expect(screen.getByLabelText("After nap 1")).toHaveValue(100);
  });

  it("lets the parent finish typing when the co-parent changes the same row", async () => {
    renderWithAuth(<SettingsPage />);
    await userEvent.clear(screen.getByLabelText("After nap 1"));
    await userEvent.keyboard("8");
    act(() => publish(aSettings({ wakeWindowsMinutes: [95, 110] })));
    await userEvent.keyboard("5");
    expect(savedWindows()).toEqual([[95, 85]]);
  });

  it("does not type into the next nap when the co-parent removes an equal row", async () => {
    renderWithAuth(<SettingsPage />);
    act(() => publish(aSettings({ wakeWindowsMinutes: [95, 120, 120] })));
    await userEvent.clear(screen.getByLabelText("After nap 1"));
    await userEvent.keyboard("8");
    act(() => publish(aSettings({ wakeWindowsMinutes: [95, 120] })));
    await userEvent.keyboard("5");
    expect(savedWindows()).toEqual([]);
    expect(screen.getByLabelText("After nap 1")).toHaveValue(120);
  });

  it.each([110, 100])(
    "drops the typed text when its row is removed without a blur, as iOS Safari does (next row %i)",
    (next) => {
      renderWithAuth(<SettingsPage />);
      act(() => publish(aSettings({ wakeWindowsMinutes: [95, 100, next] })));
      fireEvent.change(screen.getByLabelText("After nap 1"), { target: { value: "8" } });
      fireEvent.click(screen.getByRole("button", { name: "Remove wake window 2" }));
      expect(savedWindows()).toEqual([[95, next]]);
      expect(screen.getByLabelText("After nap 1")).toHaveValue(next);
    },
  );

  it("writes nothing on blur when the co-parent removed the row being edited", () => {
    renderWithAuth(<SettingsPage />);
    act(() => publish(aSettings({ wakeWindowsMinutes: [95, 100, 110] })));
    fireEvent.change(screen.getByLabelText("After nap 1"), { target: { value: "8" } });
    act(() => publish(aSettings({ wakeWindowsMinutes: [95, 110] })));
    fireEvent.blur(screen.getByLabelText("After nap 1"));
    expect(screen.getByLabelText("After nap 1")).toHaveValue(110);
    expect(savedWindows()).toEqual([]);
  });

  it("puts the saved value back when the field is left empty", async () => {
    renderWithAuth(<SettingsPage />);
    const input = screen.getByLabelText("After nap 1");
    await userEvent.clear(input);
    await userEvent.tab();
    expect(input).toHaveValue(100);
    expect(savedWindows()).toEqual([]);
  });
});
