/** Amount-conditional bottle interval lookup, consumed by the R5 cascade. */

import type { BottleIntervalRule, Settings } from "../schemas";

export type BottleIntervalRulePatch = {
  minOz?: number;
  /** An explicit `undefined` clears the max and leaves the range open-ended. */
  maxOz?: number | undefined;
  intervalMinutes?: number;
};

/** An inverted rule matches no bottle, so the interval it sets is silently ignored. */
export function isInvertedBottleIntervalRule(rule: BottleIntervalRule): boolean {
  return rule.maxOz !== undefined && rule.maxOz < rule.minOz;
}

/** Applies an edit, lifting `maxOz` to `minOz` when the edit would invert the range. */
export function normalizeBottleIntervalRule(
  prev: BottleIntervalRule,
  patch: BottleIntervalRulePatch,
): BottleIntervalRule {
  const { maxOz, ...rest } = { ...prev, ...patch };
  const minOz = Math.max(0, rest.minOz);
  return { ...rest, minOz, ...(maxOz === undefined ? {} : { maxOz: Math.max(minOz, maxOz) }) };
}

/**
 * Returns the narrowest matching rule's intervalMinutes, or fallbackMinutes
 * when amount is undefined or unmatched. Open-ended ranges (`maxOz` absent)
 * lose to any bounded range that also matches.
 */
export function intervalForAmount(
  rules: BottleIntervalRule[],
  amountOz: number | undefined,
  fallbackMinutes: number,
): number {
  if (amountOz === undefined) return fallbackMinutes;
  const matches = rules.filter(
    (r) => amountOz >= r.minOz && (r.maxOz === undefined || amountOz <= r.maxOz),
  );
  if (matches.length === 0) return fallbackMinutes;
  matches.sort((a, b) => {
    const aSpan = a.maxOz === undefined ? Infinity : a.maxOz - a.minOz;
    const bSpan = b.maxOz === undefined ? Infinity : b.maxOz - b.minOz;
    return aSpan - bSpan;
  });
  return matches[0]!.intervalMinutes;
}

/**
 * Spacing between forecast slots: projections carry the default amount. Shared by
 * the R5 cascade and the R5.14 realize tag so both measure "one interval" alike.
 */
export function forecastIntervalMinutes(
  settings: Pick<
    Settings,
    "bottleIntervalRules" | "defaultBottleAmountOz" | "defaultBottleIntervalMinutes"
  >,
): number {
  return intervalForAmount(
    settings.bottleIntervalRules,
    settings.defaultBottleAmountOz,
    settings.defaultBottleIntervalMinutes,
  );
}
