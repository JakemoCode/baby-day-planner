import { describe, expect, it } from "vitest";
import { fireEvent, renderWithAuth, screen } from "@/test-utils";
import type { History } from "@/v3/lib/history/loadHistory";
import { metricById } from "@/v3/lib/history/metrics";
import { MetricTrendView } from "./MetricTrendView";
import { aSummary } from "./historyFixtures";

const milk = metricById("milk")!;

describe("weekly readout", () => {
  it("does not say '1 days'", () => {
    const history: History = {
      range: { from: "2026-09-21", to: "2026-12-19" },
      firstDate: "2026-06-01",
      summaries: [aSummary("2026-12-19")],
    };
    const { container } = renderWithAuth(
      <MetricTrendView
        metric={milk}
        preset="90"
        onPresetChange={() => {}}
        history={history}
        stale={false}
      />,
    );
    const slots = container.querySelectorAll("[data-slot]");
    fireEvent.click(slots[slots.length - 1]!);
    expect(screen.getByRole("status").textContent).not.toMatch(/\b1 days\b/);
  });
});
