// @vitest-environment node
/**
 * V3 TomorrowPlan repository — Firestore CRUD against real emulator.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { RulesTestEnvironment } from "@firebase/rules-unit-testing";
import type { Firestore } from "firebase/firestore";
import {
  ALLOWED_USER,
  seedAllowedUser,
  startTestEnv,
} from "../../../tests/integration/firestore-test-utils";
import type { TomorrowPlan } from "../schemas";
import {
  deleteTomorrowPlan,
  discardPlanEdits,
  loadTomorrowPlan,
  savePlanEdits,
  saveTomorrowPlan,
  watchTomorrowDraftCount,
  watchTomorrowPlan,
} from "./tomorrowPlans";

const aPlan = (overrides: Partial<TomorrowPlan> = {}): TomorrowPlan => ({
  childId: "aden",
  date: "2026-05-19",
  status: "draft",
  ownerOverrides: {},
  extras: [],
  ...overrides,
});

describe("v3 tomorrowPlans repository", () => {
  let env: RulesTestEnvironment;
  beforeAll(async () => {
    env = await startTestEnv();
  });
  afterAll(async () => {
    await env.cleanup();
  });
  beforeEach(async () => {
    await env.clearFirestore();
    await seedAllowedUser(env, ALLOWED_USER.uid, ["aden"]);
  });

  function db(): Firestore {
    const ctx = env.authenticatedContext(ALLOWED_USER.uid, { email: ALLOWED_USER.email });
    return ctx.firestore() as unknown as Firestore;
  }

  it("returns null when no plan exists for the date", async () => {
    const got = await loadTomorrowPlan(db(), "aden", "2026-05-19");
    expect(got).toBeNull();
  });

  it("saves and reloads an empty plan", async () => {
    const plan = aPlan();
    await saveTomorrowPlan(db(), "aden", plan);
    const got = await loadTomorrowPlan(db(), "aden", "2026-05-19");
    expect(got).toEqual(plan);
  });

  it("round-trips ownerOverrides including null = explicit None", async () => {
    const plan = aPlan({
      ownerOverrides: {
        nap_1: { slot: "parent1" },
        nap_2: null,
        bottle_3: { slot: "other", otherId: "daycare-uuid" },
      },
    });
    await saveTomorrowPlan(db(), "aden", plan);
    const got = await loadTomorrowPlan(db(), "aden", "2026-05-19");
    expect(got?.ownerOverrides).toEqual({
      nap_1: { slot: "parent1" },
      nap_2: null,
      bottle_3: { slot: "other", otherId: "daycare-uuid" },
    });
  });

  it("round-trips extras and the optional startTemplateId", async () => {
    const plan = aPlan({
      startTemplateId: "tpl-saturday",
      extras: [
        {
          id: "extra-1",
          dayId: "day-2026-05-19",
          eventKey: "extra-1",
          type: "extra",
          kind: "instant",
          startTime: 13 * 60 + 30,
          label: "Grocery run",
          owner: { slot: "none" },
          hasPutdown: false,
          lifecycle: { state: "projected" },
        },
      ],
    });
    await saveTomorrowPlan(db(), "aden", plan);
    const got = await loadTomorrowPlan(db(), "aden", "2026-05-19");
    expect(got?.startTemplateId).toBe("tpl-saturday");
    expect(got?.extras).toHaveLength(1);
    expect(got?.extras[0]?.label).toBe("Grocery run");
  });

  it("deletes the doc — next load returns null", async () => {
    await saveTomorrowPlan(db(), "aden", aPlan());
    await deleteTomorrowPlan(db(), "aden", "2026-05-19");
    const got = await loadTomorrowPlan(db(), "aden", "2026-05-19");
    expect(got).toBeNull();
  });

  const edits = { wakeTime: 8 * 60, ownerOverrides: { nap_2: null }, extras: [] };

  it("savePlanEdits leaves the confirmed plan as it was", async () => {
    const plan = aPlan({
      status: "confirmed",
      confirmedAt: 19 * 60 + 42,
      ownerOverrides: { nap_1: { slot: "parent1" } },
    });
    await saveTomorrowPlan(db(), "aden", plan);
    await savePlanEdits(db(), "aden", "2026-05-19", edits);
    expect(await loadTomorrowPlan(db(), "aden", "2026-05-19")).toEqual({
      ...plan,
      pendingEdits: edits,
    });
  });

  it("savePlanEdits replaces earlier edits, so a dropped owner or template stays dropped", async () => {
    const database = db();
    await savePlanEdits(database, "aden", "2026-05-19", {
      ...edits,
      ownerOverrides: { nap_1: null },
      startTemplateId: "tpl-saturday",
    });
    await savePlanEdits(database, "aden", "2026-05-19", edits);
    expect((await loadTomorrowPlan(database, "aden", "2026-05-19"))?.pendingEdits).toEqual(edits);
  });

  it("reads a plan that was only ever edited as a draft", async () => {
    await savePlanEdits(db(), "aden", "2026-05-19", edits);
    expect(await loadTomorrowPlan(db(), "aden", "2026-05-19")).toEqual(
      aPlan({ pendingEdits: edits }),
    );
  });

  it("discardPlanEdits goes back to the confirmed plan", async () => {
    const plan = aPlan({ status: "confirmed", wakeTime: 7 * 60 });
    await saveTomorrowPlan(db(), "aden", { ...plan, pendingEdits: edits });
    await discardPlanEdits(db(), "aden", "2026-05-19");
    expect(await loadTomorrowPlan(db(), "aden", "2026-05-19")).toEqual(plan);
  });

  it("round-trips status, wakeTime, and confirmedAt", async () => {
    const plan = aPlan({
      status: "confirmed",
      wakeTime: 7 * 60 + 15,
      confirmedAt: 19 * 60 + 42,
    });
    await saveTomorrowPlan(db(), "aden", plan);
    const got = await loadTomorrowPlan(db(), "aden", "2026-05-19");
    expect(got?.status).toBe("confirmed");
    expect(got?.wakeTime).toBe(7 * 60 + 15);
    expect(got?.confirmedAt).toBe(19 * 60 + 42);
  });

  it("keeps plans for different dates independent", async () => {
    await saveTomorrowPlan(db(), "aden", aPlan({ date: "2026-05-19" }));
    await saveTomorrowPlan(
      db(),
      "aden",
      aPlan({ date: "2026-05-20", startTemplateId: "tpl-sunday" }),
    );
    const a = await loadTomorrowPlan(db(), "aden", "2026-05-19");
    const b = await loadTomorrowPlan(db(), "aden", "2026-05-20");
    expect(a?.startTemplateId).toBeUndefined();
    expect(b?.startTemplateId).toBe("tpl-sunday");
  });

  // Subscription seam exercised against real emulator (backs the hooks).
  it("watchTomorrowPlan delivers null then the plan when it's written", async () => {
    const database = db();
    const seen: (TomorrowPlan | null)[] = [];
    const unsub = watchTomorrowPlan(database, "aden", "2026-05-19", (p) => seen.push(p));
    await new Promise((r) => setTimeout(r, 100));
    await saveTomorrowPlan(database, "aden", aPlan({ date: "2026-05-19", wakeTime: 7 * 60 }));
    await new Promise((r) => setTimeout(r, 200));
    unsub();
    expect(seen[0]).toBeNull(); // no doc yet on first snapshot
    const last = seen[seen.length - 1];
    expect(last?.wakeTime).toBe(7 * 60);
  });

  it("watchTomorrowDraftCount counts coming plans with something to confirm, live", async () => {
    const database = db();
    const counts: number[] = [];
    const unsub = watchTomorrowDraftCount(database, "aden", "2026-05-18", (n) => counts.push(n));
    await new Promise((r) => setTimeout(r, 100));
    await saveTomorrowPlan(database, "aden", aPlan({ date: "2026-05-18", status: "draft" }));
    await saveTomorrowPlan(database, "aden", aPlan({ date: "2026-05-19", status: "draft" }));
    await saveTomorrowPlan(database, "aden", aPlan({ date: "2026-05-20", status: "confirmed" }));
    await saveTomorrowPlan(database, "aden", aPlan({ date: "2026-05-21", status: "confirmed" }));
    await savePlanEdits(database, "aden", "2026-05-21", edits);
    await new Promise((r) => setTimeout(r, 200));
    unsub();
    expect(counts[0]).toBe(0); // empty collection on first snapshot
    expect(counts[counts.length - 1]).toBe(2);
  });
});
