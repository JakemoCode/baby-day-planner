/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LOOK_BOOT_SCRIPT, getLookSnapshot, setLook, setNight, subscribeLook } from "./look";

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

beforeEach(() => {
  vi.stubGlobal("localStorage", memoryStorage());
});

afterEach(() => {
  root.removeAttribute("data-look");
  root.removeAttribute("data-theme");
  vi.unstubAllGlobals();
});

describe("look", () => {
  it("starts on the current look, day", () => {
    expect(getLookSnapshot()).toBe("current:day");
  });

  it("sets and persists a look, and tells subscribers", () => {
    const heard = vi.fn();
    const stop = subscribeLook(heard);
    setLook("fog");
    expect(root.getAttribute("data-look")).toBe("fog");
    expect(localStorage.getItem("bdp.look")).toBe("fog");
    expect(getLookSnapshot()).toBe("fog:day");
    expect(heard).toHaveBeenCalledTimes(1);
    stop();
  });

  it("returns to the current look by dropping the attribute", () => {
    setLook("fog");
    setLook("current");
    expect(root.hasAttribute("data-look")).toBe(false);
    expect(getLookSnapshot()).toBe("current:day");
  });

  it("turns night on and off independently of the look", () => {
    setLook("heather");
    setNight(true);
    expect(root.getAttribute("data-theme")).toBe("dark");
    expect(getLookSnapshot()).toBe("heather:night");
    setNight(false);
    expect(root.hasAttribute("data-theme")).toBe(false);
    expect(localStorage.getItem("bdp.night")).toBe("0");
  });

  it("restores the saved choice before first paint", () => {
    localStorage.setItem("bdp.look", "birch");
    localStorage.setItem("bdp.night", "1");
    new Function(LOOK_BOOT_SCRIPT)();
    expect(getLookSnapshot()).toBe("birch:night");
  });

  it("matches the status bar color to the restored look on load", () => {
    const meta = document.createElement("meta");
    meta.name = "theme-color";
    meta.content = "#f2ebde";
    document.head.append(meta);
    root.style.setProperty("--color-bg", "#141018");
    localStorage.setItem("bdp.night", "1");
    new Function(LOOK_BOOT_SCRIPT)();
    expect(meta.content).toBe("#141018");
    meta.remove();
    root.style.removeProperty("--color-bg");
  });

  it("ignores a saved look that no longer exists", () => {
    localStorage.setItem("bdp.look", "neon");
    new Function(LOOK_BOOT_SCRIPT)();
    expect(getLookSnapshot()).toBe("current:day");
  });
});
