import { describe, it } from "vitest";
import { expectNoA11yViolations } from "@/test-utils";
import { metricById } from "@/v3/lib/history/metrics";
import { MetricTrendView } from "./MetricTrendView";
import { summariesEnding } from "./historyFixtures";

describe("MetricTrendView a11y", () => {
  it("has no axe violations with a week of data", async () => {
    await expectNoA11yViolations(
      <MetricTrendView
        metric={metricById("naps")!}
        preset="7"
        onPresetChange={() => {}}
        history={{
          range: { from: "2026-12-13", to: "2026-12-19" },
          firstDate: "2026-06-01",
          summaries: summariesEnding("2026-12-19", 7),
        }}
        stale={false}
      />,
    );
  });

  it("has no axe violations when the period is empty", async () => {
    await expectNoA11yViolations(
      <MetricTrendView
        metric={metricById("bedtime")!}
        preset="7"
        onPresetChange={() => {}}
        history={{
          range: { from: "2026-12-13", to: "2026-12-19" },
          firstDate: "2026-06-01",
          summaries: [],
        }}
        stale={false}
      />,
    );
  });
});
