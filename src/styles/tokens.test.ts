// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ownerStyleVar } from "@/v3/ui/ownerStyle";

// A var() naming a missing property fails silently in the browser: the style just inherits.
const SRC = join(__dirname, "..");

// Strings are matched first so a slash-star inside one does not open a comment.
const stripComments = (css: string) =>
  css.replace(/("[^"\n]*"|'[^'\n]*')|\/\*[\s\S]*?\*\//g, (_, quoted?: string) => quoted ?? " ");

// Declarations come from CSS, or from calling the code that sets one: parsing TypeScript
// for them kept counting comments and ternaries.
function undeclaredVars(files: Record<string, string>, setByCode: string[] = []): string[] {
  const sources = Object.entries(files).map(([name, text]) => {
    const isCss = name.endsWith(".css");
    return { name, isCss, text: isCss ? stripComments(text) : text };
  });
  const declared = new Set([
    ...setByCode,
    ...sources
      .filter(({ isCss }) => isCss)
      .flatMap(({ text }) =>
        [...text.matchAll(/(?:^|[{};])\s*(--[^\s:;{}]+)\s*:/g)].map((m) => m[1]!),
      ),
  ]);
  return sources.flatMap(({ name, text }) =>
    [...text.matchAll(/var\(\s*(--[^\s,)]+)/gi)]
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
    expect(undeclaredVars(files, Object.keys(ownerStyleVar("red")!))).toEqual([]);
  });

  const use = { "a.css": ".a {\n  font-size: var(--text-md);\n}\n" };
  const inTs = 'export const s = { fontSize: "var(--text-md)" };\n';

  it.each([
    ["a line comment", "// --text-md: removed, use --text-base\n"],
    ["a ternary branch", 'export const b = (on: boolean) => (on ? "--text-md" : "--text-base");\n'],
  ])("does not count %s in a .ts file as a declaration", (_, ts) => {
    expect(undeclaredVars({ ...use, "b.ts": ts })).toEqual(["a.css: --text-md"]);
  });

  it.each([
    ["after a string holding slash-star", "b.tsx", `const a = "image/*";\n${inTs}/* end */\n`],
    ["written as VAR()", "a.css", ".a {\n  font-size: VAR(--text-md);\n}\n"],
  ])("sees a var() %s", (_, name, text) => {
    expect(undeclaredVars({ [name]: text })).toEqual([`${name}: --text-md`]);
  });

  it.each([
    ["a commented-out style object", '// const s = { "--text-md": "1rem" };\n'],
    ["a doc comment example", '/** `style={{ "--text-md": x }}` */\n'],
  ])("does not count %s as a declaration", (_, ts) => {
    expect(undeclaredVars({ ...use, "b.ts": ts })).toEqual(["a.css: --text-md"]);
  });

  it("sees a var() with a comment before the name", () => {
    const css = ".a {\n  font-size: var(/* md */ --text-md);\n}\n";
    expect(undeclaredVars({ "a.css": css })).toEqual(["a.css: --text-md"]);
  });

  it("accepts a property declared in CSS or passed in as set by code", () => {
    const rule = { "b.css": ":root {\n  --text-md: 1rem;\n}\n" };
    expect(undeclaredVars({ ...use, ...rule })).toEqual([]);
    expect(undeclaredVars(use, ["--text-md"])).toEqual([]);
  });
});
