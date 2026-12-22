/** @vitest-environment node */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(resolve(__dirname, "../../../styles/tokens.css"), "utf8");
const [day = "", night = ""] = css.split(':root[data-theme="dark"] {');
const OWNER_TOKENS = [
  "--color-owner-parent-1",
  "--color-owner-parent-2",
  "--color-owner-3",
  "--color-owner-4",
  "--color-mauve",
  "--color-ochre",
];

function luminance(name: string, theme: string): number {
  const find = (source: string) => source.match(new RegExp(`${name}:\\s*#([0-9a-f]{6})`))?.[1];
  const hex = find(theme) ?? find(day);
  if (!hex) throw new Error(`no value for ${name}`);
  const [r, g, b] = [0, 2, 4]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

describe.each([
  ["day", day],
  ["night", night],
])("owner initial by %s", (_, theme) => {
  it.each(OWNER_TOKENS)("reads at 4.5:1 on %s", (token) => {
    const [hi, lo] = [luminance("--color-on-owner", theme), luminance(token, theme)].sort(
      (a, b) => b - a,
    );
    expect((hi! + 0.05) / (lo! + 0.05)).toBeGreaterThanOrEqual(4.5);
  });
});
