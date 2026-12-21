/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, userEvent } from "@/test-utils";
import { LookSwitcher } from "./LookSwitcher";

const route = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => route.pathname }));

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

describe("LookSwitcher", () => {
  it("is closed until its button is pressed", async () => {
    render(<LookSwitcher />);
    const toggle = screen.getByRole("button", { name: /change look/i });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("radio")).toBeNull();
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByRole("radio")).toHaveLength(5);
    expect(screen.getByRole("radio", { name: "Current" })).toBeChecked();
  });

  it("applies the picked look to the whole document", async () => {
    render(<LookSwitcher />);
    await userEvent.click(screen.getByRole("button", { name: /change look/i }));
    await userEvent.click(screen.getByRole("radio", { name: "Heather" }));
    expect(root.getAttribute("data-look")).toBe("heather");
    expect(screen.getByRole("radio", { name: "Heather" })).toBeChecked();
  });

  it("switches night on and off", async () => {
    render(<LookSwitcher />);
    await userEvent.click(screen.getByRole("button", { name: /change look/i }));
    const night = screen.getByRole("switch", { name: "Night" });
    expect(night).not.toBeChecked();
    await userEvent.click(night);
    expect(root.getAttribute("data-theme")).toBe("dark");
    expect(night).toBeChecked();
    await userEvent.click(night);
    expect(root.hasAttribute("data-theme")).toBe(false);
  });

  it("closes on Escape", async () => {
    render(<LookSwitcher />);
    const toggle = screen.getByRole("button", { name: /change look/i });
    await userEvent.click(toggle);
    await userEvent.keyboard("{Escape}");
    expect(toggle).toHaveAttribute("aria-expanded", "false");
  });

  it("restores the status bar color after a page change replaces the tag", () => {
    const addThemeColor = (content: string) => {
      document.querySelector('meta[name="theme-color"]')?.remove();
      const meta = document.createElement("meta");
      meta.name = "theme-color";
      meta.content = content;
      document.head.append(meta);
      return meta;
    };
    root.style.setProperty("--color-bg", "#15110d");
    addThemeColor("#15110d");
    const { rerender } = render(<LookSwitcher />);

    const replaced = addThemeColor("#f2ebde");
    route.pathname = "/history";
    rerender(<LookSwitcher />);

    expect(replaced.content).toBe("#15110d");
    replaced.remove();
    root.style.removeProperty("--color-bg");
  });
});
