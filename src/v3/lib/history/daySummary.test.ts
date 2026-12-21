import { describe, expect, it } from "vitest";
import {
  aDay,
  aProjectedBottle,
  aProjectedNap,
  aRecordedBedtime,
  aRecordedBottle,
  aRecordedNap,
} from "../../__tests__/factories";
import type { Event } from "../../schemas";
import { NO_OWNER } from "../../schemas";
import { summarizeDay } from "./daySummary";

const archived = aDay({ id: "day-a", date: "2026-12-01", status: "archived", wakeTime: 7 * 60 });

function aPump(start: number, volume?: { left: number; right: number }): Event {
  return {
    id: `pump-${start}`,
    dayId: "day-a",
    eventKey: `pump_${start}`,
    type: "pump",
    kind: "block",
    startTime: start,
    endTime: start + 20,
    label: "Pump",
    owner: NO_OWNER,
    hasPutdown: false,
    lifecycle: { state: "completed", committedAt: start },
    ...(volume ? { pumpVolumeOz: volume } : {}),
  };
}

describe("summarizeDay", () => {
  it("keeps each recorded nap's interval, earliest first", () => {
    const s = summarizeDay(archived, [
      aRecordedNap({ eventKey: "nap_2", start: 13 * 60, end: 13 * 60 + 40 }),
      aProjectedNap({ eventKey: "nap_4", start: 16 * 60, end: 16 * 60 + 30 }),
      aRecordedNap({ eventKey: "nap_1", start: 9 * 60, end: 10 * 60 + 15 }),
      aRecordedNap({ eventKey: "nap_3", start: 15 * 60 }),
    ]);
    expect(s.naps).toEqual([
      { start: 9 * 60, end: 10 * 60 + 15 },
      { start: 13 * 60, end: 13 * 60 + 40 },
    ]);
  });

  it("counts a nap once when duplicate docs share its slot key", () => {
    const s = summarizeDay(archived, [
      aRecordedNap({ id: "nap_1", eventKey: "nap_1", start: 9 * 60, end: 10 * 60 }),
      aRecordedNap({
        id: "recorded_nap_1",
        eventKey: "nap_1",
        start: 9 * 60,
        end: 10 * 60 + 15,
        lifecycle: { state: "completed", committedAt: 11 * 60 },
      }),
    ]);
    expect(s.napCount).toBe(1);
    expect(s.napMinutes).toBe(75);
    expect(s.naps).toEqual([{ start: 9 * 60, end: 10 * 60 + 15 }]);
  });

  it("reads bedtime from the most recently edited of duplicate bedtime docs", () => {
    const s = summarizeDay(archived, [
      aRecordedBedtime({ id: "bedtime", start: 19 * 60, end: 30 * 60 }),
      aRecordedBedtime({
        id: "recorded_bedtime",
        start: 19 * 60 + 45,
        end: 30 * 60,
        lifecycle: { state: "completed", committedAt: 21 * 60 },
      }),
    ]);
    expect(s.bedtime).toBe(19 * 60 + 45);
  });

  it("carries the day's identity and wake time", () => {
    const s = summarizeDay(archived, []);
    expect(s.dayId).toBe("day-a");
    expect(s.date).toBe("2026-12-01");
    expect(s.wakeTime).toBe(7 * 60);
  });

  it("reports a missing wake time as null", () => {
    const s = summarizeDay(aDay({ status: "archived" }), []);
    expect(s.wakeTime).toBeNull();
  });

  it("totals recorded bottles and ounces", () => {
    const s = summarizeDay(archived, [
      aRecordedBottle({ start: 7 * 60 + 10, amountOz: 5 }),
      aRecordedBottle({ start: 10 * 60, amountOz: 4.5 }),
      aRecordedBottle({ start: 13 * 60 }),
    ]);
    expect(s.bottleCount).toBe(3);
    expect(s.bottleOz).toBe(9.5);
  });

  it("ignores projected events", () => {
    const s = summarizeDay(archived, [
      aProjectedBottle({ start: 9 * 60, amountOz: 5 }),
      aProjectedNap({ start: 9 * 60, end: 10 * 60 }),
    ]);
    expect(s.bottleCount).toBe(0);
    expect(s.napCount).toBe(0);
  });

  it("totals recorded nap time", () => {
    const s = summarizeDay(archived, [
      aRecordedNap({ eventKey: "nap_1", start: 9 * 60, end: 10 * 60 + 15 }),
      aRecordedNap({ eventKey: "nap_2", start: 13 * 60, end: 13 * 60 + 40 }),
    ]);
    expect(s.napCount).toBe(2);
    expect(s.napMinutes).toBe(75 + 40);
  });

  it("skips a nap with no end or a non-positive length", () => {
    const s = summarizeDay(archived, [
      aRecordedNap({ eventKey: "nap_1", start: 9 * 60 }),
      aRecordedNap({ eventKey: "nap_2", start: 11 * 60, end: 11 * 60 }),
    ]);
    expect(s.napCount).toBe(0);
    expect(s.napMinutes).toBe(0);
  });

  it("reads bedtime and night sleep from the recorded bedtime block", () => {
    const s = summarizeDay(archived, [aRecordedBedtime({ start: 19 * 60 + 30, end: 31 * 60 })]);
    expect(s.bedtime).toBe(19 * 60 + 30);
    expect(s.nightSleepMinutes).toBe(11 * 60 + 30);
  });

  it("reports no bedtime as null", () => {
    const s = summarizeDay(archived, []);
    expect(s.bedtime).toBeNull();
    expect(s.nightSleepMinutes).toBeNull();
  });

  it("totals pump volume across sides and counts only sessions with a volume", () => {
    const s = summarizeDay(archived, [
      aPump(8 * 60, { left: 2.5, right: 3 }),
      aPump(12 * 60, { left: 2, right: 2.25 }),
      aPump(16 * 60),
    ]);
    expect(s.pumpCount).toBe(2);
    expect(s.pumpOz).toBe(9.75);
  });
});
