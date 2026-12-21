import { describe, expect, it, vi } from "vitest";
import { fireEvent, renderWithAuth, screen, userEvent, within } from "@/test-utils";
import type { History } from "@/v3/lib/history/loadHistory";
import { metricById } from "@/v3/lib/history/metrics";
import { MetricTrendView } from "./MetricTrendView";
import { aSummary, summariesEnding } from "./historyFixtures";

const milk = metricById("milk")!;

function week(summaries = summariesEnding("2026-12-19", 7)): History {
  return { range: { from: "2026-12-13", to: "2026-12-19" }, firstDate: "2026-06-01", summaries };
}

function view(overrides: Partial<Parameters<typeof MetricTrendView>[0]> = {}) {
  return (
    <MetricTrendView
      metric={milk}
      preset="7"
      onPresetChange={() => {}}
      history={week()}
      stale={false}
      {...overrides}
    />
  );
}

describe("MetricTrendView", () => {
  it("leads with the per-day average over the period", () => {
    // 20..26 oz across seven days.
    renderWithAuth(view());
    const hero = screen.getByTestId("trend-hero");
    expect(hero).toHaveTextContent("23 oz");
    expect(hero).toHaveTextContent(/average per day/i);
    expect(hero).toHaveTextContent(/dec 13 - 19/i);
  });

  it("reports the low, the high and how many days were logged", () => {
    renderWithAuth(
      view({
        history: week([
          aSummary("2026-12-19", { bottleOz: 28 }),
          aSummary("2026-12-17", { bottleOz: 20 }),
        ]),
      }),
    );
    const stats = screen.getByRole("list", { name: /summary/i });
    expect(within(stats).getByText("20 oz")).toBeVisible();
    expect(within(stats).getByText("28 oz")).toBeVisible();
    expect(within(stats).getByText("2 of 7")).toBeVisible();
  });

  it("lists every day in a table, newest first, linking to the day", () => {
    renderWithAuth(view());
    const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(7);
    expect(rows[0]).toHaveTextContent(/Sat, Dec 19/);
    expect(rows[0]).toHaveTextContent("20 oz");
    expect(rows[0]).toHaveTextContent("5 bottles");
    expect(within(rows[0]!).getByRole("link")).toHaveAttribute("href", "/history/2026-12-19");
    expect(rows[6]).toHaveTextContent(/Sun, Dec 13/);
  });

  it("shows an unlogged day as not logged, without a link", () => {
    renderWithAuth(view({ history: week([aSummary("2026-12-19")]) }));
    const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1);
    expect(rows[1]).toHaveTextContent(/Fri, Dec 18/);
    expect(rows[1]).toHaveTextContent(/not logged/i);
    expect(within(rows[1]!).queryByRole("link")).toBeNull();
  });

  it("reads out the tapped day and links to it", () => {
    const { container } = renderWithAuth(view());
    fireEvent.click(container.querySelectorAll("[data-slot]")[6]!);
    const readout = screen.getByRole("status");
    expect(readout).toHaveTextContent(/Sat, Dec 19/);
    expect(readout).toHaveTextContent("20 oz");
    expect(readout).toHaveTextContent("5 bottles");
    expect(within(readout).getByRole("link", { name: /view day/i })).toHaveAttribute(
      "href",
      "/history/2026-12-19",
    );
  });

  it("switches to weekly averages on a long period", () => {
    const history: History = {
      range: { from: "2026-09-21", to: "2026-12-19" },
      firstDate: "2026-06-01",
      summaries: summariesEnding("2026-12-19", 90).map((s) => ({ ...s, bottleOz: 24 })),
    };
    renderWithAuth(view({ preset: "90", history }));
    expect(screen.getByRole("heading", { name: /by week/i })).toBeVisible();
    const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1);
    expect(rows[0]).toHaveTextContent(/Dec 13 - 19/);
    expect(rows[0]).toHaveTextContent("24 oz");
    expect(rows[0]).toHaveTextContent(/7 of 7 days/);
  });

  it("calls weekly clock values points, not bars", () => {
    const history: History = {
      range: { from: "2026-09-21", to: "2026-12-19" },
      firstDate: "2026-06-01",
      summaries: summariesEnding("2026-12-19", 90),
    };
    renderWithAuth(view({ metric: metricById("wakeTime")!, preset: "90", history }));
    expect(screen.getByText("Each point is a weekly average. Tap one to read it.")).toBeVisible();
  });

  it("shows when naps happen on the nap time trend only", () => {
    const { unmount } = renderWithAuth(view({ metric: metricById("naps")! }));
    expect(screen.getByRole("heading", { name: /when naps happen/i })).toBeVisible();
    expect(screen.getByRole("img", { name: /nap timing/i })).toBeVisible();
    unmount();
    renderWithAuth(view());
    expect(screen.queryByRole("heading", { name: /when naps happen/i })).toBeNull();
  });

  it("says when nothing was logged in the period", () => {
    renderWithAuth(view({ history: week([]) }));
    expect(screen.getByText(/nothing logged/i)).toBeVisible();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("passes period changes up", async () => {
    const onPresetChange = vi.fn();
    renderWithAuth(view({ onPresetChange }));
    await userEvent.click(screen.getByRole("radio", { name: /last 30 days/i }));
    expect(onPresetChange).toHaveBeenCalledWith("30");
  });

  it("dims the chart while a new period loads", () => {
    const { container } = renderWithAuth(view({ stale: true }));
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
  });
});
