import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "@/test-utils";
import { EditWakeTimeDrawer } from "./EditWakeTimeDrawer";

describe("EditWakeTimeDrawer a11y", () => {
  it("has no axe violations with a failed save showing", async () => {
    const onSave = vi.fn().mockRejectedValue(new Error("offline"));
    const { container } = render(
      <EditWakeTimeDrawer wakeTime={400} onSave={onSave} onCancel={vi.fn()} />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toBeVisible();
    expect(await axe(container)).toHaveNoViolations();
  });
});
