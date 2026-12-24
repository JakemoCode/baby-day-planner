/**
 * An edit of a bottle the other phone deleted is refused (BOTTLE_SPEC §4 "Two phones"). A dream feed
 * still ahead is deleted by skipping it, which stores no doc, so the missing doc is all there is.
 */
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { applyChange } from "@/v3/lib/fixPast";
import { at, bedtimeAt, openDay } from "@/v3/__tests__/bottleDay";

beforeAll(() => void vi.useFakeTimers({ toFake: ["Date"] }));
afterAll(() => void vi.useRealTimers());

it("an edit of the dream feed the other phone deleted is refused once its time has passed", async () => {
  const settings = { dreamFeedEnabled: true, dreamFeedTime: at(22) };
  const day = openDay({ now: at(21, 50), seeds: [bedtimeAt(at(19, 5))], settings });
  const screen = day.phone();
  const dream = day.bottles().find((e) => e.startTime === at(22))!;
  expect(dream.label).toBe("Dream Feed");

  // The other phone taps Delete on it at 21:55: useDayDrawerSuppressions sends this change.
  day.tick(at(21, 55));
  day.restore(applyChange(day.server(), { kind: "skip", field: "suppressedDreamFeed" }, day.now()));
  expect(day.ahead()).toBe("");

  day.tick(at(22, 3));
  await expect(day.edit(dream, at(22, 3), screen)).rejects.toThrow("This bottle was deleted");
});

it("an edit of the dream feed the other phone deleted is refused before its time too", async () => {
  const settings = { dreamFeedEnabled: true, dreamFeedTime: at(22) };
  const day = openDay({ now: at(21, 50), seeds: [bedtimeAt(at(19, 5))], settings });
  const screen = day.phone();
  const dream = day.bottles().find((e) => e.startTime === at(22))!;
  expect(dream.label).toBe("Dream Feed");

  day.tick(at(21, 55));
  day.restore(applyChange(day.server(), { kind: "skip", field: "suppressedDreamFeed" }, day.now()));
  expect(day.ahead()).toBe("");

  day.tick(at(21, 57));
  const edit = day.edit(dream, at(22, 30), screen).catch((e: Error) => e.message);
  const outcome = await edit;
  expect(day.ahead(), "the deleted dream feed came back").toBe("");
  expect(outcome).toBe("This bottle was deleted");
});
