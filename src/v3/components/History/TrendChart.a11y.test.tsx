import { describe, it } from "vitest";
import { expectNoA11yViolations } from "@/test-utils";
import { metricById } from "@/v3/lib/history/metrics";
import { buildSeries } from "@/v3/lib/history/series";
import { TrendChart } from "./TrendChart";
import { summariesEnding } from "./historyFixtures";

const week = { from: "2026-12-13", to: "2026-12-19" };

describe("TrendChart a11y", () => {
  it("has no axe violations as a bar chart with a selection", async () => {
    const metric = metricById("milk")!;
    await expectNoA11yViolations(
      <TrendChart
        series={buildSeries(summariesEnding("2026-12-19", 7), week, metric)}
        metric={metric}
        average={23}
        label="Milk, Dec 13 - 19"
        selected={3}
        onSelect={() => {}}
      />,
    );
  });

  it("has no axe violations as a line chart", async () => {
    const metric = metricById("wakeTime")!;
    await expectNoA11yViolations(
      <TrendChart
        series={buildSeries(summariesEnding("2026-12-19", 7), week, metric)}
        metric={metric}
        average={405}
        label="Wake-up, Dec 13 - 19"
        selected={null}
        onSelect={() => {}}
      />,
    );
  });
});
