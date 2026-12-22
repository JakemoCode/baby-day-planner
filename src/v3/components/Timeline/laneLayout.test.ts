import { describe, expect, it } from "vitest";
import type { Event } from "../../schemas";
import { NO_OWNER } from "../../schemas";
import { PUTDOWN_KIND_TAG } from "./expandPutdown";
import { clearOf, laneStatus, layoutLane } from "./laneLayout";

const yOf = (m: number) => m * 2;

const ev = (overrides: Partial<Event>): Event => ({
  id: "e",
  dayId: "d",
  eventKey: "x",
  type: "nap",
  kind: "block",
  startTime: 600,
  endTime: 660,
  label: "Nap 1",
  hasPutdown: false,
  owner: NO_OWNER,
  lifecycle: { state: "projected" },
  ...overrides,
});
const wake = (startTime: number, endTime: number) =>
  ev({ id: `ww-${startTime}`, type: "wake_window", startTime, endTime });
const pump = (startTime: number) =>
  ev({ id: `pump-${startTime}`, type: "pump", startTime, endTime: startTime + 25 });
const putdown = (startTime: number, endTime: number) =>
  ev({ id: "putdown", eventKey: PUTDOWN_KIND_TAG, startTime, endTime });

describe("laneStatus", () => {
  it("says how long the baby has been awake, from the start of the wake window", () => {
    expect(laneStatus([wake(860, 1110)], 880)).toEqual({
      eventId: "ww-860",
      asleep: false,
      minutes: 20,
    });
  });

  it("says how long the baby has been asleep, even when a wake window overlaps", () => {
    expect(laneStatus([wake(500, 610), ev({ id: "nap" })], 605)).toEqual({
      eventId: "nap",
      asleep: true,
      minutes: 5,
    });
  });

  it("ignores the putdown block, which borrows its nap's type", () => {
    expect(laneStatus([wake(500, 600), putdown(585, 600)], 590)?.asleep).toBe(false);
  });

  it("says nothing when no block covers now", () => {
    expect(laneStatus([wake(400, 500)], 60)).toBeNull();
  });
});

describe("clearOf", () => {
  it("keeps the position when nothing is in the way", () => {
    expect(clearOf(10, 18, [{ top: 40, bottom: 60 }])).toBe(10);
  });

  it("steps past back-to-back obstacles given in any order", () => {
    const at = clearOf(10, 18, [
      { top: 60, bottom: 100 },
      { top: 0, bottom: 58 },
    ]);
    expect(at).toBeGreaterThanOrEqual(100);
  });
});

describe("layoutLane", () => {
  const offset = (layout: ReturnType<typeof layoutLane>, id: string) => layout.labels.get(id)!.top;

  it("moves an awake label below a pump that starts at wake-up", () => {
    const layout = layoutLane([wake(400, 580), pump(400)], yOf, undefined);
    expect(yOf(400) + offset(layout, "ww-400")).toBeGreaterThanOrEqual(yOf(425));
  });

  it("leaves the label in place when moving it would push it out of its block", () => {
    const nap = ev({ id: "nap", startTime: 600, endTime: 620 });
    const layout = layoutLane([nap, pump(598)], yOf, undefined);
    expect(offset(layout, "nap")).toBeLessThan(yOf(20));
  });

  it("puts the status under the now line", () => {
    expect(layoutLane([wake(400, 700)], yOf, 500).statusTop).toBeGreaterThan(yOf(500));
  });

  it("puts the status above the line when a putdown is about to start", () => {
    const layout = layoutLane([wake(400, 520), putdown(505, 520)], yOf, 500);
    expect(layout.statusTop).toBeLessThan(yOf(500));
  });

  it.each(Array.from({ length: 40 }, (_, i) => 480 + i))(
    "never overlaps the status, the putdown and the next nap's label at minute %i",
    (now) => {
      const nap = ev({ id: "nap", startTime: 520, endTime: 600 });
      const layout = layoutLane([wake(400, 520), putdown(505, 520), nap], yOf, now);
      const row = (top: number, height: number) => ({ top, bottom: top + height });
      const rows = [
        row(layout.statusTop!, 18),
        row(yOf(505) + offset(layout, "putdown"), 18),
        row(yOf(520) + offset(layout, "nap"), 32),
        row(yOf(now) - 1, 2),
      ].sort((a, b) => a.top - b.top);
      for (let i = 1; i < rows.length; i++) {
        expect(rows[i]!.top).toBeGreaterThanOrEqual(rows[i - 1]!.bottom);
      }
    },
  );

  it.each([30, 45, 80])(
    "keeps the line, the status and the label apart through every minute of a %i-minute nap",
    (length) => {
      const nap = ev({ id: "nap", startTime: 600, endTime: 600 + length });
      let hidden = 0;
      for (let now = 600; now < 600 + length; now++) {
        const layout = layoutLane([nap, wake(600 + length, 900)], yOf, now);
        const label = layout.labels.get("nap")!;
        const next = layout.labels.get(`ww-${600 + length}`)!;
        const row = (top: number, height: number) => ({ top, bottom: top + height });
        const rows = [
          row(layout.statusTop!, 18),
          row(yOf(now) - 1, 2),
          row(yOf(600 + length) + next.top, 18),
          ...(label.rows > 0 ? [row(yOf(600) + label.top, label.rows === 2 ? 32 : 18)] : []),
        ].sort((a, b) => a.top - b.top);
        for (let i = 1; i < rows.length; i++) {
          expect(rows[i]!.top, `minute ${now - 600}`).toBeGreaterThanOrEqual(rows[i - 1]!.bottom);
        }
        if (label.rows === 0) hidden++;
      }
      // Only while a short nap has no free row left beside "Asleep 15m".
      expect(hidden).toBeLessThanOrEqual(length === 30 ? 8 : 0);
    },
  );

  it("keeps the status beside the now line when a long activity covers it", () => {
    const activity = ev({ id: "r", type: "daily_recurring", startTime: 540, endTime: 720 });
    const { statusTop } = layoutLane([wake(500, 800), activity], yOf, 570);
    expect(Math.abs(statusTop! - yOf(570))).toBeLessThanOrEqual(24);
  });

  it("uses the free side of the line when a pump starts right now", () => {
    expect(layoutLane([wake(400, 700), pump(500)], yOf, 500).statusTop).toBeLessThan(yOf(500));
  });

  it("keeps the status off the wake marker when a pump starts at wake-up", () => {
    const marker = { top: yOf(400) - 44, bottom: yOf(400) };
    for (let now = 400; now < 425; now++) {
      const { statusTop } = layoutLane([wake(400, 580), pump(400)], yOf, now, marker);
      const clear = statusTop! >= marker.bottom || statusTop! + 18 <= marker.top;
      expect(clear, `minute ${now - 400}`).toBe(true);
    }
  });

  it("clears the height a very short pump is drawn at, not its length", () => {
    const quick = ev({ id: "quick", type: "pump", startTime: 400, endTime: 405 });
    const layout = layoutLane([wake(400, 580), quick], yOf, undefined);
    expect(offset(layout, "ww-400")).toBeGreaterThanOrEqual(24);
  });

  it("moves a putdown out from under a pump, and keeps it before the sleep", () => {
    const nap = ev({ id: "nap", startTime: 620, endTime: 700 });
    const layout = layoutLane([wake(400, 620), putdown(605, 620), pump(600), nap], yOf, undefined);
    const top = yOf(605) + offset(layout, "putdown");
    expect(top + 18 <= yOf(600) || top >= yOf(625)).toBe(true);
    expect(top + 18).toBeLessThanOrEqual(yOf(620));
  });

  it("never draws the status across the edge of a sleep", () => {
    const nap = ev({ id: "nap", startTime: 600, endTime: 645 });
    for (let now = 560; now < 645; now++) {
      const { statusTop } = layoutLane([wake(400, 600), nap], yOf, now);
      for (const edge of [yOf(600), yOf(645)]) {
        const crosses = statusTop! < edge && edge < statusTop! + 18;
        expect(crosses, `minute ${now}`).toBe(false);
      }
    }
  });

  it("hides an awake label that a nap would cut through", () => {
    const short = layoutLane(
      [wake(400, 408), ev({ startTime: 408, endTime: 480 })],
      yOf,
      undefined,
    );
    expect(short.labels.get("ww-400")!.rows).toBe(0);
    const overrun = layoutLane(
      [ev({ startTime: 400, endTime: 440 }), wake(420, 600)],
      yOf,
      undefined,
    );
    expect(yOf(420) + offset(overrun, "ww-420")).toBeGreaterThanOrEqual(yOf(440));
  });

  it("never pushes an awake status down into the next sleep", () => {
    const bath = ev({ id: "bath", type: "daily_recurring", startTime: 540, endTime: 590 });
    const nap = ev({ id: "nap", startTime: 620, endTime: 665 });
    const { statusTop } = layoutLane([wake(460, 620), bath, pump(600), nap], yOf, 590);
    expect(statusTop! + 18).toBeLessThanOrEqual(yOf(620));
  });

  it("leaves a putdown in place rather than moving it onto the nap before", () => {
    const bath = ev({ id: "bath", type: "daily_recurring", startTime: 573, endTime: 615 });
    const nap1 = ev({ id: "nap1", startTime: 500, endTime: 570 });
    const nap2 = ev({ id: "nap2", startTime: 615, endTime: 700 });
    const layout = layoutLane(
      [nap1, wake(570, 615), bath, putdown(600, 615), nap2],
      yOf,
      undefined,
    );
    expect(yOf(600) + offset(layout, "putdown")).toBeGreaterThanOrEqual(yOf(570));
  });
});
