import { describe, it } from "vitest";
import { expectNoA11yViolations } from "@/test-utils";
import { PeriodPicker } from "./PeriodPicker";

describe("PeriodPicker a11y", () => {
  it("has no axe violations", async () => {
    await expectNoA11yViolations(<PeriodPicker value="14" onChange={() => {}} />);
  });
});
