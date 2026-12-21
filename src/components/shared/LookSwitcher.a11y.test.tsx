/** @vitest-environment jsdom */
import { describe, expect, it } from "vitest";
import { axe, render, screen, userEvent } from "@/test-utils";
import { LookSwitcher } from "./LookSwitcher";

describe("LookSwitcher a11y", () => {
  it("has no violations closed or open", async () => {
    const { container } = render(<LookSwitcher />);
    expect(await axe(container)).toHaveNoViolations();
    await userEvent.click(screen.getByRole("button", { name: /change look/i }));
    expect(await axe(container)).toHaveNoViolations();
  });
});
