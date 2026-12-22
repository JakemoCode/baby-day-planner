/** Bunched instants: one tap target that lists every event by name. Integration in TimelineV3.test.tsx. */

import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Event, OwnersConfig } from "../../schemas";
import { NO_OWNER } from "../../schemas";
import { CollapsedInstantCluster } from "./CollapsedInstantCluster";

const owners: OwnersConfig = {
  parent1: { displayName: "Sam" },
  parent2: { displayName: "Alex" },
  other: [],
};

const ev = (overrides: Partial<Event>): Event => ({
  id: "e",
  dayId: "d-1",
  eventKey: "x",
  type: "bottle",
  kind: "instant",
  startTime: 9 * 60,
  label: "x",
  hasPutdown: false,
  owner: NO_OWNER,
  lifecycle: { state: "projected" },
  ...overrides,
});

function renderCluster(items: Event[]) {
  const onTap = vi.fn();
  render(
    <CollapsedInstantCluster
      items={items}
      startMinutes={Math.min(...items.map((e) => e.startTime))}
      endMinutes={Math.max(...items.map((e) => e.startTime))}
      topPx={100}
      rightPx={0}
      widthPx={144}
      owners={owners}
      colorMode="type"
      onTap={onTap}
    />,
  );
  return onTap;
}

describe("CollapsedInstantCluster", () => {
  it("lists each event with its own time and owner initial", () => {
    renderCluster([
      ev({ id: "a", label: "Bottle 3" }),
      ev({ id: "b", label: "Cook", startTime: 9 * 60 + 5, owner: { slot: "parent1" } }),
    ]);
    for (const text of ["Bottle 3", "9a", "Cook", "9:05a", "S"]) {
      expect(screen.getByText(text)).toBeVisible();
    }
  });

  it("uses four lines at most and counts the rest", () => {
    renderCluster(Array.from({ length: 6 }, (_, i) => ev({ id: `${i}`, label: `Item ${i + 1}` })));
    expect(screen.getAllByTestId("instant-row")).toHaveLength(3);
    expect(screen.getByText("+3 more")).toBeVisible();
  });

  it("invokes onTap when tapped", async () => {
    const onTap = renderCluster([ev({ id: "a" }), ev({ id: "b" })]);
    await userEvent.click(screen.getByRole("button"));
    expect(onTap).toHaveBeenCalledTimes(1);
  });

  it("reads out the count, the time and every name", () => {
    renderCluster([
      ev({ id: "a", label: "Bottle 3" }),
      ev({ id: "b", label: "Cook", startTime: 9 * 60 + 5 }),
    ]);
    expect(
      screen.getByRole("button", {
        name: "2 events from 9a to 9:05a: Bottle 3, Cook. Tap to view",
      }),
    ).toBeVisible();
  });
});
