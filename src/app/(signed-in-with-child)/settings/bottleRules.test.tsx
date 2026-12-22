import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent } from "@testing-library/react";
import { useState } from "react";
import { renderWithAuth, screen, userEvent } from "@/test-utils";
import { aSettings } from "@/v3/__tests__/factories";
import type { Settings } from "@/v3/schemas";
import SettingsPage from "./page";

const saved: Settings[] = [];
let publish: (next: Settings) => void = () => {};

vi.mock("@/v3/hooks/useV3Settings", () => ({
  useV3Settings: () => {
    const [settings, setSettings] = useState(() =>
      aSettings({ bottleIntervalRules: [{ minOz: 2, maxOz: 4, intervalMinutes: 120 }] }),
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

const change = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const lastRule = () => saved.at(-1)?.bottleIntervalRules[0];

describe("Settings: bottle interval rules", () => {
  beforeEach(() => {
    saved.length = 0;
    localStorage.setItem("bdp.settings.accordion.openSlug", "bottles");
  });

  it.each([
    ["min above max", "Rule 1 min oz", "6", 2],
    ["max below min", "Rule 1 max oz", "1", 4],
  ])("never saves a %s, and shows the saved value on blur", (_name, label, typed, savedOz) => {
    renderWithAuth(<SettingsPage />);
    change(label, typed);
    expect(screen.getByLabelText(label)).toHaveValue(Number(typed));
    fireEvent.blur(screen.getByLabelText(label));
    expect(screen.getByLabelText(label)).toHaveValue(savedOz);
    expect(saved).toEqual([]);
  });

  it("keeps max when min passes through a larger number", async () => {
    renderWithAuth(<SettingsPage />);
    await userEvent.type(screen.getByLabelText("Rule 1 min oz"), "3{ArrowLeft}{Backspace}");
    expect(screen.getByLabelText("Rule 1 min oz")).toHaveValue(3);
    expect(lastRule()).toEqual({ minOz: 3, maxOz: 4, intervalMinutes: 120 });
  });

  it("lets a parent type a two-digit max", async () => {
    renderWithAuth(<SettingsPage />);
    const max = screen.getByLabelText("Rule 1 max oz");
    await userEvent.clear(max);
    await userEvent.type(max, "10");
    expect(max).toHaveValue(10);
    expect(lastRule()).toEqual({ minOz: 2, maxOz: 10, intervalMinutes: 120 });
  });

  it("drops a half-typed min when its rule is removed without a blur", () => {
    renderWithAuth(<SettingsPage />);
    const next = { minOz: 2, maxOz: 9, intervalMinutes: 200 };
    act(() =>
      publish(
        aSettings({ bottleIntervalRules: [{ minOz: 2, maxOz: 4, intervalMinutes: 120 }, next] }),
      ),
    );
    change("Rule 1 min oz", "6");
    fireEvent.click(screen.getByRole("button", { name: "Remove rule 1" }));
    expect(screen.getByLabelText("Rule 1 min oz")).toHaveValue(2);
    expect(saved.at(-1)?.bottleIntervalRules).toEqual([next]);
  });

  it("puts the saved min back when the field is left empty", () => {
    renderWithAuth(<SettingsPage />);
    const min = screen.getByLabelText("Rule 1 min oz");
    change("Rule 1 min oz", "");
    fireEvent.blur(min);
    expect(min).toHaveValue(2);
    expect(saved).toEqual([]);
  });

  it("raising min inside the range keeps max", () => {
    renderWithAuth(<SettingsPage />);
    change("Rule 1 min oz", "3");
    expect(lastRule()).toEqual({ minOz: 3, maxOz: 4, intervalMinutes: 120 });
  });

  it("clearing max saves an open-ended rule with no maxOz key", () => {
    renderWithAuth(<SettingsPage />);
    change("Rule 1 max oz", "");
    expect(lastRule()).toStrictEqual({ minOz: 2, intervalMinutes: 120 });
  });

  it("editing the interval keeps the range", () => {
    renderWithAuth(<SettingsPage />);
    change("Rule 1 interval minutes", "150");
    expect(lastRule()).toEqual({ minOz: 2, maxOz: 4, intervalMinutes: 150 });
  });
});
