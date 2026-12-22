/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { render, waitFor } from "@/test-utils";
import { StatusBarSync } from "./StatusBarSync";

const root = document.documentElement;
const tags = () => document.querySelectorAll('meta[name="theme-color"]');

function addThemeColor(content: string) {
  const meta = document.createElement("meta");
  meta.name = "theme-color";
  meta.content = content;
  document.head.append(meta);
  return meta;
}

beforeEach(() => root.style.setProperty("--color-bg", "#15110d"));

afterEach(() => {
  tags().forEach((tag) => tag.remove());
  root.style.removeProperty("--color-bg");
});

describe("StatusBarSync", () => {
  it("restores the status bar color when Next swaps the tag without a page change", async () => {
    const first = addThemeColor("#15110d");
    render(<StatusBarSync />);

    first.remove();
    const fresh = addThemeColor("#f0e9db");

    await waitFor(() => expect(fresh.content).toBe("#15110d"));
  });

  it("colors every tag when Next adds a second one", async () => {
    const first = addThemeColor("#15110d");
    render(<StatusBarSync />);

    const second = addThemeColor("#f0e9db");

    await waitFor(() => expect(second.content).toBe("#15110d"));
    expect(first.content).toBe("#15110d");
  });

  it("stops watching once unmounted", async () => {
    const { unmount } = render(<StatusBarSync />);
    unmount();

    const late = addThemeColor("#f0e9db");
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(late.content).toBe("#f0e9db");
  });
});
