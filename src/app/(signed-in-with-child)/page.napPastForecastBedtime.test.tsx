import { describe, expect, it, vi } from "vitest";
import { renderWithAuth, screen } from "@/test-utils";
import type { Day, Event } from "@/v3/schemas";
import { projectDay } from "@/v3/engine/projectDay";
import { buildCreateTemplate } from "@/v3/components/shared/createEventTemplate";
import { formToEvent } from "@/v3/components/shared/formToEvent";
import { withRealizeTag } from "@/v3/lib/realizeForecast";
import { recordedIdForEvent } from "@/v3/lib/eventConventions";
import { makeDefaultSettings } from "@/v3/firestore/settingsDefaults";
import { currentLocalDate } from "@/v3/ui/time";
import DashboardPage from "./page";

const useV3EventsMock = vi.fn();
const nowMock = vi.fn();
// The app's own first-run settings, not the test factory's.
const settings = makeDefaultSettings("test-child-id");
const day: Day = {
  id: "day-1",
  childId: "test-child-id",
  date: currentLocalDate(),
  status: "active",
  wakeTime: 7 * 60,
  suppressedRecurringIds: [],
  suppressedDaycareDay: false,
  suppressedNapKeys: [],
};

vi.mock("@/v3/hooks/useV3Day", () => ({ useV3Day: () => ({ day, loading: false }) }));
vi.mock("@/v3/hooks/useV3Settings", () => ({
  useV3Settings: () => ({ settings, loading: false }),
}));
vi.mock("@/v3/hooks/useV3Events", () => ({ useV3Events: () => useV3EventsMock() }));
vi.mock("@/v3/hooks/useV3Templates", () => ({
  useV3Templates: () => ({ templates: [], loading: false }),
}));
vi.mock("@/hooks/useNowMinutes", () => ({ useNowMinutes: () => nowMock() }));
vi.mock("@/v3/repositories/days", () => ({
  startNewDay: vi.fn(),
  promoteFromPlan: vi.fn(),
  updateDayOwnerOverride: vi.fn(),
  isOpenDate: () => true,
}));
vi.mock("@/v3/hooks/useReconcileActiveDay", () => ({
  useReconcileActiveDay: () => ({ done: true }),
}));
vi.mock("@/v3/hooks/useV3TomorrowPlan", () => ({
  useV3TomorrowPlan: () => ({ plan: null, loading: false }),
}));
vi.mock("@/v3/repositories/events", () => ({
  reconcileDuplicateEventDocs: vi.fn().mockResolvedValue({ deleted: [] }),
}));
vi.mock("@/lib/firebase/client", () => ({ db: {} }));

describe("a logged nap in progress, app default settings", () => {
  it("still reads as a nap after an earlier nap's time is corrected", () => {
    // 5:20 PM: the + button logs a nap. 17:20 to 18:05.
    const tpl = buildCreateTemplate({
      type: "nap",
      dayId: day.id,
      actuals: [],
      settings,
      nowMinutes: 17 * 60 + 20,
      projected: projectDay({ day, settings, actuals: [], nowMinutes: 17 * 60 + 20 }),
    });
    const running = formToEvent(
      {
        startTime: 17 * 60 + 20,
        endTime: 18 * 60 + 5,
        amountOz: undefined,
        owner: tpl.owner,
        label: tpl.label,
      },
      tpl,
      17 * 60 + 20,
      "create",
    );

    // 5:25 PM: Nap 3's time is corrected in the drawer, 13:35 to 14:05. Nothing is added.
    const before = projectDay({ day, settings, actuals: [running], nowMinutes: 17 * 60 + 25 });
    const nap3 = before.find((e) => e.type === "nap" && e.eventKey === "nap_3")!;
    const edited = formToEvent(
      {
        startTime: 14 * 60 + 5,
        endTime: 14 * 60 + 50,
        amountOz: undefined,
        owner: nap3.owner,
        label: nap3.label,
      },
      nap3,
      17 * 60 + 25,
    );
    const corrected: Event = {
      ...withRealizeTag({
        mode: "edit",
        source: nap3,
        saved: edited,
        projection: before,
        nowMinutes: 17 * 60 + 25,
        intervalMinutes: 180,
      }),
      id: recordedIdForEvent(edited),
    };

    // 6:02 PM: the 17:20 nap is still running.
    nowMock.mockReturnValue(18 * 60 + 2);
    useV3EventsMock.mockReturnValue({
      events: [running, corrected],
      loading: false,
      saveEvent: vi.fn(),
      deleteOptimistic: vi.fn(),
    });
    renderWithAuth(<DashboardPage />);
    const state = document.querySelector('[aria-live="polite"]')?.textContent;
    expect.soft(state, `state line while ${running.eventKey} (17:20-18:05) runs`).toBe("Napping");
    expect(screen.queryByRole("button", { name: "End nap" }), "End nap button").not.toBeNull();
  });

  it("still reads as a nap when a nap with no end time runs past the forecast bedtime", () => {
    // 17:20 with no end counts as 45 minutes, so the forecast bedtime is 18:05 + 120 = 20:05.
    const running: Event = {
      id: "recorded_nap_5",
      dayId: day.id,
      eventKey: "nap_5",
      type: "nap",
      kind: "block",
      label: "Nap 5",
      startTime: 17 * 60 + 20,
      hasPutdown: false,
      owner: { slot: "none" },
      lifecycle: { state: "recorded", annotatedAt: 17 * 60 + 20 },
    };
    const now = 20 * 60 + 6;
    const bedtime = projectDay({ day, settings, actuals: [running], nowMinutes: now }).find(
      (e) => e.type === "bedtime",
    );
    expect(bedtime?.startTime).toBe(20 * 60 + 5);

    nowMock.mockReturnValue(now);
    useV3EventsMock.mockReturnValue({
      events: [running],
      loading: false,
      saveEvent: vi.fn(),
      deleteOptimistic: vi.fn(),
    });
    renderWithAuth(<DashboardPage />);
    expect(document.querySelector('[aria-live="polite"]')?.textContent).toBe("Napping");
    expect(screen.queryByRole("button", { name: "End nap" })).not.toBeNull();
  });
});
