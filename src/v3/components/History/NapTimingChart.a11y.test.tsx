import { describe, it } from "vitest";
import { expectNoA11yViolations } from "@/test-utils";
import { buildNapGrid } from "@/v3/lib/history/napTiming";
import { NapTimingChart } from "./NapTimingChart";
import { summariesEnding } from "./historyFixtures";

describe("NapTimingChart a11y", () => {
  it("has no axe violations", async () => {
    const grid = buildNapGrid(summariesEnding("2026-12-19", 7), {
      from: "2026-12-13",
      to: "2026-12-19",
    });
    await expectNoA11yViolations(<NapTimingChart grid={grid} label="Nap timing, Dec 13 - 19" />);
  });
});
