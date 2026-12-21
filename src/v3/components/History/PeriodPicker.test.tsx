import { describe, expect, it, vi } from "vitest";
import { renderWithAuth, screen, userEvent } from "@/test-utils";
import { PeriodPicker } from "./PeriodPicker";

describe("PeriodPicker", () => {
  it("offers every period from 7 days to all history", () => {
    renderWithAuth(<PeriodPicker value="7" onChange={() => {}} />);
    expect(screen.getAllByRole("radio").map((r) => r.getAttribute("aria-label"))).toEqual([
      "7D, last 7 days",
      "14D, last 14 days",
      "30D, last 30 days",
      "90D, last 90 days",
      "All, all history",
    ]);
  });

  it("marks the current period as checked", () => {
    renderWithAuth(<PeriodPicker value="30" onChange={() => {}} />);
    expect(screen.getByRole("radio", { name: /last 30 days/i })).toBeChecked();
    expect(screen.getByRole("radio", { name: /last 7 days/i })).not.toBeChecked();
  });

  it("reports the period the user picks", async () => {
    const onChange = vi.fn();
    renderWithAuth(<PeriodPicker value="7" onChange={onChange} />);
    await userEvent.click(screen.getByRole("radio", { name: /all history/i }));
    expect(onChange).toHaveBeenCalledWith("all");
  });
});
