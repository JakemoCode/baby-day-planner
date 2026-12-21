import { describe, expect, it } from "vitest";
import { renderWithAuth, screen } from "@/test-utils";
import { metricById } from "@/v3/lib/history/metrics";
import { MetricTile } from "./MetricTile";
import { aSummary } from "./historyFixtures";

const range = { from: "2026-12-13", to: "2026-12-19" };

describe("MetricTile", () => {
  it("links to the field's trend page", () => {
    renderWithAuth(<MetricTile metric={metricById("milk")!} summaries={[]} range={range} />);
    expect(screen.getByRole("link", { name: /milk/i })).toHaveAttribute(
      "href",
      "/history/trends/milk",
    );
  });

  it("shows the average of the logged days", () => {
    renderWithAuth(
      <MetricTile
        metric={metricById("milk")!}
        summaries={[
          aSummary("2026-12-19", { bottleOz: 26 }),
          aSummary("2026-12-18", { bottleOz: 23 }),
        ]}
        range={range}
      />,
    );
    const tile = screen.getByRole("link", { name: /milk/i });
    expect(tile).toHaveTextContent("24.5 oz");
    expect(tile).toHaveTextContent(/avg per day/i);
  });

  it("captions a clock field as an average time", () => {
    renderWithAuth(
      <MetricTile
        metric={metricById("bedtime")!}
        summaries={[aSummary("2026-12-19", { bedtime: 19 * 60 + 30 })]}
        range={range}
      />,
    );
    const tile = screen.getByRole("link", { name: /bedtime/i });
    expect(tile).toHaveTextContent("7:30 PM");
    expect(tile).toHaveTextContent(/avg time/i);
  });

  it("says so when nothing was logged in the range", () => {
    renderWithAuth(<MetricTile metric={metricById("pumped")!} summaries={[]} range={range} />);
    expect(screen.getByRole("link", { name: /pumped/i })).toHaveTextContent(/no data/i);
  });
});
