// @vitest-environment node
/** A stored decimal interval must not leave the next forecast bottle unsaveable. */

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, setDoc, type Firestore } from "firebase/firestore";
import { ALLOWED_USER, seedAllowedUser, startTestEnv } from "./firestore-test-utils";
import { settingsPath } from "../../src/lib/firestore/paths";
import { aContext, aDay, aRecordedBottle, aSettings } from "../../src/v3/__tests__/factories";
import { projectDay } from "../../src/v3/engine/projectDay";
import { ALL_RULES } from "../../src/v3/engine/rules";
import { createEvent, listEvents } from "../../src/v3/repositories/events";
import { getSettings } from "../../src/v3/repositories/settings";

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await startTestEnv();
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await seedAllowedUser(env, ALLOWED_USER.uid, ["child-1"]);
});

describe("a bottle interval stored as 187.5 minutes", () => {
  it("still lets the next forecast bottle be logged", async () => {
    const db = env
      .authenticatedContext(ALLOWED_USER.uid, { email: ALLOWED_USER.email })
      .firestore() as unknown as Firestore;
    // Written raw, as a doc saved before minutes were rounded.
    await setDoc(
      doc(db, settingsPath("child-1")),
      aSettings({ childId: "child-1", defaultBottleIntervalMinutes: 187.5 }),
    );

    const settings = (await getSettings(db, "child-1"))!;
    const day = aDay({ wakeTime: 7 * 60 });
    const fed = aRecordedBottle({ id: "bottle_t430", startTime: 7 * 60 + 10, amountOz: 6 });
    const ctx = aContext({ day, settings, actuals: [fed], nowMinutes: 8 * 60 });
    const next = projectDay(
      { day, settings, actuals: ctx.actuals, nowMinutes: ctx.nowMinutes },
      { rules: [...ALL_RULES] },
    ).find((e) => e.type === "bottle" && e.startTime > fed.startTime)!;

    await createEvent(db, "child-1", {
      ...next,
      id: "bottle_next",
      dayId: day.id,
      lifecycle: { state: "completed", committedAt: 0 },
    });

    const saved = await listEvents(db, "child-1", day.id);
    // 07:10 plus 188 minutes, clear of the first nap.
    expect(saved.map((e) => e.startTime)).toEqual([10 * 60 + 18]);
  });
});
