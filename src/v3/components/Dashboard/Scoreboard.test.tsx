import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { Scoreboard } from "./Scoreboard";

describe("Scoreboard", () => {
  it("shows ounces fed with the bottle count, and ounces pumped with the pump count", () => {
    render(<Scoreboard fed={{ count: 2, oz: 11.5 }} pumped={{ count: 3, oz: 14 }} />);
    const fed = screen.getByText("Fed today").parentElement;
    expect(fed).toHaveTextContent("11.5 oz");
    expect(fed).toHaveTextContent("2 bottles");
    const pumped = screen.getByText("Pumped today").parentElement;
    expect(pumped).toHaveTextContent("14 oz");
    expect(pumped).toHaveTextContent("3 pumps");
  });

  it("says '1 bottle' and '1 pump' for one of each", () => {
    render(<Scoreboard fed={{ count: 1, oz: 5 }} pumped={{ count: 1, oz: 4.25 }} />);
    expect(screen.getByText("1 bottle")).toBeVisible();
    expect(screen.getByText("1 pump")).toBeVisible();
  });

  it("leaves the pumped half out on a day with no pumps", () => {
    render(<Scoreboard fed={{ count: 0, oz: 0 }} />);
    expect(screen.getByText("Fed today").parentElement).toHaveTextContent("0 oz");
    expect(screen.queryByText("Pumped today")).toBeNull();
  });
});
