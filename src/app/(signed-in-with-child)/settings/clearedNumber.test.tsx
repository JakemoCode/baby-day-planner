import { beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { renderWithAuth, screen, userEvent } from "@/test-utils";
import { makeDefaultSettings } from "@/v3/firestore/settingsDefaults";
import type { Settings } from "@/v3/schemas";
import SettingsPage from "./page";

const saved: Settings[] = [];
let publish: (next: Settings) => void = () => {};

vi.mock("@/v3/hooks/useV3Settings", () => ({
  useV3Settings: () => {
    const [settings, setSettings] = useState(() => makeDefaultSettings("child-1"));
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

type Read = (s: Settings) => number;

const ROWS: [string, number, Read][] = [
  ["Default nap length (min)", 45, (s) => s.defaultNapLengthMinutes],
  ["Short nap threshold (min)", 25, (s) => s.shortNapThresholdMinutes],
  ["Short nap adjustment (min)", 10, (s) => s.shortNapAdjustmentMinutes],
  ["Putdown lead (min)", 15, (s) => s.putdownLeadMinutes],
  ["Min nap duration (min)", 20, (s) => s.napDurationMin],
  ["Max nap duration (min)", 180, (s) => s.napDurationMax],
  ["Default amount (oz)", 6, (s) => s.defaultBottleAmountOz],
  ["Default interval (min)", 180, (s) => s.defaultBottleIntervalMinutes],
  ["Min interval (min)", 90, (s) => s.minBottleIntervalMinutes],
  ["Buffer after wake (min)", 10, (s) => s.bottleChain.bufferAfterWakeMinutes],
  ["Default pump duration (min)", 25, (s) => s.defaultPumpDurationMinutes],
  ["Timeline space — px per hour", 120, (s) => s.timelinePxPerHour],
];

describe.each(ROWS)("Settings: emptying %s", (label, stored, read) => {
  beforeEach(() => {
    saved.length = 0;
  });

  it("saves nothing when the field is selected and deleted, and shows the saved value on blur", async () => {
    renderWithAuth(<SettingsPage />);
    const input = screen.getByLabelText(label);
    await userEvent.clear(input);
    expect(input).toHaveValue(null);
    await userEvent.tab();
    expect(input).toHaveValue(stored);
    expect(saved).toEqual([]);
  });

  it("keeps the saved value when backspaced to empty one digit at a time", async () => {
    renderWithAuth(<SettingsPage />);
    const input = screen.getByLabelText(label);
    await userEvent.type(input, "{Backspace}".repeat(String(stored).length));
    expect(input).toHaveValue(null);
    await userEvent.tab();
    expect(input).toHaveValue(stored);
    expect(read(saved.at(-1) ?? makeDefaultSettings("child-1"))).toBe(stored);
  });

  const refusesZero = [
    "Default nap length (min)",
    "Default pump duration (min)",
    "Default interval (min)",
    "Default amount (oz)",
    "Timeline space — px per hour",
  ].includes(label);

  it(refusesZero ? "never saves a typed 0" : "saves a typed 0", async () => {
    renderWithAuth(<SettingsPage />);
    const input = screen.getByLabelText(label);
    await userEvent.clear(input);
    await userEvent.type(input, "0");
    expect(saved.map(read)).toEqual(refusesZero ? [] : [0]);
  });
});
