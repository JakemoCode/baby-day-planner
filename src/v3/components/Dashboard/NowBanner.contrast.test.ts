/** @vitest-environment node */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const tokens = readFileSync(resolve(__dirname, "../../../styles/tokens.css"), "utf8");
const banner = readFileSync(resolve(__dirname, "NowBanner.module.css"), "utf8");
const night = tokens.split(':root[data-theme="dark"] {')[1] ?? "";

type Rgb = number[];
function token(name: string): Rgb {
  const hex = night.match(new RegExp(`${name}:\\s*#([0-9a-f]{6})`))?.[1];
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

describe("NowBanner at night", () => {
  const pill = banner.match(/\.pill\s*{([^}]*)}/)![1]!;
  const muted = banner.match(/\.muted\s*{([^}]*)}/)?.[1] ?? "";
  const colorIn = (body: string) => body.match(/(?<![-a-z])color:\s*var\((--[a-z0-9-]+)\)/)?.[1];
  // The label takes .pill's color; the elapsed time takes .muted's, when it sets one.
  const texts = [colorIn(pill)!, colorIn(muted) ?? colorIn(pill)!];
  const mixed = pill.match(
    /background:\s*color-mix\(in srgb, var\(--owner-color, transparent\) (\d+)%, var\((--[a-z0-9-]+)\)\)/,
  )!;

  it.each(["parent-1", "parent-2"])("keeps 4.5:1 text on the %s tint", (owner) => {
    const share = Number(mixed[1]) / 100;
    const tint = token(`--color-owner-${owner}`);
    const base = token(mixed[2]!);
    const background = tint.map((v, i) => v * share + base[i]! * (1 - share));
    for (const name of texts) {
      expect(contrast(token(name), background)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
