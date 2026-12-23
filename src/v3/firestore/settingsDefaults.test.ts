/**
 * V3 Settings defensive defaults — tests for makeDefaultSettings and
 * normalizeSettingsDoc, plus backward-compat tests for withV3SettingsDefaults.
 */

import { describe, expect, it } from "vitest";
import { MIN_WAKE_WINDOW_MINUTES } from "../schemas";
import {
  makeDefaultSettings,
  normalizeSettingsDoc,
  withV3SettingsDefaults,
} from "./settingsDefaults";

// ---------------------------------------------------------------------------
// makeDefaultSettings
// ---------------------------------------------------------------------------

describe("makeDefaultSettings", () => {
  it("returns a Settings with the given childId", () => {
    const s = makeDefaultSettings("child-abc");
    expect(s.childId).toBe("child-abc");
  });

  it("returns all required fields structurally valid", () => {
    const s = makeDefaultSettings("child-1");
    expect(s.bottleChain).toEqual({ bufferAfterWakeMinutes: 10 });
    expect(s.owners.parent1.displayName).toBe("");
    expect(s.daycare.weekdays.mon).toBe(false);
    expect(s.wakeWindowsMinutes).toEqual([95, 100, 110, 120, 120, 120]);
    expect(s.pumpTimes).toEqual([]);
    expect(s.dailyRecurring).toEqual([]);
    expect(s.daycare.enabled).toBe(false);
  });

  it("does not fire any legacy migration logic (no heuristic rewrite on clean input)", () => {
    const s = makeDefaultSettings("child-1");
    // timelinePxPerHour should be 120 (the intentional default), never 80
    expect(s.timelinePxPerHour).toBe(120);
    // timelineColorMode is set to a real value, not null
    expect(s.timelineColorMode).toBe("type");
  });
});

// ---------------------------------------------------------------------------
// ADR-0002 bedtime model defaults
// ---------------------------------------------------------------------------

describe("bedtime defaults (ADR-0002)", () => {
  it("bedtimeThreshold default is 17:30 (latest projected nap end)", () => {
    const s = makeDefaultSettings("child-1");
    expect(s.bedtimeThreshold).toBe(17 * 60 + 30);
  });

  it("earliestBedtime default is 18:00 (floor for projected bedtime)", () => {
    const s = makeDefaultSettings("child-1");
    expect(s.earliestBedtime).toBe(18 * 60);
  });

  it("earliestBedtime > bedtimeThreshold (floor strictly after the nap-end cap)", () => {
    const s = makeDefaultSettings("child-1");
    expect(s.earliestBedtime).toBeGreaterThan(s.bedtimeThreshold);
  });

  it("normalizeSettingsDoc default-fills earliestBedtime on legacy docs that lack it", () => {
    const raw = { childId: "child-1" };
    const s = normalizeSettingsDoc(raw);
    expect(s.earliestBedtime).toBe(18 * 60);
  });

  it("normalizeSettingsDoc preserves a caller-supplied earliestBedtime", () => {
    const raw = { childId: "child-1", earliestBedtime: 18 * 60 + 30 };
    const s = normalizeSettingsDoc(raw);
    expect(s.earliestBedtime).toBe(18 * 60 + 30);
  });
});

// ---------------------------------------------------------------------------
// normalizeSettingsDoc
// ---------------------------------------------------------------------------

describe("normalizeSettingsDoc", () => {
  it("promotes pre-#155 pumpTimes: number[] to PumpSession[]", () => {
    const raw = {
      childId: "child-1",
      pumpTimes: [8 * 60, 14 * 60], // legacy number[] format
    };
    const s = normalizeSettingsDoc(raw);
    expect(s.pumpTimes).toEqual([{ time: 480 }, { time: 840 }]);
  });

  it("preserves pumpTimes already in PumpSession[] shape", () => {
    const raw = {
      childId: "child-1",
      pumpTimes: [{ time: 8 * 60, durationMinutes: 25 }],
    };
    const s = normalizeSettingsDoc(raw);
    expect(s.pumpTimes).toEqual([{ time: 480, durationMinutes: 25 }]);
  });

  it("promotes pre-#170 docs missing timelinePxPerHour (gated on timelineColorMode == null)", () => {
    // Legacy doc: timelinePxPerHour = 80, timelineColorMode is absent (null)
    const raw = {
      childId: "child-1",
      timelinePxPerHour: 80,
      // timelineColorMode intentionally absent to simulate legacy doc
    };
    const s = normalizeSettingsDoc(raw);
    // The 80 → 120 migration fires when timelineColorMode is null
    expect(s.timelinePxPerHour).toBe(120);
  });

  it("does NOT migrate timelinePxPerHour=80 when timelineColorMode is already set (deliberate choice)", () => {
    const raw = {
      childId: "child-1",
      timelinePxPerHour: 80,
      timelineColorMode: "owner" as const,
    };
    const s = normalizeSettingsDoc(raw);
    // User explicitly chose 80 with a real colorMode — preserve it
    expect(s.timelinePxPerHour).toBe(80);
  });

  it("raises the max of a stored inverted bottle rule to its min and leaves the others alone", () => {
    const healthy = { minOz: 0, maxOz: 5, intervalMinutes: 150 };
    const single = { minOz: 5, maxOz: 5, intervalMinutes: 160 };
    const open = { minOz: 7, intervalMinutes: 200 };
    const s = normalizeSettingsDoc({
      childId: "child-1",
      bottleIntervalRules: [healthy, { minOz: 6, maxOz: 4, intervalMinutes: 180 }, single, open],
    });
    expect(s.bottleIntervalRules).toStrictEqual([
      healthy,
      { minOz: 6, maxOz: 6, intervalMinutes: 180 },
      single,
      open,
    ]);
  });

  it("fills in missing required fields via DEFAULTS", () => {
    const raw = { childId: "child-1" };
    const s = normalizeSettingsDoc(raw);
    expect(s.bottleChain).toEqual({ bufferAfterWakeMinutes: 10 });
    expect(s.daycare.weekdays).toEqual({
      mon: false,
      tue: false,
      wed: false,
      thu: false,
      fri: false,
      sat: false,
      sun: false,
    });
  });

  it("returns intact a doc already in current shape (idempotent)", () => {
    const raw = {
      childId: "child-1",
      timelinePxPerHour: 120,
      timelineColorMode: "type" as const,
      pumpTimes: [{ time: 8 * 60 }],
      bottleChain: { bufferAfterWakeMinutes: 15 },
    };
    const s = normalizeSettingsDoc(raw);
    expect(s.bottleChain.bufferAfterWakeMinutes).toBe(15);
    expect(s.timelinePxPerHour).toBe(120);
    expect(s.pumpTimes).toEqual([{ time: 480 }]);
  });

  it("raises stored wake windows below the floor and leaves the rest alone", () => {
    const s = normalizeSettingsDoc({
      childId: "child-1",
      wakeWindowsMinutes: [95, 0, -20, MIN_WAKE_WINDOW_MINUTES, 120],
    });
    expect(s.wakeWindowsMinutes).toEqual([
      95,
      MIN_WAKE_WINDOW_MINUTES,
      MIN_WAKE_WINDOW_MINUTES,
      MIN_WAKE_WINDOW_MINUTES,
      120,
    ]);
  });

  it("rounds stored decimal minutes to whole minutes and keeps quarter ounces", () => {
    const s = normalizeSettingsDoc({
      childId: "child-1",
      defaultNapLengthMinutes: 45.5,
      shortNapThresholdMinutes: 25.4,
      shortNapAdjustmentMinutes: 10.5,
      wakeWindowsMinutes: [95.5, 100],
      napDurationMin: 20.5,
      napDurationMax: 180.4,
      defaultBottleAmountOz: 4.25,
      defaultBottleIntervalMinutes: 187.5,
      minBottleIntervalMinutes: 90.5,
      bottleChain: { bufferAfterWakeMinutes: 10.5 },
      bottleIntervalRules: [{ minOz: 2.25, maxOz: 4.75, intervalMinutes: 150.5 }],
      putdownLeadMinutes: 15.5,
      pumpTimes: [{ time: 480, durationMinutes: 20.5 }, { time: 720 }],
      defaultPumpDurationMinutes: 25.5,
      dailyRecurring: [
        { id: "walk", label: "Walk", time: 600, durationMinutes: 30.5, enabled: true },
        { id: "vitamin", label: "Vitamin", time: 540, enabled: true },
      ],
    });
    expect(s).toMatchObject({
      defaultNapLengthMinutes: 46,
      shortNapThresholdMinutes: 25,
      shortNapAdjustmentMinutes: 11,
      napDurationMin: 21,
      napDurationMax: 180,
      defaultBottleAmountOz: 4.25,
      defaultBottleIntervalMinutes: 188,
      minBottleIntervalMinutes: 91,
      putdownLeadMinutes: 16,
      defaultPumpDurationMinutes: 26,
    });
    expect(s.wakeWindowsMinutes).toEqual([96, 100]);
    expect(s.bottleChain.bufferAfterWakeMinutes).toBe(11);
    expect(s.bottleIntervalRules).toEqual([{ minOz: 2.25, maxOz: 4.75, intervalMinutes: 151 }]);
    expect(s.pumpTimes).toStrictEqual([{ time: 480, durationMinutes: 21 }, { time: 720 }]);
    expect(s.dailyRecurring).toStrictEqual([
      { id: "walk", label: "Walk", time: 600, durationMinutes: 31, enabled: true },
      { id: "vitamin", label: "Vitamin", time: 540, enabled: true },
    ]);
  });

  it("keeps a stored empty wake-window list empty", () => {
    const s = normalizeSettingsDoc({ childId: "child-1", wakeWindowsMinutes: [] });
    expect(s.wakeWindowsMinutes).toEqual([]);
  });

  it("nested arrays not supplied by input are fresh — mutating one doc must not leak into another (symmetry with makeDefaultSettings)", () => {
    // Two independent docs with no overrides for wakeWindowsMinutes /
    // bottleIntervalRules. Mutating one's array must not affect the other.
    const a = normalizeSettingsDoc({ childId: "child-A" });
    const b = normalizeSettingsDoc({ childId: "child-B" });

    a.wakeWindowsMinutes.push(999);
    a.bottleIntervalRules.push({ minOz: 1, maxOz: 2, intervalMinutes: 30 });

    expect(b.wakeWindowsMinutes).not.toContain(999);
    expect(b.bottleIntervalRules).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// withV3SettingsDefaults (backward-compat re-export wrapper)
// ---------------------------------------------------------------------------

describe("withV3SettingsDefaults", () => {
  it("returns a fully-shaped Settings even from an empty input", () => {
    const out = withV3SettingsDefaults({ childId: "child-1" })!;
    expect(out.bottleChain).toEqual({ bufferAfterWakeMinutes: 10 });
    // Empty string so the Settings form has something to bind to; undefined
    // or a leaked default name is a real regression.
    expect(out.owners.parent1.displayName).toBe("");
    // false — daycare must not auto-apply without explicit opt-in.
    expect(out.daycare.weekdays.mon).toBe(false);
    expect(out.wakeWindowsMinutes).toEqual([95, 100, 110, 120, 120, 120]);
  });

  it("preserves caller-supplied values over defaults", () => {
    const out = withV3SettingsDefaults({
      childId: "child-1",
      bottleChain: { bufferAfterWakeMinutes: 20 },
      owners: {
        parent1: { displayName: "Jake", color: "#0af" },
        parent2: { displayName: "Sam", color: "#f0a" },
        other: [],
      },
    })!;
    expect(out.bottleChain).toEqual({ bufferAfterWakeMinutes: 20 });
    expect(out.owners.parent1.displayName).toBe("Jake");
  });

  it("fills in nested defaults when only top-level keys are present", () => {
    const out = withV3SettingsDefaults({
      childId: "child-1",
      owners: {
        parent1: { displayName: "Jake", color: "#0af" },
        parent2: { displayName: "Sam", color: "#f0a" },
        other: [],
      },
    })!;
    expect(out.daycare.enabled).toBe(false);
    expect(out.daycare.weekdays).toEqual({
      mon: false,
      tue: false,
      wed: false,
      thu: false,
      fri: false,
      sat: false,
      sun: false,
    });
    expect(out.bottleChain).toEqual({ bufferAfterWakeMinutes: 10 });
  });

  it("returns null when the input itself is null (lets the hook stay loading)", () => {
    expect(withV3SettingsDefaults(null)).toBeNull();
  });
});

describe("normalizeSettingsDoc: a number saved by an emptied Settings field", () => {
  it.each([
    ["defaultNapLengthMinutes", 45],
    ["defaultPumpDurationMinutes", 25],
    ["defaultBottleIntervalMinutes", 180],
    ["defaultBottleAmountOz", 6],
    ["timelinePxPerHour", 120],
  ] as const)("reads a %s of 0 or less as %s", (field, fallback) => {
    for (const stored of [0, -5]) {
      expect(normalizeSettingsDoc({ childId: "c", [field]: stored })[field]).toBe(fallback);
    }
  });

  it("keeps a 0 where 0 is a choice", () => {
    const out = normalizeSettingsDoc({
      childId: "c",
      shortNapThresholdMinutes: 0,
      shortNapAdjustmentMinutes: 0,
      putdownLeadMinutes: 0,
      bottleChain: { bufferAfterWakeMinutes: 0 },
    });
    expect(out.shortNapThresholdMinutes).toBe(0);
    expect(out.shortNapAdjustmentMinutes).toBe(0);
    expect(out.putdownLeadMinutes).toBe(0);
    expect(out.bottleChain.bufferAfterWakeMinutes).toBe(0);
  });
});
