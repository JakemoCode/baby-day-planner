import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent } from "@testing-library/react";
import { useState } from "react";
import { renderWithAuth, screen } from "@/test-utils";
import { aSettings } from "@/v3/__tests__/factories";
import type { Settings } from "@/v3/schemas";
import SettingsPage from "./page";

const saved: Settings[] = [];
let publish: (next: Settings) => void = () => {};

vi.mock("@/v3/hooks/useV3Settings", () => ({
  useV3Settings: () => {
    const [settings, setSettings] = useState(() =>
      aSettings({ wakeWindowsMinutes: [95, 100, 110] }),
    );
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

describe("Settings: an unfinished wake window edit when the list shifts", () => {
  beforeEach(() => {
    saved.length = 0;
    localStorage.setItem("bdp.settings.accordion.openSlug", "wake-windows-by-nap");
  });

  it("does not write the floor over another nap's window after the co-parent removes the edited row", () => {
    renderWithAuth(<SettingsPage />);
    const input = screen.getByLabelText("After nap 1");
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "8" } });

    saved.length = 0;

    // The other parent removes the 100 min row; the live snapshot arrives mid-edit.
    act(() => publish(aSettings({ wakeWindowsMinutes: [95, 110] })));
    expect(screen.getByLabelText("After nap 1")).toHaveValue(110);
    fireEvent.blur(screen.getByLabelText("After nap 1"));

    expect(saved.map((s) => s.wakeWindowsMinutes)).toEqual([]);
  });
});
