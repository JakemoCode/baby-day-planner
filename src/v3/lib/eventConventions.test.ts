import { describe, expect, it } from "vitest";
import {
  docIdForSave,
  DREAM_FEED_EVENT_KEY,
  frozenIdOf,
  isRecordedBottleId,
  ownerOverrideKeyFor,
  recordedIdForEvent,
  recordedIdFor,
} from "./eventConventions";

type IdShape = Pick<Parameters<typeof recordedIdForEvent>[0], "type" | "eventKey" | "startTime">;

const ev = (o: IdShape) => o;

describe("recordedIdForEvent — durable doc id by create-mode (ADR-0007)", () => {
  it("a renumberable bottle keys off startTime, never the slot eventKey", () => {
    const id = recordedIdForEvent(ev({ type: "bottle", eventKey: "bottle_5", startTime: 615 }));
    expect(id).toBe("recorded_bottle_t615");
  });

  it("two clients with divergent slot keys for the same feed converge to one id", () => {
    const clientA = recordedIdForEvent(
      ev({ type: "bottle", eventKey: "bottle_2", startTime: 600 }),
    );
    const clientB = recordedIdForEvent(
      ev({ type: "bottle", eventKey: "bottle_4", startTime: 600 }),
    );
    expect(clientA).toBe(clientB);
  });

  it("naps keep the slot-anchored recorded_<eventKey> id (their keys don't renumber)", () => {
    const id = recordedIdForEvent(ev({ type: "nap", eventKey: "nap_2", startTime: 540 }));
    expect(id).toBe(recordedIdFor("nap_2"));
  });

  it("bedtime keeps recorded_<eventKey>", () => {
    const id = recordedIdForEvent(ev({ type: "bedtime", eventKey: "bedtime", startTime: 1200 }));
    expect(id).toBe(recordedIdFor("bedtime"));
  });

  it("dream-feed is a bottle but its eventKey is stable, so it keeps recorded_<eventKey>", () => {
    const id = recordedIdForEvent(
      ev({ type: "bottle", eventKey: DREAM_FEED_EVENT_KEY, startTime: 1320 }),
    );
    expect(id).toBe(recordedIdFor(DREAM_FEED_EVENT_KEY));
  });
});

describe("docIdForSave: a save never takes an id another feed can hold (R5.9, ADR-0007)", () => {
  const forecast = { id: "proj_bottle_t470", type: "bottle", eventKey: "bottle_1", startTime: 470 };

  it("gives each save of a forecast bottle its own id, naming the forecast's time", () => {
    const saved = { ...forecast, startTime: 480 };
    const first = docIdForSave(forecast, saved);
    const second = docIdForSave(forecast, saved);
    expect(first).not.toBe(second);
    expect([frozenIdOf(first), frozenIdOf(second)]).toEqual([
      "recorded_bottle_t470",
      "recorded_bottle_t470",
    ]);
  });

  it("names a half-minute forecast by the whole minute it is frozen at", () => {
    const half = { ...forecast, id: "proj_bottle_t617.5", startTime: 617.5 };
    expect(frozenIdOf(docIdForSave(half, half))).toBe("recorded_bottle_t618");
  });

  it("a stored feed keeps its own id wherever it is moved", () => {
    const feed = { ...forecast, id: "recorded_bottle_t480", startTime: 480 };
    expect(docIdForSave(feed, { ...feed, startTime: 500 })).toBe("recorded_bottle_t480");
  });

  it("a nap and the dream feed save over their own slot's doc, at any time", () => {
    const nap = { id: "proj_nap_1", type: "nap", eventKey: "nap_1", startTime: 540 };
    expect(docIdForSave(nap, { ...nap, startTime: 555 })).toBe("recorded_nap_1");
    const dream = {
      id: "proj_bottle_dream",
      type: "bottle",
      eventKey: DREAM_FEED_EVENT_KEY,
      startTime: 1330,
    };
    expect(docIdForSave(dream, dream)).toBe("recorded_bottle_dream");
  });

  it("a FAB bottle's id is not a recorded forecast's", () => {
    expect(isRecordedBottleId("bottle_3f0c9a52-7b1e-4d53-9c1e-2a6f5d0b7e11")).toBe(false);
  });
});

describe("ownerOverrideKeyFor — per-day owner-override key (§F66 / ADR-0007)", () => {
  it("a bottle keys off chronological position from its label, not the slot eventKey", () => {
    expect(ownerOverrideKeyFor({ type: "bottle", eventKey: "bottle_5", label: "Bottle 2" })).toBe(
      "bottle_pos_2",
    );
  });

  it("naps key off their stable eventKey", () => {
    expect(ownerOverrideKeyFor({ type: "nap", eventKey: "nap_3", label: "Nap 3" })).toBe("nap_3");
  });

  it("dream-feed keeps its eventKey (stable, not renumbered)", () => {
    expect(
      ownerOverrideKeyFor({ type: "bottle", eventKey: DREAM_FEED_EVENT_KEY, label: "Dream Feed" }),
    ).toBe(DREAM_FEED_EVENT_KEY);
  });

  it("falls back to eventKey for a bottle with a non-positional label", () => {
    expect(ownerOverrideKeyFor({ type: "bottle", eventKey: "bottle_1", label: "Bottle" })).toBe(
      "bottle_1",
    );
  });
});
