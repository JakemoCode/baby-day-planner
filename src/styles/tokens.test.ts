// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

// A var() naming a missing property fails silently in the browser: the style just inherits.
const SRC = join(__dirname, "..");

const sources = readdirSync(SRC, { recursive: true, encoding: "utf8" })
  .filter((name) => /\.(css|tsx?)$/.test(name) && !/\.test\./.test(name))
  .map((name) => {
    const path = join(SRC, name);
    const text = readFileSync(path, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    return { name: relative(SRC, path), text };
  });

// Any file may declare one: a shared CSS module or a component's `style` object.
const declared = new Set(
  sources.flatMap(({ text }) =>
    [...text.matchAll(/(?<![\w-])(--[\w-]+)["']?\s*:/g)].map((m) => m[1]!),
  ),
);

describe("design tokens", () => {
  it("every var() in src/ names a property that something declares", () => {
    const undeclared = sources.flatMap(({ name, text }) =>
      [...text.matchAll(/var\(\s*(--[\w-]+)/g)]
        .map((m) => m[1]!)
        .filter((property) => !declared.has(property))
        .map((property) => `${name}: ${property}`),
    );
    expect(undeclared).toEqual([]);
  });
});
