/**
 * Mistakes and corrections, in clock times: what the graders of BOTTLE_IDENTITY_SCOPE.md tried
 * against the design. Default settings: wake 7:00, forecasts at 7:10, 10:10, 13:10 and 16:10.
 */

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { at, everyHours, openDay } from "./bottleDay";

beforeAll(() => void vi.useFakeTimers({ toFake: ["Date"] }));
afterAll(() => void vi.useRealTimers());

const next = (day: ReturnType<typeof openDay>) => day.ahead().split(" ")[0];

describe("a wrong time typed and set back", () => {
  it("at 14:00, 9:00 typed as the wake time and set back to 7:00", () => {
    const day = openDay({ now: at(14) });
    const before = day.all();
    day.wake(at(9));
    expect(day.past()).toBe("7:10 10:10 13:10");
    day.wake(at(7));
    expect(day.all()).toBe(before);
  });

  it("at 16:05, 15:00 typed as bedtime and corrected to 18:30 at 18:40: the 16:10 counts", () => {
    const day = openDay({ now: at(16, 5) });
    day.bed(at(15));
    expect(day.all()).toBe("7:10 10:10 13:10");
    day.tick(at(18, 40));
    day.bed(at(18, 30));
    expect(day.all()).toBe("7:10 10:10 13:10 16:10");
  });

  it("8:00 typed at 8:01, fed at 8:05, set back to 7:00: the 7:10 is back", async () => {
    const day = openDay({ now: at(8, 1) });
    day.wake(at(8));
    expect(day.past()).toBe("");
    day.tick(at(8, 5));
    await day.plus(at(8, 5));
    day.tick(at(8, 6));
    day.wake(at(7));
    expect(day.past()).toBe("7:10 8:05");
  });

  it("the 7:10 deleted at 7:11, then a wrong wake time set back: the next is still the 10:10", async () => {
    const day = openDay({ now: at(7, 11) });
    await day.del(at(7, 10));
    day.tick(at(7, 12));
    const before = day.all();
    day.wake(at(7, 5));
    day.wake(at(7));
    expect(day.all()).toBe(before);
    expect(next(day)).toBe("10:10");
  });

  it("at 13:00, 12:50 typed, the 7:10 deleted, set back: only the 10:10 is left", async () => {
    const day = openDay({ now: at(13) });
    day.wake(at(12, 50));
    expect(day.past()).toBe("7:10");
    await day.del(at(7, 10));
    day.wake(at(7));
    expect(day.past()).toBe("10:10");
  });
});

describe("the bottle a late wake time took", () => {
  const woke745 = () => {
    const day = openDay({ now: at(8) });
    day.wake(at(7, 45));
    return day;
  };

  it("goes for good when the first bottle that replaced it is deleted", async () => {
    const day = woke745();
    day.tick(at(8, 15));
    expect(day.past()).toBe("8:10");
    await day.del(at(8, 10));
    day.wake(at(7));
    expect(day.past()).toBe("");
    expect(day.server().stored.filter((e) => e.type === "bottle")).toEqual([]);
  });

  it("goes for good once the first bottle counted: setting the time back leaves one bottle", () => {
    const day = woke745();
    day.tick(at(8, 15));
    day.wake(at(7));
    expect(day.past()).toBe("8:10");
    expect(day.server().stored.map((e) => e.startTime)).toEqual([at(8, 10)]);
  });

  it("does not change when the same wake time is saved again", () => {
    const day = woke745();
    const before = day.all();
    day.tick(at(8, 1));
    day.wake(at(7, 45));
    expect(day.all()).toBe(before);
  });
});

describe("the first bottle after a wake time", () => {
  it("a + at 8:02 by mistake, deleted at 8:03: the 8:10 is next again", async () => {
    const day = openDay({ now: at(8) });
    day.wake(at(7, 45));
    day.tick(at(8, 2));
    await day.plus(at(8, 2));
    expect(next(day)).not.toBe("8:10");
    day.tick(at(8, 3));
    await day.del(at(8, 2));
    expect(next(day)).toBe("8:10");
  });

  it("moved from 8:10 to 8:30 and deleted at 8:03: the 8:10 is next again", async () => {
    const day = openDay({ now: at(8) });
    day.wake(at(7, 45));
    day.tick(at(8, 2));
    await day.edit(at(8, 10), at(8, 30));
    day.tick(at(8, 3));
    await day.del(at(8, 30));
    expect(next(day)).toBe("8:10");
  });

  it("moved from 8:10 to 8:40 and deleted at 8:15, then woke 7:50: no bottle at 8:25", async () => {
    const day = openDay({ now: at(8) });
    day.wake(at(7, 45));
    day.tick(at(8, 1));
    await day.edit(at(8, 10), at(8, 40));
    day.tick(at(8, 15));
    await day.del(at(8, 40));
    expect(next(day)).toBe("11:30");
    day.wake(at(7, 50));
    expect(day.past()).toBe("");
    expect(next(day)).toBe("11:35"); // the naps after it start 5 minutes later
  });

  it("fed 7:36 with +, woke 7:30 corrected to 7:25: no second bottle", async () => {
    const day = openDay({ now: at(7, 31) });
    day.wake(at(7, 30));
    day.tick(at(7, 37));
    await day.plus(at(7, 36));
    day.tick(at(8));
    day.wake(at(7, 25));
    expect(day.past()).toBe("7:36");
  });

  it("the same feed entered before or after the wake time gives the same day", async () => {
    const feedFirst = openDay({ now: at(7, 51) });
    await feedFirst.plus(at(7, 50));
    feedFirst.tick(at(8));
    feedFirst.wake(at(7, 45));
    const wakeFirst = openDay({ now: at(7, 50) });
    wakeFirst.wake(at(7, 45));
    wakeFirst.tick(at(7, 51));
    await wakeFirst.plus(at(7, 50));
    wakeFirst.tick(at(8));
    expect(feedFirst.past()).toBe("7:50");
    expect(feedFirst.all()).toBe(wakeFirst.all());
  });

  it("the 7:40 edited to 9:15, woke 7:30 corrected to 7:25: nothing is left at 7:40", async () => {
    const day = openDay({ now: at(7, 32) });
    day.wake(at(7, 30));
    day.tick(at(9, 20));
    await day.edit(at(7, 40), at(9, 15));
    day.wake(at(7, 25));
    expect(day.past()).toBe("9:15");
  });

  it("a + at 8:00 beside the 7:10, woke 7:05: both stay", async () => {
    const day = openDay({ now: at(8, 10) });
    await day.plus(at(8));
    day.wake(at(7, 5));
    expect(day.past()).toBe("7:10 8:00");
  });
});

describe("the first bottle was deleted, then the wake time corrected", () => {
  it("woke 7:30, the 7:40 deleted at 8:00, corrected to 7:25: it stays gone", async () => {
    const day = openDay({ now: at(7, 32) });
    day.wake(at(7, 30));
    day.tick(at(8));
    await day.del(at(7, 40));
    day.wake(at(7, 25));
    expect(day.past()).toBe("");
  });

  it("the 7:10 deleted at 7:40 because he is asleep, woke 8:30: he has a first bottle", async () => {
    const day = openDay({ now: at(7, 40) });
    await day.del(at(7, 10));
    day.tick(at(8, 31));
    day.wake(at(8, 30));
    expect(next(day)).toBe("8:40");
  });

  // The usual first bottle, 7:20, is still ahead, but the one that was deleted was his first.
  it("woke 6:55, the 7:05 deleted at 7:06, corrected to 7:00 at 7:07: the next stays 10:05", async () => {
    const day = openDay({ now: at(7, 6), wake: at(6, 55) });
    expect(day.past()).toBe("7:05");
    await day.del(at(7, 5));
    expect(next(day)).toBe("10:05");
    day.tick(at(7, 7));
    day.wake(at(7));
    expect(next(day)).toBe("10:05");
  });

  it("the 7:10 moved to 7:40 and deleted at 7:46, woke 7:15: the next is still the 10:10", async () => {
    const day = openDay({ now: at(7, 45) });
    await day.edit(at(7, 10), at(7, 40));
    day.tick(at(7, 46));
    await day.del(at(7, 40));
    expect(next(day)).toBe("10:10");
    day.tick(at(8));
    day.wake(at(7, 15));
    expect(next(day)).toBe("10:10");
  });

  it("the interval changed in between, woke 6:45: the next is still the 10:10", async () => {
    const day = openDay({ now: at(7, 45) });
    await day.del(at(7, 10));
    day.set(everyHours(210));
    day.tick(at(7, 50));
    day.wake(at(6, 45));
    expect(next(day)).toBe("10:10");
  });

  it("one phone edits the 7:10 to 7:40, the other deletes it from its old screen, woke 7:20", async () => {
    const day = openDay({ now: at(7, 45) });
    day.touch();
    const other = day.phone();
    await day.edit(at(7, 10), at(7, 40));
    day.tick(at(7, 46));
    await day.del(at(7, 10), other);
    expect(day.past()).toBe("");
    day.tick(at(8));
    day.wake(at(7, 20));
    expect(next(day)).toBe("10:10");
  });
});

it("a nap started at 12:55 does not nudge the 13:10 back before a save at 13:00", () => {
  const day = openDay({ now: at(13) });
  day.startNap(3, at(12, 55));
  expect(day.past()).toBe("7:10 10:10");
  expect(next(day)).toBe("13:10");
});
