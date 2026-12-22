/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NIGHT_BOOT_SCRIPT, isNight, setNight, subscribeNight, syncStatusBar } from "./night";

const root = document.documentElement;

// Node's own global localStorage shadows jsdom's and has no working methods.
function memoryStorage(): Storage {
  const items = new Map<string, string>();
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, String(value)),
    removeItem: (key) => void items.delete(key),
    clear: () => items.clear(),
    key: (index) => [...items.keys()][index] ?? null,
    get length() {
      return items.size;
    },
  };
}

function addThemeColor(content: string) {
  const meta = document.createElement("meta");
  meta.name = "theme-color";
  meta.content = content;
  document.head.append(meta);
  return meta;
}

beforeEach(() => {
  vi.stubGlobal("localStorage", memoryStorage());
});

afterEach(() => {
  root.removeAttribute("data-theme");
  root.style.removeProperty("--color-bg");
  document.querySelector('meta[name="theme-color"]')?.remove();
  vi.unstubAllGlobals();
});

describe("night", () => {
  it("starts off, whatever the system preference", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    new Function(NIGHT_BOOT_SCRIPT)();
    expect(isNight()).toBe(false);
  });

  it("turns on and off, remembers the choice, and tells subscribers", () => {
    const heard = vi.fn();
    const stop = subscribeNight(heard);
    setNight(true);
    expect(root.getAttribute("data-theme")).toBe("dark");
    expect(isNight()).toBe(true);
    expect(localStorage.getItem("bdp.night")).toBe("1");
    setNight(false);
    expect(root.hasAttribute("data-theme")).toBe(false);
    expect(localStorage.getItem("bdp.night")).toBe("0");
    expect(heard).toHaveBeenCalledTimes(2);
    stop();
    setNight(true);
    expect(heard).toHaveBeenCalledTimes(2);
  });

  it("still switches when storage is unavailable", () => {
    vi.stubGlobal("localStorage", {
      setItem: () => {
        throw new Error("blocked");
      },
    });
    setNight(true);
    expect(isNight()).toBe(true);
  });

  it("restores a saved night, status bar included, before first paint", () => {
    const meta = addThemeColor("#f0e9db");
    root.style.setProperty("--color-bg", "#15110d");
    localStorage.setItem("bdp.night", "1");
    new Function(NIGHT_BOOT_SCRIPT)();
    expect(isNight()).toBe(true);
    expect(meta.content).toBe("#15110d");
  });

  it("matches the status bar to the page ground", () => {
    const meta = addThemeColor("#f0e9db");
    root.style.setProperty("--color-bg", "#15110d");
    syncStatusBar();
    expect(meta.content).toBe("#15110d");
  });
});
