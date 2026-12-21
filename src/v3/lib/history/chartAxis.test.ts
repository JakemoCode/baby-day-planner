import { describe, expect, it } from "vitest";
import { axisFor } from "./chartAxis";

describe("axisFor", () => {
  it("starts amounts at zero and rounds the top to a clean step", () => {
    expect(axisFor("amount", [18, 24.5, 27])).toEqual({ min: 0, max: 30, ticks: [0, 10, 20, 30] });
    expect(axisFor("amount", [3, 4.5])).toEqual({ min: 0, max: 6, ticks: [0, 2, 4, 6] });
  });

  it("starts durations at zero and steps in whole hours", () => {
    expect(axisFor("duration", [150, 185, 240])).toEqual({
      min: 0,
      max: 240,
      ticks: [0, 60, 120, 180, 240],
    });
    expect(axisFor("duration", [600, 690])).toEqual({
      min: 0,
      max: 720,
      ticks: [0, 180, 360, 540, 720],
    });
  });

  it("uses half-hour steps for short durations", () => {
    expect(axisFor("duration", [35, 50])).toEqual({ min: 0, max: 60, ticks: [0, 30, 60] });
  });

  it("frames clock times around the data instead of starting at midnight", () => {
    expect(axisFor("clock", [6 * 60 + 40, 7 * 60 + 10])).toEqual({
      min: 6 * 60 + 30,
      max: 7 * 60 + 30,
      ticks: [390, 420, 450],
    });
  });

  it("widens the clock step when times spread over several hours", () => {
    const axis = axisFor("clock", [18 * 60 + 10, 21 * 60 + 50]);
    expect(axis.min).toBe(18 * 60);
    expect(axis.max).toBe(22 * 60);
    expect(axis.ticks).toEqual([1080, 1140, 1200, 1260, 1320]);
  });

  it("returns a usable axis when there is no data", () => {
    expect(axisFor("amount", [])).toEqual({ min: 0, max: 1, ticks: [0, 1] });
    const clock = axisFor("clock", []);
    expect(clock.max).toBeGreaterThan(clock.min);
  });
});
