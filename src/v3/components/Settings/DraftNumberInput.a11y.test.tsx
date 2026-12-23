import { describe, expect, it } from "vitest";
import { axe, render } from "@/test-utils";
import { DraftNumberInput } from "./DraftNumberInput";

describe("DraftNumberInput a11y", () => {
  it("has no violations when labelled", async () => {
    const { container } = render(
      <DraftNumberInput aria-label="Minutes" value={90} onText={() => {}} />,
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});
