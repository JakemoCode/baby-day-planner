import { describe, expect, it } from "vitest";
import { renderWithAuth, screen } from "@/test-utils";
import { PeriodPicker } from "./PeriodPicker";

describe("PeriodPicker", () => {
  it("has accessible names that contain the visible labels (WCAG 2.5.3)", () => {
    renderWithAuth(<PeriodPicker value="7" onChange={() => {}} />);
    expect(screen.getByRole("radio", { name: /7D/i })).toBeInTheDocument();
  });
});
