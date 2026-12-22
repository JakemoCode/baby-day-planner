/**
 * Seam: a pump saved in the drawer fills one settings entry for the rest of the day (R9.4).
 * Real drawer hook, Firestore converter and projectDay: the second morning pump came from
 * the engine re-deriving, on every projection, which entry a logged pump stood for.
 */

import { act, renderHook } from "@testing-library/react";
import type { QueryDocumentSnapshot } from "firebase/firestore";
import { describe, expect, it, vi } from "vitest";
import { buildCreateTemplate } from "../components/shared/createEventTemplate";
import { formToEvent } from "../components/shared/formToEvent";
import { projectDay } from "../engine/projectDay";
import { v3EventConverter } from "../firestore/converters";
import { useDrawer } from "../hooks/useDrawer";
import type { Event } from "../schemas";
import { aDay, aSettings } from "./factories";

const at = (h: number, m = 0) => h * 60 + m;

const settings = aSettings({
  pumpTimes: [
    { time: at(6), durationMinutes: 30 },
    { time: at(11) },
    { time: at(16) },
    { time: at(20, 30), durationMinutes: 30 },
  ],
  pumpOwnerSlot: "parent2",
});

/** One phone's day: saves go through the drawer and come back through the converter. */
class PumpDay {
  stored: Event[] = [];
  constructor(
    public wake: number,
    public pumpTimes = settings.pumpTimes,
  ) {}

  pumps(now = at(12)): Event[] {
    return projectDay({
      day: aDay({ wakeTime: this.wake }),
      settings: { ...settings, pumpTimes: this.pumpTimes },
      actuals: this.stored,
      nowMinutes: now,
    }).filter((e) => e.type === "pump");
  }

  starts(now?: number): number[] {
    return this.pumps(now).map((p) => p.startTime);
  }

  async tap(start: number, now: number, savedStart = start): Promise<void> {
    const forecast = this.pumps(now).find((p) => p.startTime === start)!;
    await this.save("edit", forecast, savedStart, now);
  }

  async plus(start: number, now = start): Promise<void> {
    const template = buildCreateTemplate({
      type: "pump",
      dayId: "day_test",
      actuals: this.stored,
      settings,
      nowMinutes: now,
      projected: this.pumps(now),
    });
    await this.save("create", template, start, now);
  }

  private async save(mode: "create" | "edit", source: Event, start: number, now: number) {
    const saveEvent = vi.fn(async (e: Event) => {
      const doc = structuredClone(v3EventConverter.toFirestore(e));
      const snap = { data: () => doc } as unknown as QueryDocumentSnapshot;
      const read = v3EventConverter.fromFirestore(snap);
      this.stored = [...this.stored.filter((s) => s.id !== read.id), read];
    });
    const { result } = renderHook(() =>
      useDrawer({
        saveEvent,
        deleteOptimistic: vi.fn(),
        forecast: { projection: this.pumps(now), intervalMinutes: 180 },
      }),
    );
    act(() =>
      mode === "create" ? result.current.openCreate(source) : result.current.openEdit(source),
    );
    const form = {
      startTime: start,
      endTime: start + (source.endTime! - source.startTime),
      amountOz: undefined,
      owner: source.owner,
      label: source.label,
      pumpVolumeOz: { left: 5, right: 7 },
    };
    await act(() => result.current.onSave(formToEvent(form, source, now, mode)));
  }
}

describe("seam: a pump logged before wake is corrected stays the only morning pump", () => {
  it.each([5, 30, 60])("tapped forecast, wake moved %i min", async (moved) => {
    const day = new PumpDay(at(6, 55));
    await day.tap(at(6, 55), at(6, 50));
    day.wake += moved;
    expect(day.starts()).toEqual([at(6, 55), at(11), at(16), at(20, 30)]);
    expect(day.pumps(at(6, 50)).filter((p) => p.id.startsWith("proj_"))).toHaveLength(3);
  });

  it.each([5, 30, 60])("+ button, wake moved %i min", async (moved) => {
    const day = new PumpDay(at(6, 15));
    await day.plus(at(6, 55), at(6, 56));
    day.wake = at(6, 55) + moved;
    expect(day.starts()).toEqual([at(6, 55), at(11), at(16), at(20, 30)]);
  });

  it("a tapped pump saved far from its forecast still fills it", async () => {
    const day = new PumpDay(at(5));
    await day.tap(at(5), at(7, 5), at(7));
    day.wake = at(5, 30);
    expect(day.starts()).toEqual([at(7), at(11), at(16), at(20, 30)]);
  });
});

describe("seam: which entry a + pump fills is decided once, at save", () => {
  it("at 10:15 it fills the 11:00 entry", async () => {
    const day = new PumpDay(at(7));
    await day.plus(at(10, 15));
    expect(day.starts()).toEqual([at(7), at(10, 15), at(16), at(20, 30)]);
  });

  it("at 18:30 it is an extra, and the 20:30 forecast stays", async () => {
    const day = new PumpDay(at(7));
    await day.plus(at(18, 30));
    expect(day.starts()).toEqual([at(7), at(11), at(16), at(18, 30), at(20, 30)]);
  });

  it("an extra stays an extra when wake later moves next to it", async () => {
    const day = new PumpDay(at(6));
    await day.plus(at(8, 30));
    day.wake = at(8);
    expect(day.starts()).toEqual([at(8), at(8, 30), at(11), at(16), at(20, 30)]);
  });

  it("a fifth pump on a four-entry day removes nothing", async () => {
    const day = new PumpDay(at(7));
    for (const t of [at(7), at(11), at(16), at(20, 30)]) await day.tap(t, t);
    await day.plus(at(11, 40));
    expect(day.starts()).toEqual([at(7), at(11), at(11, 40), at(16), at(20, 30)]);
  });

  it("the next + pump near a filled entry does not take a farther one", async () => {
    const day = new PumpDay(at(7));
    await day.plus(at(10, 40));
    await day.plus(at(11, 30));
    expect(day.starts()).toEqual([at(7), at(10, 40), at(11, 30), at(16), at(20, 30)]);
    expect(day.stored.map((p) => p.pumpEntry)).toEqual([1, null]);
  });
});

describe("seam: two entries at one time", () => {
  it("wake moved onto the 11:00 entry forecasts one pump, and saving it overwrites nothing", async () => {
    const day = new PumpDay(at(11));
    expect(day.starts()).toEqual([at(11), at(16), at(20, 30)]);
    await day.tap(at(11), at(11));
    expect(day.starts()).toEqual([at(11), at(16), at(20, 30)]);
    expect(day.stored).toHaveLength(1);
  });
});

describe("seam: known limit, the pump schedule is edited after a pump is logged", () => {
  const without11 = settings.pumpTimes.filter((s) => s.time !== at(11));

  it("a tapped 16:00 pump then hides the 20:30 forecast for the day", async () => {
    const day = new PumpDay(at(7));
    await day.tap(at(16), at(16));
    day.pumpTimes = without11;
    expect(day.starts()).toEqual([at(7), at(16)]);
  });

  it("a + pump at 16:10 also lets the 16:00 forecast back", async () => {
    const day = new PumpDay(at(7));
    await day.plus(at(16, 10));
    day.pumpTimes = without11;
    expect(day.starts()).toEqual([at(7), at(16), at(16, 10)]);
  });
});
