import { describe, expect, it, vi } from "vitest";
import { renderWithAuth, screen, userEvent } from "@/test-utils";
import { PeriodPicker } from "./PeriodPicker";

describe("PeriodPicker", () => {
  it("offers every period from 7 days to all history", () => {
    renderWithAuth(<PeriodPicker value="7" onChange={() => {}} />);
    expect(screen.getAllByRole("radio").map((r) => r.getAttribute("aria-label"))).toEqual([
      "Last 7 days",
      "Last 14 days",
      "Last 30 days",
      "Last 90 days",
      "All history",
    ]);
  });

  it("marks the current period as checked", () => {
    renderWithAuth(<PeriodPicker value="30" onChange={() => {}} />);
    expect(screen.getByRole("radio", { name: "Last 30 days" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Last 7 days" })).not.toBeChecked();
  });

  it("reports the period the user picks", async () => {
    const onChange = vi.fn();
    renderWithAuth(<PeriodPicker value="7" onChange={onChange} />);
    await userEvent.click(screen.getByRole("radio", { name: "All history" }));
    expect(onChange).toHaveBeenCalledWith("all");
  });
});
