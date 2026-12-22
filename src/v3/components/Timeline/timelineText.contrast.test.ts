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

function rgb(name: string, theme: string): number[] {
  const find = (source: string) => source.match(new RegExp(`${name}:\\s*([^;]+);`))?.[1];
  const value = find(theme) ?? find(day);
  const hex = value?.match(/^#([0-9a-f]{6})$/i)?.[1];
  if (!hex) throw new Error(`${name} is not a six-digit hex: ${value}`);
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
}

function contrast(one: number[], two: number[]): number {
  const [hi, lo] = [one, two]
    .map((color) => {
      const [r, g, b] = color.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    })
    .sort((a, b) => b - a);
  return (hi! + 0.05) / (lo! + 0.05);
}

/** Mirrors the mix in NowBar.module.css. */
const nowBar = readFileSync(resolve(__dirname, "NowBar.module.css"), "utf8");
const statusShare =
  Number(
    nowBar.match(/color-mix\(in srgb, var\(--color-danger\) (\d+)%, var\(--color-fg\)\)/)?.[1],
  ) / 100;

describe.each([
  ["day", day],
  ["night", night],
])("timeline text by %s", (_, theme) => {
  it.each(OWNER_TOKENS)("reads the owner initial at 4.5:1 on %s", (token) => {
    expect(contrast(rgb("--color-on-owner", theme), rgb(token, theme))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(["--color-bg", "--color-accent-soft"])("reads the now status at 4.5:1 on %s", (fill) => {
    const fg = rgb("--color-fg", theme);
    const status = rgb("--color-danger", theme).map(
      (v, i) => v * statusShare + fg[i]! * (1 - statusShare),
    );
    expect(contrast(status, rgb(fill, theme))).toBeGreaterThanOrEqual(4.5);
  });
});
