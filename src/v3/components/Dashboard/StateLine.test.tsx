import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { TimeMin } from "@/v3/schemas";
import { aRecordedBedtime, aRecordedNap } from "@/v3/__tests__/factories";
import { StateLine } from "./StateLine";

const NOW = (13 * 60 + 10) as TimeMin;

describe("StateLine", () => {
  it("says how long the baby has been awake", () => {
    render(
      <StateLine awakeSince={(12 * 60 + 50) as TimeMin} nowMinutes={NOW} onEndNap={vi.fn()} />,
    );
    expect(screen.getByText("Awake").parentElement).toHaveTextContent("Awake 20m");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("says how long a nap has run and ends it from the button", async () => {
    const onEndNap = vi.fn();
    const nap = aRecordedNap({ startTime: (12 * 60 + 30) as TimeMin });
    render(
      <StateLine
        inProgressNap={nap}
        awakeSince={(10 * 60) as TimeMin}
        nowMinutes={NOW}
        onEndNap={onEndNap}
      />,
    );
    expect(screen.getByText("Napping").parentElement).toHaveTextContent("Napping 40m");
    await userEvent.click(screen.getByRole("button", { name: "End nap" }));
    expect(onEndNap).toHaveBeenCalledExactlyOnceWith(nap, expect.any(Number));
  });

  it("puts the night ahead of a nap and offers no button", () => {
    const bedtime = aRecordedBedtime({ start: (18 * 60 + 40) as TimeMin });
    render(
      <StateLine
        inProgressBedtime={bedtime}
        inProgressNap={aRecordedNap()}
        nowMinutes={(19 * 60 + 30) as TimeMin}
        onEndNap={vi.fn()}
      />,
    );
    expect(screen.getByText("Asleep for the night").parentElement).toHaveTextContent(
      "Asleep for the night 50m",
    );
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("announces a change of state, not each passing minute", () => {
    render(
      <StateLine awakeSince={(12 * 60 + 50) as TimeMin} nowMinutes={NOW} onEndNap={vi.fn()} />,
    );
    const live = screen.getByText("Awake");
    expect(live).toHaveAttribute("aria-live", "polite");
    expect(live).toHaveTextContent(/^Awake$/);
  });

  it("renders nothing before the day's wake time", () => {
    const { container } = render(<StateLine nowMinutes={NOW} onEndNap={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });
});
