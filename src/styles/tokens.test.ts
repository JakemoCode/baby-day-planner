// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// A var() naming a missing property fails silently in the browser: the style just inherits.
const SRC = join(__dirname, "..");

const stripBlockComments = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "");

function undeclaredVars(files: Record<string, string>): string[] {
  const sources = Object.entries(files).map(
    ([name, text]) => [name, stripBlockComments(text)] as const,
  );
  // Any file may declare one: a shared CSS module or a component's `style` object.
  const declared = new Set(
    sources.flatMap(([, text]) =>
      [...text.matchAll(/(?<![\w-])(--[\w-]+)["']?\s*:/g)].map((m) => m[1]!),
    ),
  );
  return sources.flatMap(([name, text]) =>
    [...text.matchAll(/var\(\s*(--[\w-]+)/g)]
      .map((m) => m[1]!)
      .filter((property) => !declared.has(property))
      .map((property) => `${name}: ${property}`),
  );
}

describe("design tokens", () => {
  it("every var() in src/ names a property that something declares", () => {
    const names = readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter(
      (name) => /\.(css|tsx?)$/.test(name) && !/\.test\./.test(name),
    );
    const files = Object.fromEntries(
      names.map((name) => [name, readFileSync(join(SRC, name), "utf8")]),
    );
    expect(undeclaredVars(files)).toEqual([]);
  });
});
