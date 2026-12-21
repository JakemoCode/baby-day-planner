import { describe, it } from "vitest";
import { expectNoA11yViolations } from "@/test-utils";
import { metricById } from "@/v3/lib/history/metrics";
import { MetricTile } from "./MetricTile";
import { summariesEnding } from "./historyFixtures";

describe("MetricTile a11y", () => {
  it("has no axe violations with data", async () => {
    await expectNoA11yViolations(
      <MetricTile
        metric={metricById("naps")!}
        summaries={summariesEnding("2026-12-19", 7)}
        range={{ from: "2026-12-13", to: "2026-12-19" }}
      />,
    );
  });

  it("has no axe violations when empty", async () => {
    await expectNoA11yViolations(
      <MetricTile
        metric={metricById("wakeTime")!}
        summaries={[]}
        range={{ from: "2026-12-13", to: "2026-12-19" }}
      />,
    );
  });
});
