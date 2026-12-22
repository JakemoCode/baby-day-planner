import { describe, it, expect } from "vitest";
import type { Event, TimeMin } from "@/v3/schemas";
import { NO_OWNER } from "@/v3/schemas";
import {
  bottleTotals,
  napTotals,
  lastBottle,
  lastCompletedNap,
  nextDashboardEvent,
  pumpTotals,
  comingUp,
  awakeSince,
} from "./dashboardStats";

const bottle = (overrides: Partial<Event> = {}): Event => ({
  id: `b-${overrides.startTime ?? 0}`,
  dayId: "d1",
  eventKey: `bottle_${overrides.startTime ?? 0}`,
  type: "bottle",
  kind: "instant",
  label: "Bottle",
  startTime: (overrides.startTime ?? 7 * 60) as TimeMin,
  amountOz: 4,
  hasPutdown: false,
  owner: NO_OWNER,
  lifecycle: { state: "recorded", annotatedAt: (overrides.startTime ?? 7 * 60) as TimeMin },
  ...overrides,
});

const nap = (overrides: Partial<Event> = {}): Event => ({
  id: `n-${overrides.startTime ?? 0}`,
  dayId: "d1",
  eventKey: `nap_${overrides.startTime ?? 0}`,
  type: "nap",
  kind: "block",
  label: "Nap",
  startTime: (overrides.startTime ?? 9 * 60) as TimeMin,
  endTime: ((overrides.startTime ?? 9 * 60) + 60) as TimeMin,
  hasPutdown: false,
  owner: NO_OWNER,
  lifecycle: { state: "recorded", annotatedAt: (overrides.startTime ?? 9 * 60) as TimeMin },
  ...overrides,
});

const pump = (overrides: Partial<Event> = {}): Event => ({
  id: `p-${overrides.startTime ?? 0}`,
  dayId: "d1",
  eventKey: `pump_${overrides.startTime ?? 0}`,
  type: "pump",
  kind: "block",
  label: "Pump",
  startTime: (overrides.startTime ?? 8 * 60) as TimeMin,
  endTime: ((overrides.startTime ?? 8 * 60) + 20) as TimeMin,
  hasPutdown: false,
  owner: NO_OWNER,
  lifecycle: { state: "recorded", annotatedAt: (overrides.startTime ?? 8 * 60) as TimeMin },
  ...overrides,
});

const END_OF_DAY: TimeMin = (24 * 60) as TimeMin;

describe("bottleTotals", () => {
  it("counts only recorded bottles and sums amountOz", () => {
    const events: Event[] = [
      bottle({ startTime: (7 * 60) as TimeMin, amountOz: 4 }),
      bottle({ startTime: (10 * 60) as TimeMin, amountOz: 5 }),
      bottle({
        startTime: (13 * 60) as TimeMin,
        amountOz: 6,
        lifecycle: { state: "projected" },
      }),
    ];
    expect(bottleTotals(events, END_OF_DAY)).toEqual({ count: 2, oz: 9 });
  });

  it("treats missing amountOz as 0", () => {
    const events: Event[] = [bottle({ amountOz: undefined as unknown as number })];
    expect(bottleTotals(events, END_OF_DAY)).toEqual({ count: 1, oz: 0 });
  });

  it("returns 0/0 for no bottles", () => {
    expect(bottleTotals([], END_OF_DAY)).toEqual({ count: 0, oz: 0 });
  });

  // Back-edited future startTime must not inflate count or oz total.
  it("rounds float-accumulation noise to 2 decimals", () => {
    const events: Event[] = [
      bottle({ startTime: (7 * 60) as TimeMin, amountOz: 5 }),
      bottle({ startTime: (10 * 60) as TimeMin, amountOz: 4.1 }),
      bottle({ startTime: (13 * 60) as TimeMin, amountOz: 4.1 }),
      bottle({ startTime: (16 * 60) as TimeMin, amountOz: 4.1 }),
    ];
    expect(bottleTotals(events, END_OF_DAY).oz).toBe(17.3);
  });

  it("excludes bottles whose startTime is in the future relative to now", () => {
    const now = (14 * 60) as TimeMin;
    const events: Event[] = [
      bottle({ startTime: (8 * 60) as TimeMin, amountOz: 4 }),
      bottle({ startTime: (16 * 60) as TimeMin, amountOz: 6 }), // future
    ];
    expect(bottleTotals(events, now)).toEqual({ count: 1, oz: 4 });
  });
});

describe("pumpTotals", () => {
  it("counts the pumps with ounces recorded and sums left + right", () => {
    const events: Event[] = [
      pump({ startTime: (8 * 60) as TimeMin, pumpVolumeOz: { left: 2.5, right: 3.25 } }),
      pump({ startTime: (12 * 60) as TimeMin, pumpVolumeOz: { left: 1.75, right: 2 } }),
    ];
    expect(pumpTotals(events, END_OF_DAY)).toEqual({ count: 2, oz: 9.5 });
  });

  it("ignores pumps with no recorded volume and non-pump events", () => {
    const events: Event[] = [
      pump({ startTime: (8 * 60) as TimeMin, pumpVolumeOz: { left: 3, right: 3 } }),
      pump({ startTime: (12 * 60) as TimeMin }),
      bottle({ startTime: (9 * 60) as TimeMin, amountOz: 5 }),
    ];
    expect(pumpTotals(events, END_OF_DAY)).toEqual({ count: 1, oz: 6 });
  });

  it("does not count a pump saved with no ounces: the drawer writes 0 and 0 on a time-only save", () => {
    const events: Event[] = [
      pump({ startTime: (8 * 60) as TimeMin, pumpVolumeOz: { left: 3.5, right: 3 } }),
      pump({ startTime: (11 * 60) as TimeMin, pumpVolumeOz: { left: 0, right: 0 } }),
    ];
    expect(pumpTotals(events, END_OF_DAY)).toEqual({ count: 1, oz: 6.5 });
  });

  it("leaves out a pump whose time is still ahead, as bottle totals do", () => {
    const events: Event[] = [
      pump({ startTime: (8 * 60) as TimeMin, pumpVolumeOz: { left: 3.5, right: 3 } }),
      pump({ startTime: (16 * 60) as TimeMin, pumpVolumeOz: { left: 2, right: 2 } }),
    ];
    expect(pumpTotals(events, (13 * 60) as TimeMin)).toEqual({ count: 1, oz: 6.5 });
  });

  it("rounds float-accumulation noise to 2 decimals", () => {
    const events: Event[] = [
      pump({ startTime: (8 * 60) as TimeMin, pumpVolumeOz: { left: 0.1, right: 0.2 } }),
    ];
    expect(pumpTotals(events, END_OF_DAY).oz).toBe(0.3);
  });

  it("is 0 pumps and 0 oz with no pumps", () => {
    expect(pumpTotals([], END_OF_DAY)).toEqual({ count: 0, oz: 0 });
  });
});

describe("napTotals", () => {
  it("counts only recorded naps and sums (endTime - startTime)", () => {
    const events: Event[] = [
      nap({ startTime: (9 * 60) as TimeMin, endTime: (10 * 60) as TimeMin }),
      nap({ startTime: (13 * 60) as TimeMin, endTime: (14 * 60 + 18) as TimeMin }),
      nap({
        startTime: (16 * 60) as TimeMin,
        endTime: (17 * 60) as TimeMin,
        lifecycle: { state: "projected" },
      }),
    ];
    expect(napTotals(events, END_OF_DAY)).toEqual({ count: 2, totalMinutes: 60 + 78 });
  });

  // In-progress nap contributes elapsed time (not placeholder duration) to avoid hiding an active nap.
  it("clamps in-progress nap's contribution to elapsed time (now - startTime)", () => {
    const now = (14 * 60 + 30) as TimeMin; // 2:30pm
    const events: Event[] = [
      // Completed 9:00–10:00.
      nap({ startTime: (9 * 60) as TimeMin, endTime: (10 * 60) as TimeMin }),
      // In-progress 1:15pm, placeholder endTime 4:02pm → 75 min elapsed.
      nap({ startTime: (13 * 60 + 15) as TimeMin, endTime: (16 * 60 + 2) as TimeMin }),
    ];
    expect(napTotals(events, now)).toEqual({ count: 2, totalMinutes: 60 + 75 });
  });

  // Future-startTime nap (e.g. fat-fingered next-day entry) is fully excluded.
  it("does not count a putdown block, which carries its nap's type and lifecycle", () => {
    const events: Event[] = [
      nap({
        id: "putdown:n",
        eventKey: "__putdown__",
        label: "Putdown",
        startTime: (9 * 60) as TimeMin,
        endTime: (9 * 60 + 15) as TimeMin,
      }),
    ];
    expect(napTotals(events, (9 * 60 + 10) as TimeMin)).toEqual({ count: 0, totalMinutes: 0 });
  });

  it("excludes naps whose startTime is in the future relative to now", () => {
    const now = (14 * 60) as TimeMin;
    const events: Event[] = [
      nap({ startTime: (9 * 60) as TimeMin, endTime: (10 * 60) as TimeMin }),
      nap({ startTime: (16 * 60) as TimeMin, endTime: (17 * 60) as TimeMin }),
    ];
    expect(napTotals(events, now)).toEqual({ count: 1, totalMinutes: 60 });
  });
});

describe("lastBottle", () => {
  it("returns the highest-startTime recorded bottle", () => {
    const events: Event[] = [
      bottle({ startTime: (7 * 60) as TimeMin }),
      bottle({ startTime: (12 * 60) as TimeMin }),
      bottle({ startTime: (15 * 60) as TimeMin, lifecycle: { state: "projected" } }),
    ];
    expect(lastBottle(events, END_OF_DAY)?.startTime).toBe(12 * 60);
  });

  it("returns undefined when no recorded bottles", () => {
    expect(lastBottle([bottle({ lifecycle: { state: "projected" } })], END_OF_DAY)).toBeUndefined();
  });

  // Back-edited future startTime must not appear as "last bottle" (renders "0 min ago" at a future time).
  it("excludes bottles whose startTime is in the future relative to now", () => {
    const now = (14 * 60) as TimeMin;
    const events: Event[] = [
      bottle({ startTime: (8 * 60) as TimeMin }),
      bottle({ startTime: (16 * 60) as TimeMin }), // future
    ];
    expect(lastBottle(events, now)?.startTime).toBe(8 * 60);
  });

  it("returns undefined when all recorded bottles have future startTimes", () => {
    const now = (14 * 60) as TimeMin;
    const events: Event[] = [bottle({ startTime: (16 * 60) as TimeMin })];
    expect(lastBottle(events, now)).toBeUndefined();
  });
});

describe("lastCompletedNap", () => {
  it("returns the highest-endTime recorded nap with defined endTime", () => {
    const events: Event[] = [
      nap({ startTime: (9 * 60) as TimeMin, endTime: (10 * 60) as TimeMin }),
      nap({ startTime: (13 * 60) as TimeMin, endTime: (14 * 60) as TimeMin }),
    ];
    expect(lastCompletedNap(events, (15 * 60) as TimeMin)?.endTime).toBe(14 * 60);
  });

  // Back-edited future endTime must not appear as "Last nap" (renders "0 min ago").
  it("excludes naps whose endTime is in the future relative to now", () => {
    const now = (14 * 60 + 30) as TimeMin; // 2:30pm
    const events: Event[] = [
      nap({ startTime: (9 * 60) as TimeMin, endTime: (10 * 60) as TimeMin }),
      nap({ startTime: (13 * 60 + 15) as TimeMin, endTime: (16 * 60 + 2) as TimeMin }),
    ];
    const result = lastCompletedNap(events, now);
    expect(result?.endTime).toBe(10 * 60);
  });

  it("returns undefined when all recorded naps have future endTimes", () => {
    const now = (14 * 60) as TimeMin;
    const events: Event[] = [
      nap({ startTime: (13 * 60) as TimeMin, endTime: (16 * 60) as TimeMin }),
    ];
    expect(lastCompletedNap(events, now)).toBeUndefined();
  });
});

describe("nextDashboardEvent", () => {
  it("returns a forecast pump when it comes before the next bottle", () => {
    const events: Event[] = [
      bottle({ startTime: (9 * 60) as TimeMin, lifecycle: { state: "projected" } }),
      pump({ startTime: (8 * 60 + 45) as TimeMin, lifecycle: { state: "projected" } }),
    ];
    expect(nextDashboardEvent(events, (8 * 60 + 30) as TimeMin)?.type).toBe("pump");
  });

  it("returns the next bottle/nap/bedtime/pump and filters wake_window", () => {
    const events: Event[] = [
      {
        id: "ww",
        dayId: "d1",
        eventKey: "wake_window_1",
        type: "wake_window",
        kind: "block",
        label: "Wake Window 1",
        startTime: (8 * 60) as TimeMin,
        endTime: (9 * 60) as TimeMin,
        hasPutdown: false,
        owner: NO_OWNER,
        lifecycle: { state: "projected" },
      },
      bottle({ startTime: (9 * 60) as TimeMin }),
    ];
    const next = nextDashboardEvent(events, (8 * 60 + 30) as TimeMin);
    expect(next?.type).toBe("bottle");
  });

  it("skips synthetic putdown render-blocks (carry parent type, but eventKey === PUTDOWN_KIND_TAG)", () => {
    const realNap = nap({
      startTime: (11 * 60) as TimeMin,
      endTime: (12 * 60) as TimeMin,
    });
    // Synthetic putdown: parent type, PUTDOWN_KIND_TAG eventKey, startTime = parent.start - lead.
    const syntheticPutdown: Event = {
      id: `putdown:${realNap.id}`,
      dayId: "d1",
      eventKey: "__putdown__",
      type: "nap",
      kind: "block",
      label: "Putdown",
      startTime: (10 * 60 + 45) as TimeMin,
      endTime: (11 * 60) as TimeMin,
      hasPutdown: false,
      owner: NO_OWNER,
      lifecycle: { state: "projected" },
    };
    const next = nextDashboardEvent([syntheticPutdown, realNap], (10 * 60 + 30) as TimeMin);
    expect(next?.id).toBe(realNap.id);
    expect(next?.label).not.toBe("Putdown");
  });

  it("skips an in-progress nap and returns the event AFTER its endTime", () => {
    const events: Event[] = [
      nap({ startTime: (13 * 60) as TimeMin, endTime: (14 * 60) as TimeMin }),
      bottle({ startTime: (14 * 60 + 30) as TimeMin }),
    ];
    const next = nextDashboardEvent(events, (13 * 60 + 30) as TimeMin);
    expect(next?.type).toBe("bottle");
    expect(next?.startTime).toBe(14 * 60 + 30);
  });

  it("returns undefined when nothing is left", () => {
    const events: Event[] = [bottle({ startTime: (7 * 60) as TimeMin })];
    expect(nextDashboardEvent(events, (20 * 60) as TimeMin)).toBeUndefined();
  });
});

const extra = (overrides: Partial<Event> = {}): Event => ({
  id: `x-${overrides.startTime ?? 0}`,
  dayId: "d1",
  eventKey: `extra_${overrides.startTime ?? 0}`,
  type: "extra",
  kind: "instant",
  label: "Pediatrician",
  startTime: (13 * 60) as TimeMin,
  hasPutdown: false,
  owner: NO_OWNER,
  lifecycle: { state: "projected" },
  ...overrides,
});

describe("comingUp", () => {
  const wakeWindow: Event = {
    ...nap({ startTime: (14 * 60) as TimeMin, endTime: (16 * 60) as TimeMin }),
    id: "ww",
    eventKey: "wake_window_2",
    type: "wake_window",
    label: "Wake Window 2",
    lifecycle: { state: "projected" },
  };
  const putdown: Event = {
    ...nap({ startTime: (15 * 60 + 45) as TimeMin, endTime: (16 * 60) as TimeMin }),
    id: "putdown:n",
    eventKey: "__putdown__",
    label: "Putdown",
    lifecycle: { state: "projected" },
  };

  it("lists every event still ahead, earliest first, of every type but wake windows and putdowns", () => {
    const events: Event[] = [
      nap({ startTime: (16 * 60) as TimeMin, lifecycle: { state: "projected" } }),
      pump({ startTime: (15 * 60) as TimeMin, lifecycle: { state: "projected" } }),
      extra({ startTime: (13 * 60 + 45) as TimeMin }),
      bottle({ startTime: (13 * 60 + 30) as TimeMin, lifecycle: { state: "projected" } }),
      wakeWindow,
      putdown,
    ];
    const labels = comingUp(events, (13 * 60 + 10) as TimeMin).map(
      (e) => `${e.startTime} ${e.label}`,
    );
    expect(labels).toEqual(["810 Bottle", "825 Pediatrician", "900 Pump", "960 Nap"]);
  });

  it("counts what starts this very minute as happened, not ahead", () => {
    const events: Event[] = [
      nap({ startTime: (13 * 60) as TimeMin, endTime: (14 * 60) as TimeMin }),
      bottle({ startTime: (13 * 60) as TimeMin }),
      pump({ startTime: (13 * 60) as TimeMin, pumpVolumeOz: { left: 3.5, right: 3 } }),
      bottle({ startTime: (13 * 60 + 1) as TimeMin, lifecycle: { state: "projected" } }),
    ];
    expect(comingUp(events, (13 * 60) as TimeMin).map((e) => e.startTime)).toEqual([781]);
    expect(nextDashboardEvent(events, (13 * 60) as TimeMin)?.startTime).toBe(781);
  });

  it("leaves out what has already started", () => {
    const events: Event[] = [
      bottle({ startTime: (10 * 60) as TimeMin }),
      nap({ startTime: (12 * 60 + 30) as TimeMin, endTime: (14 * 60) as TimeMin }),
      bottle({ startTime: (14 * 60 + 30) as TimeMin, lifecycle: { state: "projected" } }),
    ];
    expect(comingUp(events, (13 * 60) as TimeMin).map((e) => e.startTime)).toEqual([870]);
  });
});

describe("awakeSince", () => {
  const WAKE = (6 * 60 + 30) as TimeMin;

  it("is the day's wake time before any nap", () => {
    expect(awakeSince([], WAKE, (8 * 60) as TimeMin)).toBe(390);
  });

  it("is the end of the last finished nap", () => {
    const events: Event[] = [
      nap({ startTime: (9 * 60) as TimeMin, endTime: (10 * 60) as TimeMin }),
      nap({ startTime: (12 * 60) as TimeMin, endTime: (12 * 60 + 50) as TimeMin }),
    ];
    expect(awakeSince(events, WAKE, (13 * 60 + 10) as TimeMin)).toBe(770);
  });

  it("is undefined before the day's wake time", () => {
    expect(awakeSince([], WAKE, (5 * 60 + 25) as TimeMin)).toBeUndefined();
  });
});
