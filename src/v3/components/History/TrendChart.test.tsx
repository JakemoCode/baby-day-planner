import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, renderWithAuth, screen, userEvent } from "@/test-utils";
import { metricById } from "@/v3/lib/history/metrics";
import { buildSeries } from "@/v3/lib/history/series";
import { TrendChart } from "./TrendChart";
import { aSummary, summariesEnding } from "./historyFixtures";

const milk = metricById("milk")!;
const bedtime = metricById("bedtime")!;
const week = { from: "2026-12-13", to: "2026-12-19" };

function chart(overrides: Partial<Parameters<typeof TrendChart>[0]> = {}) {
  const series = buildSeries(summariesEnding("2026-12-19", 7), week, milk);
  return (
    <TrendChart
      series={series}
      metric={milk}
      average={23}
      label="Milk, Dec 13 - 19"
      selected={null}
      onSelect={() => {}}
      {...overrides}
    />
  );
}

describe("TrendChart", () => {
  it("names the chart for assistive tech", () => {
    renderWithAuth(chart());
    expect(screen.getByRole("group", { name: /milk, dec 13 - 19/i })).toBeVisible();
  });

  it("draws one bar per logged day and none for a gap", () => {
    const series = buildSeries(
      [aSummary("2026-12-19"), aSummary("2026-12-17"), aSummary("2026-12-13")],
      week,
      milk,
    );
    const { container } = renderWithAuth(chart({ series }));
    expect(container.querySelectorAll('[data-mark="bar"]')).toHaveLength(3);
    expect(container.querySelectorAll("[data-slot]")).toHaveLength(7);
  });

  it("draws clock fields as points on a line, not bars", () => {
    const series = buildSeries(summariesEnding("2026-12-19", 7), week, bedtime);
    const { container } = renderWithAuth(chart({ series, metric: bedtime, average: 1155 }));
    expect(container.querySelectorAll('[data-mark="bar"]')).toHaveLength(0);
    expect(container.querySelectorAll('[data-mark="point"]')).toHaveLength(7);
    expect(container.querySelectorAll('[data-mark="line"]')).toHaveLength(1);
  });

  it("breaks the line at an unlogged day", () => {
    const series = buildSeries(
      [
        aSummary("2026-12-19"),
        aSummary("2026-12-18"),
        aSummary("2026-12-15"),
        aSummary("2026-12-14"),
      ],
      week,
      bedtime,
    );
    const { container } = renderWithAuth(chart({ series, metric: bedtime, average: 1155 }));
    expect(container.querySelectorAll('[data-mark="line"]')).toHaveLength(2);
  });

  it("labels the average line with its name and value", () => {
    renderWithAuth(chart({ average: 23.5 }));
    expect(screen.getByText("Avg 23.5 oz")).toBeDefined();
  });

  it("keeps the average label above the plot, clear of the data", () => {
    // A top bar at the axis maximum is where an in-plot label used to land.
    const series = buildSeries(
      summariesEnding("2026-12-19", 7).map((s) => ({ ...s, bottleOz: 40 })),
      week,
      milk,
    );
    const { container } = renderWithAuth(chart({ series, average: 40 }));
    const label = screen.getByText("Avg 40 oz");
    const tallest = Math.min(
      ...[...container.querySelectorAll('[data-mark="bar"]')].map((bar) =>
        Number(/V([\d.]+)/.exec(bar.getAttribute("d") ?? "")![1]),
      ),
    );
    // Text baseline sits above the top of every bar, with room for its height.
    expect(Number(label.getAttribute("y"))).toBeLessThan(tallest - 8);
  });

  it("omits the average line when there is no average", () => {
    renderWithAuth(chart({ average: null }));
    expect(screen.queryByText(/^Avg /)).toBeNull();
  });

  it("selects the slot the user taps", () => {
    const onSelect = vi.fn();
    const { container } = renderWithAuth(chart({ onSelect }));
    fireEvent.click(container.querySelectorAll("[data-slot]")[2]!);
    expect(onSelect).toHaveBeenCalledWith(2);
  });

  it("clears the selection when the selected slot is tapped again", () => {
    const onSelect = vi.fn();
    const { container } = renderWithAuth(chart({ onSelect, selected: 2 }));
    fireEvent.click(container.querySelectorAll("[data-slot]")[2]!);
    expect(onSelect).toHaveBeenCalledWith(null);
  });

  it("keeps a mouse-clicked slot selected after the pointer leaves the chart", () => {
    function Stateful() {
      const [selected, setSelected] = useState<number | null>(null);
      return chart({ selected, onSelect: setSelected });
    }
    const { container } = renderWithAuth(<Stateful />);
    const slot = container.querySelectorAll("[data-slot]")[2]!;
    fireEvent.pointerMove(slot, { pointerType: "mouse" });
    fireEvent.pointerDown(slot, { pointerType: "mouse" });
    fireEvent.click(slot);
    expect(slot).toHaveAttribute("data-selected", "true");
    fireEvent.pointerLeave(screen.getByRole("group"), { pointerType: "mouse" });
    expect(slot).toHaveAttribute("data-selected", "true");
  });

  it("clears a mouse-hovered slot when the pointer leaves without a click", () => {
    function Stateful() {
      const [selected, setSelected] = useState<number | null>(null);
      return chart({ selected, onSelect: setSelected });
    }
    const { container } = renderWithAuth(<Stateful />);
    const slot = container.querySelectorAll("[data-slot]")[2]!;
    fireEvent.pointerMove(slot, { pointerType: "mouse" });
    expect(slot).toHaveAttribute("data-selected", "true");
    fireEvent.pointerLeave(screen.getByRole("group"), { pointerType: "mouse" });
    expect(slot).not.toHaveAttribute("data-selected");
  });

  it("steps the selection with the arrow keys and clears it with Escape", async () => {
    const onSelect = vi.fn();
    const view = renderWithAuth(chart({ onSelect, selected: null }));
    screen.getByRole("group").focus();
    await userEvent.keyboard("{ArrowLeft}");
    expect(onSelect).toHaveBeenLastCalledWith(6);
    view.rerender(chart({ onSelect, selected: 6 }));
    await userEvent.keyboard("{ArrowLeft}");
    expect(onSelect).toHaveBeenLastCalledWith(5);
    view.rerender(chart({ onSelect, selected: 6 }));
    await userEvent.keyboard("{ArrowRight}");
    expect(onSelect).toHaveBeenLastCalledWith(6);
    await userEvent.keyboard("{Escape}");
    expect(onSelect).toHaveBeenLastCalledWith(null);
  });

  it("marks the selected slot", () => {
    const { container } = renderWithAuth(chart({ selected: 4 }));
    expect(container.querySelectorAll('[data-selected="true"]')).toHaveLength(1);
  });
});
