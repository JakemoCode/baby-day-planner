// @vitest-environment jsdom
/**
 * A confirmed tomorrow plan always becomes the day (DOMAIN.md §7): the real /tomorrow state hook,
 * repositories and rollover against the emulator. Only the db singleton is swapped.
 */

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { RulesTestEnvironment } from "@firebase/rules-unit-testing";
import type { Firestore } from "firebase/firestore";
import { ALLOWED_USER, seedAllowedUser, startTestEnv } from "./firestore-test-utils";
import { useTomorrowPlanState } from "../../src/v3/hooks/useTomorrowPlanState";
import { deterministicDayId, getDay, rolloverToToday } from "../../src/v3/repositories/days";
import { listEvents } from "../../src/v3/repositories/events";
import { loadTomorrowPlan, saveTomorrowPlan } from "../../src/v3/repositories/tomorrowPlans";
import { makeDefaultSettings } from "../../src/v3/firestore/settingsDefaults";
import { NO_OWNER, type Event, type TomorrowPlan } from "../../src/v3/schemas";

let testDb: Firestore;

vi.mock("@/lib/firebase/client", () => ({
  get db() {
    return testDb;
  },
  auth: { currentUser: null },
}));

const CHILD = "child-1";
const DATE = "2026-05-22";
const settings = { ...makeDefaultSettings(CHILD), defaultWakeTime: 7 * 60 };

let env: RulesTestEnvironment;
let otherPhone: Firestore;

const aPhone = () =>
  env
    .authenticatedContext(ALLOWED_USER.uid, { email: ALLOWED_USER.email })
    .firestore() as unknown as Firestore;

beforeAll(async () => {
  env = await startTestEnv();
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await seedAllowedUser(env, ALLOWED_USER.uid, [CHILD]);
  testDb = aPhone();
  otherPhone = aPhone();
});

afterEach(() => {
  cleanup();
});

const aSwim = (overrides: Partial<Event> = {}): Event => ({
  id: "extra-swim",
  dayId: `tomorrow-${DATE}`,
  eventKey: "extra-swim",
  type: "extra",
  kind: "instant",
  startTime: 10 * 60,
  label: "Swim",
  owner: NO_OWNER,
  hasPutdown: false,
  lifecycle: { state: "projected" },
  ...overrides,
});

/** Exactly what the app wrote before pending edits existed. */
const aPlan = (overrides: Partial<TomorrowPlan> = {}): TomorrowPlan => ({
  childId: CHILD,
  date: DATE,
  status: "confirmed",
  confirmedAt: 20 * 60,
  wakeTime: 6 * 60 + 30,
  ownerOverrides: { nap_1: { slot: "parent1" } },
  extras: [aSwim()],
  ...overrides,
});

async function openTomorrow() {
  const view = renderHook(({ s }) => useTomorrowPlanState(CHILD, DATE, s), {
    initialProps: { s: settings },
  });
  await waitFor(() => expect(view.result.current.loading).toBe(false));
  return view;
}

const stored = () => loadTomorrowPlan(otherPhone, CHILD, DATE);

/** Several short acts: React holds effects back until an act ends, and one long act would hide a write. */
async function settle() {
  for (let i = 0; i < 12; i += 1) {
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));
  }
}

async function dayThatOpens() {
  await rolloverToToday(otherPhone, CHILD, {
    today: DATE,
    defaultWakeTime: settings.defaultWakeTime,
  });
  const id = deterministicDayId(CHILD, DATE);
  const day = await getDay(otherPhone, CHILD, id);
  const events = await listEvents(otherPhone, CHILD, id);
  return {
    wakeTime: day?.wakeTime,
    ownerOverrides: day?.ownerOverrides,
    extras: events.map((e) => e.label),
  };
}

const THE_CONFIRMED_DAY = {
  wakeTime: 390,
  ownerOverrides: { nap_1: { slot: "parent1" } },
  extras: ["Swim"],
};

describe("a confirmed tomorrow plan becomes the day (emulator-backed)", () => {
  it("as it was confirmed, whatever is edited after", async () => {
    await saveTomorrowPlan(otherPhone, CHILD, aPlan({ status: "draft" }));
    const { result } = await openTomorrow();
    await act(() => result.current.confirm());

    act(() => result.current.setOwnerOverride("nap_1", { slot: "parent2" }));
    act(() => result.current.removeExtra("extra-swim"));
    await settle();

    expect(result.current.ownerOverrides).toEqual({ nap_1: { slot: "parent2" } });
    expect(await dayThatOpens()).toEqual(THE_CONFIRMED_DAY);
  });

  it("when it was confirmed by the previous version of the app and edited in this one", async () => {
    await saveTomorrowPlan(otherPhone, CHILD, aPlan());
    const { result } = await openTomorrow();
    act(() => result.current.upsertExtra(aSwim({ id: "extra-lunch", label: "Lunch" })));
    await settle();
    expect(await dayThatOpens()).toEqual(THE_CONFIRMED_DAY);
  });

  it("with the later edits once they are confirmed too", async () => {
    await saveTomorrowPlan(otherPhone, CHILD, aPlan());
    const { result } = await openTomorrow();
    act(() => result.current.setOwnerOverride("nap_1", { slot: "parent2" }));
    await settle();
    await act(() => result.current.confirm());
    expect(await dayThatOpens()).toEqual({
      ...THE_CONFIRMED_DAY,
      ownerOverrides: { nap_1: { slot: "parent2" } },
    });
  });
});

describe("a second phone with Tomorrow open (emulator-backed)", () => {
  it("writes nothing when a newer plan is confirmed elsewhere", async () => {
    await saveTomorrowPlan(otherPhone, CHILD, aPlan({ status: "draft", wakeTime: 8 * 60 }));
    const { result } = await openTomorrow();
    await waitFor(() => expect(result.current.wakeTime).toBe(480));

    await act(() => saveTomorrowPlan(otherPhone, CHILD, aPlan()));
    await settle();

    expect(await stored()).toEqual(aPlan());
    expect(result.current.wakeTime, "shows the plan that will apply").toBe(390);
  });

  it("writes nothing when it was opened before any plan existed", async () => {
    await openTomorrow();
    await act(() => saveTomorrowPlan(otherPhone, CHILD, aPlan()));
    await settle();
    expect(await stored()).toEqual(aPlan());
  });

  it("keeps the confirmed plan when its own edit starts from an empty page", async () => {
    const { result } = await openTomorrow();
    await act(() => saveTomorrowPlan(otherPhone, CHILD, aPlan()));
    act(() => result.current.setOwnerOverride("nap_2", { slot: "parent2" }));
    await settle();
    expect(await dayThatOpens()).toEqual(THE_CONFIRMED_DAY);
  });
});

it("writes nothing when the default wake time changes under a plan", async () => {
  await saveTomorrowPlan(otherPhone, CHILD, {
    childId: CHILD,
    date: DATE,
    status: "confirmed",
    ownerOverrides: {},
    extras: [aSwim()],
  });
  const before = await stored();
  const { rerender } = await openTomorrow();
  rerender({ s: { ...settings, defaultWakeTime: 8 * 60 } });
  await settle();
  expect(await stored()).toEqual(before);
});
