/** groupInstants — buckets instant-kind events by TimeMin (V2 used HH:MM string). */

import { describe, expect, it } from "vitest";
import type { Event } from "../../schemas";
import { NO_OWNER } from "../../schemas";
import { groupInstants, mergeNearbyGroups } from "./groupInstants";

const ev = (overrides: Partial<Event>): Event => ({
  id: "e",
  dayId: "d-1",
  eventKey: "x",
  type: "bottle",
  kind: "instant",
  startTime: 0,
  label: "x",
  hasPutdown: false,
  owner: NO_OWNER,
  lifecycle: { state: "projected" },
  ...overrides,
});

describe("v3 groupInstants", () => {
  it("buckets instants firing at the same TimeMin together", () => {
    const groups = groupInstants([
      ev({ id: "a", startTime: 9 * 60, type: "bottle", label: "Bottle 1" }),
      ev({ id: "b", startTime: 9 * 60, type: "pump", label: "Pump 1" }),
      ev({ id: "c", startTime: 13 * 60, type: "bottle", label: "Bottle 2" }),
    ]);
    expect(groups).toHaveLength(2);
    expect(groups[0]?.items.map((e) => e.id)).toEqual(["a", "b"]);
    expect(groups[1]?.items.map((e) => e.id)).toEqual(["c"]);
  });

  it("filters out block-kind events", () => {
    const groups = groupInstants([
      ev({ id: "blk", type: "nap", kind: "block", startTime: 9 * 60, endTime: 10 * 60 }),
      ev({ id: "bot", type: "bottle", kind: "instant", startTime: 9 * 60 }),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.items.map((e) => e.id)).toEqual(["bot"]);
  });

  it("sorts groups ascending by startMinutes", () => {
    const groups = groupInstants([
      ev({ id: "late", startTime: 18 * 60 }),
      ev({ id: "early", startTime: 7 * 60 }),
      ev({ id: "mid", startTime: 12 * 60 }),
    ]);
    expect(groups.map((g) => g.startMinutes)).toEqual([7 * 60, 12 * 60, 18 * 60]);
  });

  it("emits a stable string key suitable for React reconciliation", () => {
    const groups = groupInstants([ev({ id: "a", startTime: 9 * 60 })]);
    expect(groups[0]?.key).toBe("instant-group-540");
  });
});

describe("mergeNearbyGroups", () => {
  it("returns groups unchanged when none overlap vertically", () => {
    const groups = groupInstants([
      ev({ id: "a", startTime: 9 * 60 }),
      ev({ id: "b", startTime: 12 * 60 }),
    ]);
    const merged = mergeNearbyGroups(groups, 30);
    expect(merged).toHaveLength(2);
    expect(merged[0]?.items.map((e) => e.id)).toEqual(["a"]);
    expect(merged[1]?.items.map((e) => e.id)).toEqual(["b"]);
  });

  it("merges two groups within the collision window into one", () => {
    const groups = groupInstants([
      ev({ id: "a", startTime: 9 * 60 }),
      ev({ id: "b", startTime: 9 * 60 + 5 }),
    ]);
    const merged = mergeNearbyGroups(groups, 15);
    expect(merged).toHaveLength(1);
    expect(merged[0]?.items.map((e) => e.id)).toEqual(["a", "b"]);
  });

  it("transitively chains: A near B, B near C, all collapse into one", () => {
    const groups = groupInstants([
      ev({ id: "a", startTime: 9 * 60 }),
      ev({ id: "b", startTime: 9 * 60 + 8 }),
      ev({ id: "c", startTime: 9 * 60 + 15 }),
    ]);
    const merged = mergeNearbyGroups(groups, 10);
    expect(merged).toHaveLength(1);
    expect(merged[0]?.items.map((e) => e.id)).toEqual(["a", "b", "c"]);
  });

  it("merged group startMinutes is the earliest member's startTime (axis anchor)", () => {
    const groups = groupInstants([
      ev({ id: "early", startTime: 9 * 60 }),
      ev({ id: "late", startTime: 9 * 60 + 7 }),
    ]);
    const merged = mergeNearbyGroups(groups, 15);
    expect(merged[0]?.startMinutes).toBe(9 * 60);
  });

  it("merged group preserves the full time range for display purposes", () => {
    const groups = groupInstants([
      ev({ id: "a", startTime: 9 * 60 }),
      ev({ id: "b", startTime: 9 * 60 + 5 }),
    ]);
    const merged = mergeNearbyGroups(groups, 15);
    expect(merged[0]?.endMinutes).toBe(9 * 60 + 5);
  });

  it("emits a stable key that distinguishes merged groups from single groups", () => {
    const groups = groupInstants([
      ev({ id: "a", startTime: 9 * 60 }),
      ev({ id: "b", startTime: 9 * 60 + 5 }),
    ]);
    const merged = mergeNearbyGroups(groups, 15);
    // Different key shape prevents React reusing a single-group DOM node.
    expect(merged[0]?.key).not.toBe("instant-group-540");
    expect(merged[0]?.key).toContain("540");
  });

  it("does not merge across a gap exactly equal to the collision window", () => {
    // Strict less-than: groups exactly 30 apart do NOT merge (preserves axis-tick semantics).
    const groups = groupInstants([
      ev({ id: "a", startTime: 9 * 60 }),
      ev({ id: "b", startTime: 9 * 60 + 30 }),
    ]);
    const merged = mergeNearbyGroups(groups, 30);
    expect(merged).toHaveLength(2);
  });

  it("leaves more room around a tall cluster, so its rows never reach the next chip", () => {
    const group = (startMinutes: number, count: number) => ({
      startMinutes,
      endMinutes: startMinutes,
      key: `g-${startMinutes}`,
      items: Array.from({ length: count }, () => ({}) as Event),
    });
    // 25 minutes apart clears a 21-minute chip, but not three stacked 11-minute rows.
    expect(mergeNearbyGroups([group(600, 1), group(625, 1)], 21, 11)).toHaveLength(2);
    expect(mergeNearbyGroups([group(600, 3), group(625, 1)], 21, 11)).toHaveLength(1);
  });

  it("rechecks the chip above when a cluster grows toward it", () => {
    const at = (startMinutes: number) => ({
      startMinutes,
      endMinutes: startMinutes,
      key: `g-${startMinutes}`,
      items: [{} as Event],
    });
    const times = [600, 622, 623, 624, 625];
    const merged = mergeNearbyGroups(times.map(at), 21, 11);
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({ startMinutes: 600, endMinutes: 625 });
    expect(merged[0]!.items).toHaveLength(5);
  });
});
