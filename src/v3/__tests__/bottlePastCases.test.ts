/**
 * The named cases of BOTTLE_IDENTITY_SCOPE.md, in clock times, on a new household's settings:
 * wake 7:00, a bottle every 3 hours, forecasts at 7:10, 10:10, 13:10 and 16:10 (16:05 while the
 * fourth nap is still ahead). Expected times are worked out by hand from the doc.
 */

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { at, bedtimeAt, clock, isForecast, nap, openDay } from "./bottleDay";
import { aRecordedBottle } from "./factories";

beforeAll(() => void vi.useFakeTimers({ toFake: ["Date"] }));
afterAll(() => void vi.useRealTimers());

const dream = { dreamFeedEnabled: true, dreamFeedTime: at(22) };

describe("F97: a passed forecast beside the feed that replaced it", () => {
  // BOTTLE_IDENTITY_SCOPE.md section 5, row 1.
  it.each([-15, -10, 10, 15])(
    "bedtime 19:15, the 19:10 edited by %i minutes moves, every round, and is in History once",
    async (delta) => {
      const day = openDay({ now: at(19, 45), seeds: [bedtimeAt(at(19, 15))] });
      const before = "7:10 10:10 13:10 16:10";
      const fed = at(19, 10) + delta;
      await day.edit(at(19, 10), fed);
      const evening = () => day.times().filter((t) => t > at(17));
      expect(evening()).toEqual([fed]);
      expect(day.history().filter((t) => t > at(17))).toEqual([fed]);
      await day.edit(fed, at(19, 10));
      expect(evening()).toEqual([at(19, 10)]);
      await day.del(at(19, 10));
      expect(day.all()).toBe(before);
      expect(day.historyShown()).toBe(before);
    },
  );

  it("bedtime 18:55, the 16:10 edited to 18:50 is the 18:50", async () => {
    const day = openDay({ now: at(19), seeds: [bedtimeAt(at(18, 55))] });
    await day.edit(at(16, 10), at(18, 50));
    expect(day.all()).toBe("7:10 10:10 13:10 18:50");
    expect(day.historyShown()).toBe("7:10 10:10 13:10 18:50");
  });

  // Row 2: + always adds.
  it("bedtime 18:55, + at 18:50 leaves the 16:10", async () => {
    const day = openDay({ now: at(19), seeds: [bedtimeAt(at(18, 55))] });
    await day.plus(at(18, 50));
    expect(day.all()).toBe("7:10 10:10 13:10 16:10 18:50");
  });

  it("correcting bedtime from 19:45 to 19:15 brings back nothing a feed replaced", async () => {
    const day = openDay({ now: at(20, 30), seeds: [bedtimeAt(at(19, 45))] });
    await day.edit(at(19, 10), at(19, 20));
    expect(day.all()).toBe("7:10 10:10 13:10 16:10 19:20");
    day.bed(at(19, 15));
    expect(day.all()).toBe("7:10 10:10 13:10 16:10 19:20");
  });

  // Row 5.
  it("a forgotten 9:48 puts no forecast beside the 15:59", async () => {
    const day = openDay({ now: at(16, 30) });
    await day.plus(at(15, 59));
    await day.plus(at(9, 48));
    expect(day.past()).toBe("7:10 9:48 10:10 13:10 15:59");
  });

  it("the feed is on the day at 15:49 and 15:59: deleting 15:59 brings nothing, every round", async () => {
    const day = openDay({ now: at(16, 30) });
    await day.plus(at(15, 49));
    await day.plus(at(9, 48));
    for (let round = 0; round < 3; round++) {
      await day.plus(at(15, 59));
      await day.del(at(15, 59));
      expect(day.past()).toBe("7:10 9:48 10:10 13:10 15:49");
    }
  });

  // Row 3.
  it("13:20 typed at 13:05: both count at 13:30, and either can be deleted", async () => {
    for (const [gone, left] of [
      [at(13, 10), "7:10 10:10 13:20"],
      [at(13, 20), "7:10 10:10 13:10"],
    ] as const) {
      const day = openDay({ now: at(13, 5) });
      await day.plus(at(13, 20));
      day.tick(at(13, 30));
      expect(day.past()).toBe("7:10 10:10 13:10 13:20");
      await day.del(gone);
      expect(day.past()).toBe(left);
      expect(day.ahead()).toBe("16:05");
    }
  });
});

describe("F99: one feed removes no passed forecast", () => {
  it("nap at 9:40, + 9:45: the 7:10 and the 9:40 both stay", async () => {
    const day = openDay({ now: at(16, 30), seeds: [nap(1, at(9, 40), at(10, 40))] });
    const before = day.times().filter((t) => t <= at(16, 30));
    expect(before.slice(0, 2)).toEqual([at(7, 10), at(9, 40)]);
    await day.plus(at(9, 45));
    expect(day.times().filter((t) => t <= at(16, 30))).toEqual(
      [...before, at(9, 45)].sort((a, b) => a - b),
    );
  });

  it("nap at 10:10, + 12:55: the 12:50 stays", async () => {
    const day = openDay({ now: at(16, 30), seeds: [nap(1, at(10, 10), at(11, 10))] });
    await day.plus(at(12, 55));
    expect(day.times().filter((t) => t <= at(13))).toEqual([
      at(7, 10),
      at(10, 10),
      at(12, 50),
      at(12, 55),
    ]);
  });
});

describe("F73: a forecast moved later leaves nothing at its old time", () => {
  it("at 14:00 the 16:05 is moved to 19:25", async () => {
    const day = openDay({ now: at(14) });
    await day.edit(at(16, 5), at(19, 25));
    expect(day.all()).toBe("7:10 10:10 13:10 19:25");
    expect(day.bottles().at(-1)!.lifecycle.state).toBe("recorded");
    day.tick(at(19, 30));
    expect(day.past()).toBe("7:10 10:10 13:10 19:25");
    expect(day.historyShown()).toBe("7:10 10:10 13:10 19:25");
  });

  it("at 10:30 the 16:05 is moved to 16:30: the 13:10 stays", async () => {
    const day = openDay({ now: at(10, 30) });
    await day.edit(at(16, 5), at(16, 30));
    expect(day.all()).toBe("7:10 10:10 13:10 16:30");
  });

  it("the 13:10 moved to 17:00 also removes the 16:05", async () => {
    const day = openDay({ now: at(13) });
    await day.edit(at(13, 10), at(17));
    expect(day.all()).toBe("7:10 10:10 17:00");
  });

  it("deleted before its old time, the day is as if it had not moved", async () => {
    const day = openDay({ now: at(14) });
    await day.edit(at(16, 5), at(19, 25));
    day.tick(at(14, 10));
    await day.del(at(19, 25));
    expect(day.all()).toBe("7:10 10:10 13:10 16:05");
  });

  it("deleted after its old time, the 16:05 does not come back", async () => {
    const day = openDay({ now: at(14) });
    await day.edit(at(16, 5), at(19, 25));
    day.tick(at(17));
    await day.del(at(19, 25));
    expect(day.all()).toBe("7:10 10:10 13:10");
  });

  it("the 13:10 moved to 13:40 at 13:00 and deleted is the 13:10 again", async () => {
    const day = openDay({ now: at(13) });
    await day.edit(at(13, 10), at(13, 40));
    await day.del(at(13, 40));
    expect(day.all()).toBe("7:10 10:10 13:10 16:05");
  });

  it("a + typed ahead and then corrected is not a moved forecast: the forecast beside it stays", async () => {
    const day = openDay({ now: at(13) });
    await day.plus(at(13, 20));
    await day.edit(at(13, 20), at(13, 30));
    expect(day.all()).toBe("7:10 10:10 13:10 13:30 16:05");
  });
});

describe("F92: one feed is in History once", () => {
  it("the 10:10 logged at 10:20 and corrected to 12:00", async () => {
    const day = openDay({ now: at(13) });
    await day.edit(at(10, 10), at(10, 20));
    await day.edit(at(10, 20), at(12));
    expect(day.past()).toBe("7:10 12:00");
    expect(day.ahead()).toBe("15:00 18:00");
    expect(day.historyShown()).toBe("7:10 12:00 15:00 18:00");
  });

  it.each([at(10, 20), at(12)])(
    "the 7:10 saved at minute %i takes one place, not two",
    async (t) => {
      const day = openDay({ now: at(15, 30) });
      await day.edit(at(7, 10), t);
      expect(day.history().filter((x) => x < at(13))).toEqual([at(10, 10), t]);
    },
  );

  it("a + at 10:10 corrected to 12:00 is not frozen at 10:10 again", async () => {
    const day = openDay({ now: at(15, 30) });
    await day.del(at(10, 10));
    await day.plus(at(10, 10));
    await day.edit(at(10, 10), at(12));
    expect(day.history().filter((x) => x < at(13))).toEqual([at(7, 10), at(12)]);
  });
});

describe("section 4: what a delete does to the bottles ahead", () => {
  it("11:00, the 10:10 deleted: 13:10 and 16:05 stay, and a feed at 11:15 makes them 14:20 and 17:20", async () => {
    const day = openDay({ now: at(11) });
    expect(day.ahead()).toBe("13:10 16:05");
    await day.del(at(10, 10));
    expect([day.past(), day.ahead()]).toEqual(["7:10", "13:10 16:05"]);
    day.tick(at(11, 20));
    await day.plus(at(11, 15));
    expect([day.past(), day.ahead()].join(" | ")).toMatch(/^7:10 11:15 \| /);
    expect(day.ahead()).toBe("14:20 17:20");
  });

  it("10:30, + 10:00 and the 10:10 deleted: counted from the 10:00", async () => {
    const day = openDay({ now: at(10, 30) });
    await day.plus(at(10));
    expect(day.ahead()).toBe("13:10 16:05");
    await day.del(at(10, 10));
    expect(day.ahead()).toBe("13:00 16:00 18:50");
  });

  it("14:00, the 10:10 deleted: the 16:05 stays", async () => {
    const day = openDay({ now: at(14) });
    await day.del(at(10, 10));
    expect([day.past(), day.ahead()]).toEqual(["7:10 13:10", "16:05"]);
  });

  // Row 4.
  it("the 7:10 logged at 7:15 and deleted is gone for the day", async () => {
    const day = openDay({ now: at(8) });
    await day.edit(at(7, 10), at(7, 15));
    await day.del(at(7, 15));
    expect([day.past(), day.ahead()]).toEqual(["", "10:10 13:10 16:05"]);
  });

  it("the 10:10 deleted, then + 10:00 at 13:00: the 13:10 stays next", async () => {
    const day = openDay({ now: at(13) });
    await day.del(at(10, 10));
    await day.plus(at(10));
    expect([day.past(), day.ahead()]).toEqual(["7:10 10:00", "13:10 16:05"]);
  });

  // Row 9.
  it("at 10:05, + 10:00 moves the 10:10 to 13:00; deleted at 10:12 the 10:10 stays gone", async () => {
    const day = openDay({ now: at(10, 5) });
    await day.plus(at(10));
    expect(day.all()).toBe("7:10 10:00 13:00 16:00 18:50");
    day.tick(at(10, 12));
    await day.del(at(10));
    expect(day.past()).toBe("7:10");
  });

  it("deleted before 10:10, the 10:10 is due again", async () => {
    const day = openDay({ now: at(10, 5) });
    await day.plus(at(10));
    day.tick(at(10, 7));
    await day.del(at(10));
    expect([day.past(), day.ahead()]).toEqual(["7:10", "10:10 13:10 16:05"]);
  });
});

describe("a nap holds the next bottle back", () => {
  it("a save at 16:30 keeps the 16:10, and it counts when the nap ends", async () => {
    const day = openDay({ now: at(16, 30) });
    expect([day.past(), day.ahead()]).toEqual(["7:10 10:10 13:10", "17:05"]);
    await day.edit(at(10, 10), at(10, 15));
    expect(day.ahead()).toBe("17:05");
    day.tick(at(18, 20));
    expect(day.past()).toBe("7:10 10:15 13:10 16:10");
  });

  it("+ 16:20 at 16:40 takes its place", async () => {
    const day = openDay({ now: at(16, 40) });
    await day.plus(at(16, 20));
    day.tick(at(18, 20));
    expect(day.past()).toBe("7:10 10:10 13:10 16:20");
  });

  // Row 9: its own time, 16:10, has passed.
  it("and deleting that + does not bring it back", async () => {
    const day = openDay({ now: at(16, 40) });
    await day.plus(at(16, 20));
    await day.del(at(16, 20));
    day.tick(at(18, 20));
    expect(day.past()).toBe("7:10 10:10 13:10");
  });

  it("the 13:10 deleted at 16:30 leaves the 16:10", async () => {
    const day = openDay({ now: at(16, 30) });
    await day.del(at(13, 10));
    day.tick(at(18, 20));
    expect(day.past()).toBe("7:10 10:10 16:10");
  });

  it("the 13:10 corrected to 13:00 at 16:30 leaves the 16:10", async () => {
    const day = openDay({ now: at(16, 30) });
    await day.edit(at(13, 10), at(13));
    day.tick(at(18, 20));
    expect(day.past()).toBe("7:10 10:10 13:00 16:10");
  });

  it("at 16:05, the 13:10 corrected to 12:55 leaves the 16:10 next", async () => {
    const day = openDay({ now: at(16, 5) });
    await day.edit(at(13, 10), at(12, 55));
    day.tick(at(18, 20));
    expect(day.past()).toBe("7:10 10:10 12:55 16:10");
  });

  // Row 7.
  it("a nap logged over a passed 10:10 leaves it where it was", async () => {
    const day = openDay({ now: at(11, 30) });
    day.nap(1, at(9, 50), at(11));
    expect(day.past()).toBe("7:10 10:10");
  });
});

describe("the dream feed", () => {
  it("F100: logged at 19:00, then bedtime moves from 18:30 to 19:15: an ordinary bottle, and tonight's is still ahead", async () => {
    const day = openDay({ now: at(19, 30), seeds: [bedtimeAt(at(18, 30))], settings: dream });
    await day.edit(at(22), at(19));
    expect(day.label(at(19))).toBe("Dream Feed");
    day.bed(at(19, 15));
    expect([day.past(), day.ahead()]).toEqual(["7:10 10:10 13:10 16:10 19:00", "22:00"]);
    expect([day.label(at(19)), day.label(at(22))]).toEqual(["Bottle 5", "Dream Feed"]);
  });

  it("F100: logged now at 19:30, then bedtime moves past it: it no longer shows Dream Feed", async () => {
    const day = openDay({ now: at(19, 30), seeds: [bedtimeAt(at(18, 30))], settings: dream });
    await day.edit(at(22), at(19, 30));
    expect(day.label(at(19, 30))).toBe("Dream Feed");
    day.bed(at(19, 45));
    expect(day.label(at(19, 30))).toBe("Bottle 5");
  });

  it("F100: with the 22:00 saved, a 19:00 is added: one bottle shows Dream Feed", async () => {
    const day = openDay({ now: at(19, 30), seeds: [bedtimeAt(at(18, 30))], settings: dream });
    await day.edit(at(22), at(22), undefined, 4);
    await day.plus(at(19));
    const labelled = day.bottles().filter((e) => e.label === "Dream Feed");
    expect(labelled.map((e) => e.startTime)).toEqual([at(19)]);
  });

  it("passed at 22:00, then bedtime moved to 22:20: it stays, and is not a dream feed", async () => {
    const day = openDay({ now: at(22, 30), seeds: [bedtimeAt(at(19, 15))], settings: dream });
    day.bed(at(22, 20));
    expect(day.past()).toBe("7:10 10:10 13:10 16:10 19:10 22:00");
    expect(day.label(at(22))).toBe("Bottle 6");
  });

  it("moved to 22:30 in the morning keeps the day's bottles", async () => {
    const day = openDay({ now: at(10), settings: dream });
    await day.edit(at(22), at(22, 30));
    day.tick(at(20));
    expect(day.all()).toBe("7:10 10:10 13:10 16:10 22:30");
  });

  it("passed and deleted, it stays gone and is not in History", async () => {
    const day = openDay({ now: at(22, 30), seeds: [bedtimeAt(at(19, 15))], settings: dream });
    await day.del(at(22));
    day.bed(at(19));
    expect(day.past()).toBe("7:10 10:10 13:10 16:10 19:10");
    expect(day.historyShown()).toBe("7:10 10:10 13:10 16:10 19:10");
  });
});

describe("section 8: the wake time", () => {
  const seen = (day: ReturnType<typeof openDay>, count = 2) => ({
    past: day.past(),
    ahead: day.ahead().split(" ").slice(0, count).join(" "),
  });
  const woke745 = () => {
    const day = openDay({ now: at(8) });
    day.wake(at(7, 45));
    return day;
  };

  // Row 8.
  it("7:45 at 8:00", () => {
    expect(seen(woke745())).toEqual({ past: "", ahead: "8:10 11:10" });
  });
  it("then corrected to 7:40 at 8:05", () => {
    const day = woke745();
    day.tick(at(8, 5));
    day.wake(at(7, 40));
    expect(seen(day)).toEqual({ past: "", ahead: "8:10 11:10" });
  });
  it("or set back to 7:00 at 8:05", () => {
    const day = woke745();
    day.tick(at(8, 5));
    day.wake(at(7));
    expect(seen(day)).toEqual({ past: "7:10", ahead: "10:10 13:10" });
  });
  it("7:45 at 8:00, after the 7:10 was deleted", async () => {
    const day = openDay({ now: at(7, 40) });
    await day.del(at(7, 10));
    day.tick(at(8));
    day.wake(at(7, 45));
    expect(seen(day)).toEqual({ past: "", ahead: "8:10 11:10" });
  });
  it("7:05 at 9:00, after the 7:10 was deleted", async () => {
    const day = openDay({ now: at(9) });
    await day.del(at(7, 10));
    day.wake(at(7, 5));
    expect(seen(day)).toEqual({ past: "", ahead: "10:10 13:10" });
  });
  it("7:45 at 8:00, with a 7:50 already logged", async () => {
    const day = openDay({ now: at(8) });
    await day.plus(at(7, 50));
    day.wake(at(7, 45));
    expect(seen(day)).toEqual({ past: "7:50", ahead: "10:50 13:50" });
  });
  it("6:15 at 7:05", () => {
    const day = openDay({ now: at(7, 5) });
    day.wake(at(6, 15));
    expect(seen(day)).toEqual({ past: "", ahead: "7:10 10:00" });
  });
  it("7:20 at 13:00, nothing logged", () => {
    const day = openDay({ now: at(13) });
    day.wake(at(7, 20));
    expect(seen(day)).toEqual({ past: "7:10 10:10", ahead: "13:10 16:10" });
  });
  it("7:20 at 13:00, with a 7:25 added and the 10:10 edited to 10:20", async () => {
    const day = openDay({ now: at(13) });
    await day.plus(at(7, 25));
    await day.edit(at(10, 10), at(10, 20));
    day.wake(at(7, 20));
    expect(seen(day)).toEqual({ past: "7:10 7:25 10:20", ahead: "13:20 16:20" });
  });
  it("7:45 at 7:50 gives the 7:55", () => {
    const day = openDay({ now: at(7, 50) });
    day.wake(at(7, 45));
    expect(seen(day)).toEqual({ past: "", ahead: "7:55 10:55" });
  });
  it("7:45 at 15:00 moves no bottle that counted (F80)", () => {
    const day = openDay({ now: at(15) });
    day.wake(at(7, 45));
    expect(day.past()).toBe("7:10 10:10 13:10");
  });
  it("the 7:10 logged at 7:15 by hand is not taken", async () => {
    const day = openDay({ now: at(8) });
    await day.edit(at(7, 10), at(7, 15));
    day.wake(at(7, 45));
    expect(seen(day, 1)).toEqual({ past: "7:15", ahead: "8:10" });
  });

  // Row 12.
  it("fed at 5:30, woke 7:45: the first bottle is the 7:55", () => {
    const fed = aRecordedBottle({ id: "bottle_night", eventKey: "bottle_98", start: at(5, 30) });
    const day = openDay({ now: at(7, 46), wake: at(7, 45), seeds: [fed] });
    expect(seen(day, 1)).toEqual({ past: "5:30", ahead: "7:55" });
  });
  it("fed at 7:19, woke 7:20: a 7:30 is forecast", () => {
    const fed = aRecordedBottle({ id: "bottle_night", eventKey: "bottle_98", start: at(7, 19) });
    const day = openDay({ now: at(7, 21), wake: at(7, 20), seeds: [fed] });
    expect(seen(day, 1)).toEqual({ past: "7:19", ahead: "7:30" });
  });
  it("a 7:19 logged, at 9:00 waking corrected to 7:20: the next is 9:40, not 10:19", async () => {
    const day = openDay({ now: at(9) });
    await day.plus(at(7, 19));
    day.wake(at(7, 20));
    expect(day.ahead().split(" ")[0]).toBe("9:40");
  });
  it("a day closed with a taken bottle writes what the screen shows", () => {
    const day = woke745();
    expect(day.history()).toEqual(day.times(at(23, 59)));
    expect(day.history()).not.toContain(at(7, 10));
  });
});

describe("two phones on one day", () => {
  it("both edit the same passed forecast: one bottle, at the later save's time", async () => {
    const day = openDay({ now: at(13) });
    const other = day.phone();
    await day.edit(at(10, 10), at(10, 20));
    await day.edit(at(10, 10), at(10, 30), other);
    expect(day.past()).toBe("7:10 10:30");
  });

  it("the other phone deleted it: the edit is refused and nothing is written", async () => {
    const day = openDay({ now: at(13) });
    const other = day.phone();
    await day.del(at(10, 10));
    await expect(day.edit(at(10, 10), at(10, 20), other)).rejects.toThrow(
      "This bottle was deleted",
    );
    expect(day.past()).toBe("7:10");
  });

  it("the same for a passed dream feed, when no bottle is ahead", async () => {
    const day = openDay({ now: at(22, 30), seeds: [bedtimeAt(at(19, 15))], settings: dream });
    const other = day.phone();
    await day.del(at(22));
    await expect(day.edit(at(22), at(22, 10), other)).rejects.toThrow("This bottle was deleted");
    expect(day.past()).toBe("7:10 10:10 13:10 16:10 19:10");
  });

  it("the same for a logged bottle", async () => {
    const day = openDay({ now: at(13) });
    await day.plus(at(9, 30));
    const other = day.phone();
    await day.del(at(9, 30));
    await expect(day.edit(at(9, 30), at(9, 40), other)).rejects.toThrow("This bottle was deleted");
    expect(day.past()).toBe("7:10 10:10");
  });

  it("the drawer is opened on the 16:05 at 16:00 and saved at 16:06: one bottle, not two", async () => {
    const day = openDay({ now: at(16) });
    const openedAt4 = day.phone();
    const source = day.bottles().find((e) => e.startTime === at(16, 5))!;
    day.tick(at(16, 6));
    await day.edit(source, at(16, 6), openedAt4);
    expect(day.past()).toBe("7:10 10:10 13:10 16:06");
    day.tick(at(18, 20));
    expect(day.past()).toBe("7:10 10:10 13:10 16:06");
  });
});

it("a stored passed forecast is marked untouched until someone edits it", async () => {
  const day = openDay({ now: at(13) });
  day.touch();
  const marks = () => day.server().stored.map((e) => [e.id, e.passedForecast ?? false]);
  expect(
    day
      .bottles()
      .filter((e) => e.startTime <= at(13))
      .some(isForecast),
  ).toBe(false);
  expect(marks()).toEqual([
    ["recorded_bottle_t430", true],
    ["recorded_bottle_t610", true],
  ]);
  await day.edit(at(10, 10), at(10, 10), undefined, 4);
  expect(marks()).toEqual([
    ["recorded_bottle_t430", true],
    ["recorded_bottle_t610", false],
  ]);
});

describe("History numbers the bottles as the screen did", () => {
  it("a 9:00 added after the 10:10 passed", async () => {
    const day = openDay({ now: at(13) });
    await day.plus(at(9));
    day.tick(at(23, 30));
    expect(day.historyLabels().slice(0, 3)).toEqual([
      "7:10 Bottle 1",
      "9:00 Bottle 2",
      "10:10 Bottle 3",
    ]);
    expect(day.historyLabels()).toEqual(
      day.bottles().map((e) => `${clock(e.startTime)} ${e.label}`),
    );
  });

  it("the dream feed keeps its name", async () => {
    const day = openDay({ now: at(20), seeds: [bedtimeAt(at(19, 15))], settings: dream });
    await day.plus(at(9));
    day.tick(at(23, 30));
    expect(day.historyLabels().at(-1)).toBe("22:00 Dream Feed");
  });
});

describe("what a stored bottle is taken for", () => {
  it("a bottle once saved at 12:00 and corrected to 9:00 does not take the 12:00 forecast's place", async () => {
    const day = openDay({ now: at(9) });
    await day.edit(at(10, 10), at(12));
    await day.edit(at(12), at(9));
    day.tick(at(12, 30));
    expect(day.past()).toBe("7:10 9:00 12:00");
    day.touch();
    expect(day.past()).toBe("7:10 9:00 12:00");
    await day.edit(at(12), at(12, 5));
    expect(day.past()).toBe("7:10 9:00 12:05");
  });

  it("bedtime corrected to 19:05 at 19:30: the 19:10 nobody touched is not the dream feed", () => {
    const day = openDay({ now: at(19, 30), seeds: [bedtimeAt(at(19, 45))], settings: dream });
    day.bed(at(19, 5));
    expect([day.past(), day.ahead()]).toEqual(["7:10 10:10 13:10 16:10 19:10", "22:00"]);
    expect([day.label(at(19, 10)), day.label(at(22))]).toEqual(["Bottle 5", "Dream Feed"]);
    day.tick(at(22, 30));
    day.touch();
    expect([day.label(at(19, 10)), day.label(at(22))]).toEqual(["Bottle 5", "Dream Feed"]);
  });

  it.each([
    ["moved to 21:00", at(21), undefined, "16:05 19:05 21:00"],
    ["given a new amount", at(20, 30), 3, "16:05 19:05 20:30"],
  ])("the dream feed %s leaves the ordinary 19:05", async (_what, to, oz, ahead) => {
    const settings = { dreamFeedEnabled: true, dreamFeedTime: at(20, 30) };
    const day = openDay({ now: at(15), seeds: [bedtimeAt(at(20))], settings });
    await day.edit(at(20, 30), to, undefined, oz);
    expect(day.ahead()).toBe(ahead);
  });

  it("the 13:10 opened at 13:05 is saved at 13:12, though the other phone's 10:20 had moved it", async () => {
    const day = openDay({ now: at(13, 5) });
    const screen = day.phone();
    const source = day.bottles().find((e) => e.startTime === at(13, 10))!;
    await day.plus(at(10, 20));
    day.tick(at(13, 12));
    await day.edit(source, at(13, 12), screen);
    expect([day.past(), day.ahead()]).toEqual(["7:10 10:10 10:20 13:12", "16:05"]);
  });
});

describe("a drawer open while the nap that holds a bottle back ends", () => {
  // The nap holds the 10:10 at 10:40. A minute after it ends, the bottle shows before the nap.
  const napping = (now: number, fixed: boolean) => {
    const day = openDay({ now, seeds: [nap(1, at(9, 40), at(10, 40))] });
    if (fixed) day.touch();
    return day;
  };

  it.each([true, false])("saving it a minute later is one feed (past fixed: %s)", async (fixed) => {
    const day = napping(at(10, 38), fixed);
    const screen = day.phone();
    const held = day.bottles().find((e) => e.startTime === at(10, 40))!;
    day.tick(at(10, 41));
    await day.edit(held, at(10, 38), screen);
    expect(day.past()).toBe("7:10 10:38");
  });

  it.each([true, false])(
    "deleting it a minute later leaves none (past fixed: %s)",
    async (fixed) => {
      const day = napping(at(10, 38), fixed);
      day.tick(at(10, 40));
      const screen = day.phone();
      const held = day.bottles().find((e) => e.startTime === at(10, 40))!;
      day.tick(at(10, 41));
      await day.del(held, screen);
      expect(day.past()).toBe("7:10");
    },
  );
});
