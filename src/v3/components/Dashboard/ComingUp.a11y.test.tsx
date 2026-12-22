import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import type { TimeMin } from "@/v3/schemas";
import { aProjectedBottle, aProjectedNap } from "@/v3/__tests__/factories";
import { axe } from "@/test-utils";
import { ComingUp } from "./ComingUp";

describe("ComingUp a11y", () => {
  it("has no axe violations", async () => {
    const { container } = render(
      <ComingUp
        events={[
          aProjectedNap({ startTime: (14 * 60 + 55) as TimeMin }),
          aProjectedBottle({ startTime: (16 * 60 + 30) as TimeMin }),
        ]}
        nowMinutes={(13 * 60 + 10) as TimeMin}
        putdownLeadMinutes={20}
      />,
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});
