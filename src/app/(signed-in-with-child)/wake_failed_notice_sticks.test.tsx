import { describe, expect, it, vi, beforeEach } from "vitest";
import { renderWithAuth, screen, userEvent } from "@/test-utils";
import type { Day, Event, OwnersConfig, Settings } from "@/v3/schemas";
import { NO_OWNER } from "@/v3/schemas";
import { aSettings } from "@/v3/__tests__/factories";
import DashboardPage from "./page";

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const useV3DayMock = vi.fn();
const useV3SettingsMock = vi.fn();
const promoteFromPlanMock = vi.fn();
const useV3EventsMock = vi.fn();
const useV3TemplatesMock = vi.fn();
const useV3ProjectionMock = vi.fn();
const useNowMinutesMock = vi.fn();
const startNewDayMock = vi.fn();
const rolloverToTodayMock = vi.fn();
const reconcileMock = vi.fn();
const saveSettingsMock = vi.fn();
const saveEventMock = vi.fn().mockResolvedValue(undefined);

vi.mock("@/v3/hooks/useV3Day", () => ({
  useV3Day: (...args: unknown[]) => useV3DayMock(...args),
}));
vi.mock("@/v3/hooks/useV3Settings", () => ({
  useV3Settings: (...args: unknown[]) => useV3SettingsMock(...args),
}));
vi.mock("@/v3/hooks/useV3Events", () => ({
  useV3Events: (...args: unknown[]) => useV3EventsMock(...args),
}));
vi.mock("@/v3/hooks/useV3Templates", () => ({
  useV3Templates: (...args: unknown[]) => useV3TemplatesMock(...args),
}));
vi.mock("@/v3/hooks/useV3Projection", () => ({
  useV3Projection: (...args: unknown[]) => useV3ProjectionMock(...args),
}));
vi.mock("@/hooks/useNowMinutes", () => ({
  useNowMinutes: (...args: unknown[]) => useNowMinutesMock(...args),
}));
vi.mock("@/v3/repositories/days", () => ({
  startNewDay: (...args: unknown[]) => startNewDayMock(...args),
  rolloverToToday: (...args: unknown[]) => rolloverToTodayMock(...args),
  promoteFromPlan: (...args: unknown[]) => promoteFromPlanMock(...args),
}));
// Mocked to keep this test focused on dashboard rendering; rollover seam
// covered by tests/integration/rollover.test.tsx and hooks/useReconcileActiveDay.test.tsx.
vi.mock("@/v3/hooks/useReconcileActiveDay", () => ({
  useReconcileActiveDay: () => reconcileMock(),
}));
vi.mock("@/v3/hooks/useV3TomorrowPlan", () => ({
  useV3TomorrowPlan: () => ({ plan: null, loading: false }),
}));
vi.mock("@/v3/repositories/events", () => ({
  // fire-and-forget on mount; no-op so tests don't hit Firestore.
  reconcileDuplicateEventDocs: vi.fn().mockResolvedValue({ deleted: [] }),
}));
vi.mock("@/v3/repositories/settings", () => ({
  saveSettings: (...args: unknown[]) => saveSettingsMock(...args),
}));
vi.mock("@/lib/firebase/client", () => ({
  db: {},
}));

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const OWNERS: OwnersConfig = {
  parent1: { displayName: "Jake", color: "#0af" },
  parent2: { displayName: "Erin", color: "#f0a" },
  other: [],
};

function makeDay(overrides: Partial<Day> = {}): Day {
  return {
    id: "day-1",
    childId: "test-child-id",
    date: "2026-05-10",
    status: "active",
    wakeTime: 7 * 60,
    suppressedRecurringIds: [],
    suppressedDaycareDay: false,
    suppressedNapKeys: [],
    ...overrides,
  };
}

function makeSettings(overrides: Partial<Settings> = {}): Settings {
  // wakeWindowsMinutes empty so the engine doesn't project naps in
  // tests that only care about the day/event wiring.
  return aSettings({
    childId: "test-child-id",
    wakeWindowsMinutes: [],
    owners: OWNERS,
    ...overrides,
  });
}

function setupHooks({
  day = makeDay(),
  settings = makeSettings(),
  actuals = [] as Event[],
  projected = [] as Event[],
  nowMinutes = 8 * 60,
  dayLoading = false,
  settingsLoading = false,
  saveEvent = saveEventMock,
  deleteOptimistic = vi.fn().mockResolvedValue(undefined),
}: {
  day?: Day | null;
  settings?: Settings | null;
  actuals?: Event[];
  projected?: Event[];
  nowMinutes?: number;
  dayLoading?: boolean;
  settingsLoading?: boolean;
  saveEvent?: ReturnType<typeof vi.fn>;
  deleteOptimistic?: ReturnType<typeof vi.fn>;
} = {}) {
  useV3DayMock.mockReturnValue({ day, loading: dayLoading });
  useV3SettingsMock.mockReturnValue({ settings, loading: settingsLoading });
  useV3EventsMock.mockReturnValue({
    events: actuals,
    loading: false,
    saveEvent,
    deleteOptimistic,
  });
  useV3TemplatesMock.mockReturnValue({ templates: [], loading: false });
  useV3ProjectionMock.mockReturnValue(projected);
  useNowMinutesMock.mockReturnValue(nowMinutes);
  return { saveEvent, deleteOptimistic };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

beforeEach(() => {
  vi.clearAllMocks();
  saveEventMock.mockResolvedValue(undefined);
  reconcileMock.mockReturnValue({ done: true });
});

describe("wake-failed notice", () => {
  it("goes away once the bedtime it is about is closed by the other phone", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const openBedtime: Event = {
      id: "bedtime",
      dayId: "day-1",
      eventKey: "bedtime",
      type: "bedtime",
      kind: "block",
      label: "Bedtime",
      startTime: 30,
      endTime: 7 * 60 + 24 * 60,
      hasPutdown: false,
      owner: NO_OWNER,
      lifecycle: { state: "recorded", annotatedAt: 30 },
    };
    setupHooks({ actuals: [openBedtime], nowMinutes: 6 * 60 + 42 });
    rolloverToTodayMock.mockRejectedValueOnce(new Error("offline"));
    const { rerender } = renderWithAuth(<DashboardPage />);
    await userEvent.click(screen.getByRole("button", { name: /end overnight sleep/i }));
    await userEvent.click(screen.getByRole("button", { name: /^start day$/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/wake time did not save/i);

    // The co-parent confirms the same wake-up; the watcher delivers a day with it applied.
    setupHooks({ day: makeDay({ wakeTime: 6 * 60 + 30 }), actuals: [], nowMinutes: 12 * 60 });
    rerender(<DashboardPage />);

    expect(screen.queryByRole("button", { name: /end overnight sleep/i })).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
