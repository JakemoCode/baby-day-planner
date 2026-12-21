import { describe, expect, it } from "vitest";
import { renderWithAuth } from "@/test-utils";
import { metricById } from "@/v3/lib/history/metrics";
import { buildSeries } from "@/v3/lib/history/series";
import { TrendChart } from "./TrendChart";
import { summariesEnding } from "./historyFixtures";

const milk = metricById("milk")!;
const range = { from: "2026-09-21", to: "2026-12-19" };

describe("weekly trend chart", () => {
  it("labels the right edge with the last date of the range", () => {
    const series = buildSeries(summariesEnding("2026-12-19", 90), range, milk);
    expect(series.granularity).toBe("week");
    const { container } = renderWithAuth(
      <TrendChart
        series={series}
        metric={milk}
        average={23}
        label="Milk"
        selected={null}
        onSelect={() => {}}
      />,
    );
    const texts = Array.from(container.querySelectorAll("text")).map((t) => t.textContent);
    // The data runs to Dec 19; the right-edge label must not stop at Dec 13.
    expect(texts).toContain("Dec 19");
  });
});
