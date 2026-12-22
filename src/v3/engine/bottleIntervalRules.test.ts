/** Tests for `intervalForAmount` — range matching, open-ended ranges, fallback, and overlap resolution. */

import { describe, it, expect } from "vitest";
import type { BottleIntervalRule } from "../schemas";
import { intervalForAmount, normalizeBottleIntervalRule } from "./bottleIntervalRules";

const sampleRules: BottleIntervalRule[] = [
  { minOz: 0, maxOz: 5.5, intervalMinutes: 150 },
  { minOz: 5.6, intervalMinutes: 180 },
];
const fallback = 180;

describe("intervalForAmount", () => {
  it("returns interval for amount within first range (0–5.5oz)", () => {
    expect(intervalForAmount(sampleRules, 4.5, fallback)).toBe(150);
    expect(intervalForAmount(sampleRules, 5.5, fallback)).toBe(150);
  });

  it("returns interval for open-ended range (5.6+oz)", () => {
    expect(intervalForAmount(sampleRules, 6, fallback)).toBe(180);
    expect(intervalForAmount(sampleRules, 8, fallback)).toBe(180);
  });

  it("returns fallback when amount is undefined", () => {
    expect(intervalForAmount(sampleRules, undefined, fallback)).toBe(180);
  });

  it("returns fallback when no rule matches", () => {
    expect(intervalForAmount([{ minOz: 10, intervalMinutes: 240 }], 3, fallback)).toBe(180);
  });

  it("picks the most specific matching rule when multiple apply", () => {
    const overlapping: BottleIntervalRule[] = [
      { minOz: 0, intervalMinutes: 120 },
      { minOz: 4, maxOz: 6, intervalMinutes: 180 },
    ];
    expect(intervalForAmount(overlapping, 5, 999)).toBe(180);
  });

  it("returns fallback when rules array is empty", () => {
    expect(intervalForAmount([], 4, fallback)).toBe(180);
  });
});

describe("normalizeBottleIntervalRule", () => {
  const rule: BottleIntervalRule = { minOz: 2, maxOz: 4, intervalMinutes: 120 };

  it.each([
    ["min raised above max lifts max with it", { minOz: 6 }, { minOz: 6, maxOz: 6 }],
    ["min raised up to max keeps max", { minOz: 4 }, { minOz: 4, maxOz: 4 }],
    ["min lowered keeps max", { minOz: 1 }, { minOz: 1, maxOz: 4 }],
    ["max typed below min stops at min", { maxOz: 1 }, { minOz: 2, maxOz: 2 }],
    ["max raised is kept", { maxOz: 8 }, { minOz: 2, maxOz: 8 }],
    ["negative min stops at zero", { minOz: -3 }, { minOz: 0, maxOz: 4 }],
  ])("%s", (_name, patch, expected) => {
    expect(normalizeBottleIntervalRule(rule, patch)).toEqual({ ...expected, intervalMinutes: 120 });
  });

  it("drops the maxOz key when max is cleared, because Firestore rejects undefined", () => {
    const open = normalizeBottleIntervalRule(rule, { maxOz: undefined });
    expect(open).toStrictEqual({ minOz: 2, intervalMinutes: 120 });
    expect(normalizeBottleIntervalRule(open, { minOz: 9 })).toStrictEqual({
      minOz: 9,
      intervalMinutes: 120,
    });
  });

  it("leaves a rule the cascade can match after min is raised above max", () => {
    const next = normalizeBottleIntervalRule(rule, { minOz: 6 });
    expect(intervalForAmount([next], 6, 999)).toBe(120);
  });
});
