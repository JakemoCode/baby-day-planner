import { describe, expect, it } from "vitest";
import { renderWithAuth, screen } from "@/test-utils";
import { buildNapGrid } from "@/v3/lib/history/napTiming";
import { NapTimingChart } from "./NapTimingChart";
import { aSummary } from "./historyFixtures";

const week = { from: "2026-12-13", to: "2026-12-19" };

function grid() {
  return buildNapGrid(
    [
      aSummary("2026-12-19", { naps: [{ start: 9 * 60, end: 10 * 60 }] }),
      aSummary("2026-12-17", { naps: [{ start: 13 * 60, end: 13 * 60 + 15 }] }),
    ],
    week,
  );
}

describe("NapTimingChart", () => {
  it("names itself for assistive tech", () => {
    renderWithAuth(<NapTimingChart grid={grid()} label="Nap timing, Dec 13 - 19" />);
    expect(screen.getByRole("img", { name: "Nap timing, Dec 13 - 19" })).toBeVisible();
  });

  it("draws a mark for each slot a nap covers, shaded by how much of it", () => {
    const { container } = renderWithAuth(<NapTimingChart grid={grid()} label="Naps" />);
    const marks = [...container.querySelectorAll('[data-mark="nap"]')];
    // 9:00 and 9:30 on Dec 19, half of 13:00 on Dec 17.
    expect(marks).toHaveLength(3);
    const opacities = marks.map((m) => Number(m.getAttribute("fill-opacity")));
    expect(Math.min(...opacities)).toBeLessThan(Math.max(...opacities));
  });

  it("draws a backdrop only for days that logged a nap, so gaps stay blank", () => {
    const { container } = renderWithAuth(<NapTimingChart grid={grid()} label="Naps" />);
    expect(container.querySelectorAll('[data-mark="logged"]')).toHaveLength(2);
  });

  it("labels time of day down the side and dates along the bottom", () => {
    renderWithAuth(<NapTimingChart grid={grid()} label="Naps" />);
    expect(screen.getByText("9a")).toBeDefined();
    expect(screen.getByText("Dec 13")).toBeDefined();
    expect(screen.getByText("Dec 19")).toBeDefined();
  });
});
