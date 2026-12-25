/**
 * Seam test (2026-06-02 Jake prod bug): recording a forecast bottle at another time must MOVE it,
 * not leave the forecast beside it. The real drawer hook writes through the real step into the
 * real engine and render pass. Each layer passed its own tests; the duplicate lived at the join.
 */

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { at, openDay } from "./bottleDay";

beforeAll(() => void vi.useFakeTimers({ toFake: ["Date"] }));
afterAll(() => void vi.useRealTimers());

describe("seam: a forecast recorded at another time is one bottle, not two", () => {
  it("the 13:10 logged at 13:30", async () => {
    const day = openDay({ now: at(13, 30) });
    await day.edit(at(13, 10), at(13, 30));
    expect(day.all()).toBe("7:10 10:10 13:30 16:05");
    expect(day.history().slice(0, 3)).toEqual([at(7, 10), at(10, 10), at(13, 30)]);
  });

  it("the 16:05, still ahead at 15:30, moved to 16:00 and then to 16:10: the 13:10 stays", async () => {
    const day = openDay({ now: at(15, 30) });
    await day.edit(at(16, 5), at(16));
    await day.edit(at(16), at(16, 10));
    expect(day.all()).toBe("7:10 10:10 13:10 16:10");
  });

  it("moved to 16:45 and then to 16:50, both ahead: no 16:05 comes back", async () => {
    const day = openDay({ now: at(15, 30) });
    await day.edit(at(16, 5), at(16, 45));
    await day.edit(at(16, 45), at(16, 50));
    expect(day.all()).toBe("7:10 10:10 13:10 16:50");
  });

  it("the 13:10 corrected to 14:05 and then to 14:00: no 13:10 comes back", async () => {
    const day = openDay({ now: at(15, 30) });
    await day.edit(at(13, 10), at(14, 5));
    await day.edit(at(14, 5), at(14));
    expect(day.past()).toBe("7:10 10:10 14:00");
  });

  // R5.9: a doc id is not a time, so a feed saved onto a time another was first saved at is not it.
  it("a forecast saved onto a time an edited feed was first logged at keeps both", async () => {
    const day = openDay({ now: at(15, 30) });
    await day.edit(at(10, 10), at(9));
    await day.edit(at(9), at(9, 20));
    await day.edit(at(7, 10), at(9));
    expect(day.past()).toBe("9:00 9:20 13:10");
  });

  it("a forecast recorded while a nap is logged over it stays one bottle", async () => {
    const day = openDay({ now: at(11) });
    await day.edit(at(10, 10), at(10, 20));
    day.nap(2, at(10), at(10, 45));
    expect(day.past()).toBe("7:10 10:20");
  });
});
