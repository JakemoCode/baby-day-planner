/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "@/test-utils";
import { StatusBarSync } from "./StatusBarSync";

const route = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => route.pathname }));

const root = document.documentElement;

function replaceThemeColor(content: string) {
  document.querySelector('meta[name="theme-color"]')?.remove();
  const meta = document.createElement("meta");
  meta.name = "theme-color";
  meta.content = content;
  document.head.append(meta);
  return meta;
}

afterEach(() => {
  document.querySelector('meta[name="theme-color"]')?.remove();
  root.style.removeProperty("--color-bg");
});

describe("StatusBarSync", () => {
  it("restores the status bar color after a page change replaces the tag", () => {
    root.style.setProperty("--color-bg", "#15110d");
    replaceThemeColor("#15110d");
    const { rerender } = render(<StatusBarSync />);

    const fresh = replaceThemeColor("#f0e9db");
    route.pathname = "/history";
    rerender(<StatusBarSync />);

    expect(fresh.content).toBe("#15110d");
  });
});
