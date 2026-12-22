import { describe, expect, it } from "vitest";
import { putdownStartFor } from "./putdownStart";

describe("putdownStartFor (ENGINE_SPEC R6.2)", () => {
  it("is the lead before the sleep's start", () => {
    expect(putdownStartFor({ startTime: 9 * 60 }, 15)).toBe(8 * 60 + 45);
  });

  it("does not clamp a sleep that starts within the lead of midnight", () => {
    expect(putdownStartFor({ startTime: 5 }, 15)).toBe(-10);
  });
});
