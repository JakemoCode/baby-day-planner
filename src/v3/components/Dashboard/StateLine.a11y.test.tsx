import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import type { TimeMin } from "@/v3/schemas";
import { aRecordedNap } from "@/v3/__tests__/factories";
import { axe } from "@/test-utils";
import { StateLine } from "./StateLine";

describe("StateLine a11y", () => {
  it("has no axe violations with a nap in progress", async () => {
    const { container } = render(
      <StateLine
        inProgressNap={aRecordedNap({ startTime: (12 * 60 + 30) as TimeMin })}
        nowMinutes={(13 * 60 + 10) as TimeMin}
        onEndNap={() => {}}
      />,
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});
