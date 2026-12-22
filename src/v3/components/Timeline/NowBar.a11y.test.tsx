import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { NowBar } from "./NowBar";
import { axe } from "@/test-utils";

describe("NowBar a11y", () => {
  it("has no structural a11y violations", async () => {
    const { container } = render(
      <NowBar
        topPx={150}
        axisWidthPx={48}
        nowMinutes={9 * 60 + 30}
        status={{ text: "Awake 20m", topPx: 154, leftPx: 50 }}
      />,
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});
