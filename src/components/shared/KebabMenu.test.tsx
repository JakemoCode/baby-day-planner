import { afterEach, describe, it, expect, vi } from "vitest";
import { renderWithAuth, screen, userEvent } from "@/test-utils";
import { KebabMenu } from "./KebabMenu";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
}));

afterEach(() => {
  document.documentElement.removeAttribute("data-theme");
});

describe("KebabMenu", () => {
  it("renders a menu trigger button", () => {
    renderWithAuth(<KebabMenu />);
    expect(screen.getByRole("button", { name: /more options/i })).toBeVisible();
  });

  it("opens a menu with History, Day templates, Settings, and Sign out when clicked", async () => {
    renderWithAuth(<KebabMenu />);
    await userEvent.click(screen.getByRole("button", { name: /more options/i }));
    expect(screen.getByRole("menuitem", { name: /history/i })).toBeVisible();
    expect(screen.getByRole("menuitem", { name: /day templates/i })).toBeVisible();
    expect(screen.getByRole("menuitem", { name: /^settings$/i })).toBeVisible();
    expect(screen.getByRole("menuitem", { name: /sign out/i })).toBeVisible();
  });

  it("invokes signOut when Sign out is clicked", async () => {
    const signOut = vi.fn().mockResolvedValue(undefined);
    renderWithAuth(<KebabMenu />, { auth: { signOut } });
    await userEvent.click(screen.getByRole("button", { name: /more options/i }));
    await userEvent.click(screen.getByRole("menuitem", { name: /sign out/i }));
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it("closes the menu after selecting an item", async () => {
    renderWithAuth(<KebabMenu />);
    await userEvent.click(screen.getByRole("button", { name: /more options/i }));
    expect(screen.getByRole("menuitem", { name: /history/i })).toBeVisible();
    await userEvent.click(screen.getByRole("menuitem", { name: /history/i }));
    expect(screen.queryByRole("menuitem", { name: /history/i })).toBeNull();
  });

  it("switches night mode on and off without closing the menu", async () => {
    renderWithAuth(<KebabMenu />);
    await userEvent.click(screen.getByRole("button", { name: /more options/i }));
    const night = screen.getByRole("menuitemcheckbox", { name: "Night mode" });
    expect(night).not.toBeChecked();
    await userEvent.click(night);
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(night).toBeChecked();
    await userEvent.click(night);
    expect(document.documentElement.hasAttribute("data-theme")).toBe(false);
    expect(night).not.toBeChecked();
  });
});
