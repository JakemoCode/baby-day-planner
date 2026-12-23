import { describe, expect, it } from "vitest";
import {
  docIdForSave,
  DREAM_FEED_EVENT_KEY,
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

describe("docIdForSave: a save never takes an id another feed holds (R5.9, ADR-0007)", () => {
  const bottle = (id: string, startTime: number) => ({
    id,
    type: "bottle",
    eventKey: "bottle_1",
    startTime,
  });
  const forecastAt8 = bottle("proj_bottle_t470", 480);

  it("takes the time's id when it is free", () => {
    expect(docIdForSave("proj_bottle_t470", forecastAt8, [])).toBe("recorded_bottle_t480");
  });

  it("takes the next free suffix when feeds moved off that time hold it", () => {
    const moved = [bottle("recorded_bottle_t480", 500), bottle("recorded_bottle_t480_2", 530)];
    expect(docIdForSave("proj_bottle_t470", forecastAt8, moved)).toBe("recorded_bottle_t480_3");
  });

  it("reuses the id of the same feed, already saved at that time", () => {
    const saved = [bottle("recorded_bottle_t480", 500), bottle("recorded_bottle_t480_2", 480)];
    expect(docIdForSave("proj_bottle_t470", forecastAt8, saved)).toBe("recorded_bottle_t480_2");
  });

  it("a stored feed keeps its own id wherever it is moved", () => {
    const feed = bottle("recorded_bottle_t480", 500);
    const other = bottle("recorded_bottle_t500", 540);
    expect(docIdForSave(feed.id, feed, [feed, other])).toBe("recorded_bottle_t480");
  });

  it("a nap saves over its own slot's doc, at any time", () => {
    const nap = { id: "proj_nap_1", type: "nap", eventKey: "nap_1", startTime: 540 };
    const stored = [{ id: "recorded_nap_1", startTime: 530 }];
    expect(docIdForSave("proj_nap_1", nap, stored)).toBe("recorded_nap_1");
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
