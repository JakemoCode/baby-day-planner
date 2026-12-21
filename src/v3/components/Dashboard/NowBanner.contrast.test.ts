/** @vitest-environment node */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { OwnerRef, OwnersConfig } from "../../schemas";
import { ownerColor } from "../../ui/owners";

const tokens = readFileSync(resolve(__dirname, "../../../styles/tokens.css"), "utf8");
const banner = readFileSync(resolve(__dirname, "NowBanner.module.css"), "utf8");
const night = tokens.split(':root[data-theme="dark"] {')[1] ?? "";

type Rgb = number[];
function token(name: string): Rgb {
  const hex = /^--[a-z0-9-]+$/.test(name)
    ? night.match(new RegExp(`${name}:\\s*#([0-9a-f]{6})`))?.[1]
    : undefined;
  if (!hex) throw new Error(`no night value for ${name}`);
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
}

function luminance(c: Rgb) {
  const [r, g, b] = c.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(a: Rgb, b: Rgb) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

const owners: OwnersConfig = {
  parent1: { displayName: "One" },
  parent2: { displayName: "Two" },
  other: ["a", "b", "c", "d"].map((id) => ({ id, displayName: id })),
};
const refs: OwnerRef[] = [
  { slot: "parent1" },
  { slot: "parent2" },
  ...owners.other.map(({ id }) => ({ slot: "other" as const, otherId: id })),
];
const tints = refs.map((ref) => ownerColor(ref, owners)!.slice("var(".length, -1));

describe("NowBanner at night", () => {
  // Any color this cannot measure stays as written, so token() throws on it.
  const texts = [...banner.matchAll(/(?<![-a-z])color:\s*([^;}]+)/g)].map((m) =>
    m[1]!.trim().replace(/^var\((--[a-z0-9-]+)\)$/, "$1"),
  );
  const [, percent, base] = banner.match(
    /background:\s*color-mix\(in srgb, var\(--owner-color, transparent\) (\d+)%, var\((--[a-z0-9-]+)\)\)/,
  )!;

  it("covers all six owner colors", () => {
    expect(new Set(tints).size).toBe(6);
    expect(texts).not.toHaveLength(0);
  });

  it.each(tints)("keeps every text color at 4.5:1 on the %s tint", (tint) => {
    const share = Number(percent) / 100;
    const under = token(base!);
    const background = token(tint).map((v, i) => v * share + under[i]! * (1 - share));
    for (const text of texts) {
      expect(contrast(token(text), background)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
