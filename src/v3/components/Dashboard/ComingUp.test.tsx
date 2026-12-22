import { describe, it, expect } from "vitest";
import { render, screen, within } from "@testing-library/react";
import type { TimeMin } from "@/v3/schemas";
import { aProjectedBottle, aProjectedNap } from "@/v3/__tests__/factories";
import { ComingUp } from "./ComingUp";

const NOW = (13 * 60 + 10) as TimeMin;

describe("ComingUp", () => {
  it("gives each event a row with its time, its name and how far off it is", () => {
    render(
      <ComingUp
        events={[
          aProjectedNap({ label: "Nap 3", startTime: (14 * 60 + 55) as TimeMin }),
          aProjectedBottle({ label: "Bottle 4", startTime: (16 * 60 + 30) as TimeMin }),
        ]}
        nowMinutes={NOW}
      />,
    );
    const rows = within(screen.getByRole("list", { name: "Coming up" })).getAllByRole("listitem");
    expect(rows.map((r) => r.textContent)).toEqual([
      "2:55 PMNap 3in 1h 45m",
      "4:30 PMBottle 4in 3h 20m",
    ]);
  });

  it("renders nothing when the list is empty", () => {
    const { container } = render(<ComingUp events={[]} nowMinutes={NOW} />);
    expect(container).toBeEmptyDOMElement();
  });
});
