import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { axe } from "@/test-utils";
import { Scoreboard } from "./Scoreboard";

describe("Scoreboard a11y", () => {
  it("has no axe violations", async () => {
    const { container } = render(
      <Scoreboard fed={{ count: 2, oz: 11.5 }} pumped={{ count: 2, oz: 10.5 }} />,
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});
