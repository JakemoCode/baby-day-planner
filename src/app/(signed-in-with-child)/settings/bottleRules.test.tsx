import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent } from "@testing-library/react";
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

  it("raising min above max lifts max with it, and shows it", () => {
    renderWithAuth(<SettingsPage />);
    change("Rule 1 min oz", "6");
    expect(lastRule()).toEqual({ minOz: 6, maxOz: 6, intervalMinutes: 120 });
    expect(screen.getByLabelText("Rule 1 max oz")).toHaveValue(6);
  });

  it("raising min inside the range keeps max", () => {
    renderWithAuth(<SettingsPage />);
    change("Rule 1 min oz", "3");
    expect(lastRule()).toEqual({ minOz: 3, maxOz: 4, intervalMinutes: 120 });
  });

  it("typing max below min saves max at min", () => {
    renderWithAuth(<SettingsPage />);
    change("Rule 1 max oz", "1");
    expect(lastRule()).toEqual({ minOz: 2, maxOz: 2, intervalMinutes: 120 });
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
