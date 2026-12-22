import { describe, expect, it, vi, beforeEach } from "vitest";
import { renderWithAuth, screen, userEvent, within } from "@/test-utils";
import type { Day, Event, OwnersConfig, Settings } from "@/v3/schemas";
import { NO_OWNER } from "@/v3/schemas";
import { aSettings } from "@/v3/__tests__/factories";
import { currentLocalDate } from "@/v3/ui/time";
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
    date: currentLocalDate(),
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

describe("DashboardPage (V3)", () => {
  it("shows skeleton while day or settings is loading", () => {
    setupHooks({ dayLoading: true });
    renderWithAuth(<DashboardPage />);
    expect(screen.getByLabelText(/loading dashboard/i)).toBeVisible();
  });

  it("shows skeleton when there is no active day yet (useReconcileActiveDay will create one)", () => {
    // Skeleton holds until useReconcileActiveDay creates the day and the subscription delivers it.
    setupHooks({ day: null, settings: makeSettings() });
    renderWithAuth(<DashboardPage />);
    expect(screen.getByLabelText(/loading dashboard/i)).toBeVisible();
    expect(screen.queryByRole("button", { name: /Start first day/i })).toBeNull();
  });

  it.each([
    ["yesterday is still open", makeDay({ date: "2026-05-10" })],
    ["no day has opened yet", null],
  ])("says today has not started when the rollover fails and %s", (_name, day) => {
    reconcileMock.mockReturnValue({ done: true, error: new Error("offline") });
    setupHooks({ day });
    renderWithAuth(<DashboardPage />);
    expect(screen.getByRole("alert")).toHaveTextContent(/today has not started/i);
  });

  it("shows nothing from yesterday while the rollover is running", () => {
    reconcileMock.mockReturnValue({ done: false });
    setupHooks({ day: makeDay({ date: "2026-05-10" }) });
    renderWithAuth(<DashboardPage />);
    expect(screen.queryByText(/next bottle/i)).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("does not say today has not started over a today another phone opened", () => {
    reconcileMock.mockReturnValue({ done: true, error: new Error("offline") });
    setupHooks();
    renderWithAuth(<DashboardPage />);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("wake-gate: Day with wakeTime undefined still shows skeleton (no Wake-up CTA)", () => {
    setupHooks({ day: makeDay({ wakeTime: undefined as unknown as number }) });
    renderWithAuth(<DashboardPage />);
    expect(screen.getByLabelText(/loading dashboard/i)).toBeVisible();
    expect(screen.queryByRole("button", { name: /Start first day/i })).toBeNull();
  });

  it("settings missing after onboarding: dashboard renders skeleton, not the Wake up gate", () => {
    // Post-onboarding the layout guarantees settings exist; null here is a transient load,
    // not a cue to re-spawn the bootstrap flow.
    setupHooks({ day: null, settings: null });
    renderWithAuth(<DashboardPage />);
    expect(screen.queryByRole("button", { name: /Start first day/i })).toBeNull();
    expect(screen.getByLabelText(/loading dashboard/i)).toBeVisible();
  });

  it("wake-gate: Day with wakeTime === 0 (midnight) is a valid active day", () => {
    setupHooks({ day: makeDay({ wakeTime: 0 }), nowMinutes: 8 * 60 });
    renderWithAuth(<DashboardPage />);
    // wakeTime=0 is a valid wake; dashboard should render normally.
    expect(screen.queryByRole("button", { name: /Start first day/i })).toBeNull();
    expect(screen.getByRole("region", { name: /bottle stats/i })).toBeVisible();
  });

  it("renders dashboard normally past bedtimeThreshold with no upcoming event (F32: no EOD card)", () => {
    setupHooks({
      nowMinutes: 20 * 60, // 8pm, past 19:00 bedtime
      projected: [], // no upcoming event
    });
    renderWithAuth(<DashboardPage />);
    expect(screen.queryByRole("button", { name: /Start first day/i })).toBeNull();
    expect(screen.getByRole("region", { name: /bottle stats/i })).toBeVisible();
  });

  it("shows dashboard normally when there is still an upcoming event after bedtime", () => {
    // Dream feed = a regular bottle whose label happens to be "Dream Feed".
    const upcoming: Event = {
      id: "evt-1",
      dayId: "day-1",
      eventKey: "bottle_6",
      type: "bottle",
      kind: "instant",
      label: "Dream Feed",
      startTime: 22 * 60,
      hasPutdown: false,
      owner: NO_OWNER,
      lifecycle: { state: "projected" },
    };
    setupHooks({ nowMinutes: 20 * 60, projected: [upcoming] });
    renderWithAuth(<DashboardPage />);
    expect(screen.queryByRole("button", { name: /Start first day/i })).toBeNull();
    expect(screen.getByRole("region", { name: /bottle stats/i })).toBeVisible();
  });

  it("§F67: Next bottle panel shows the next bottle even when it's >15min out", () => {
    // The next projected bottle is 2h ahead — well outside the ±15min
    // Log-Bottle-Time window (LOG_BOTTLE_WINDOW_MIN). The panel must
    // still announce it; it was previously fed `nearestBottleInWindow`,
    // which returned undefined here and left the "Next bottle" heading
    // with no time. It should be fed `nextBottle` instead.
    const futureBottle: Event = {
      id: "b-future",
      dayId: "day-1",
      eventKey: "bottle_3",
      type: "bottle",
      kind: "instant",
      label: "Bottle 3",
      startTime: 11 * 60, // 11:00 AM, 2h after now
      hasPutdown: false,
      owner: NO_OWNER,
      lifecycle: { state: "projected" },
    };
    setupHooks({ nowMinutes: 9 * 60, projected: [futureBottle] });
    renderWithAuth(<DashboardPage />);
    const panel = within(screen.getByRole("region", { name: /bottle stats/i }));
    expect(panel.getByText("11:00 AM")).toBeVisible();
  });

  it("shows no NowBanner during a wake window — the 'ends' time duplicates Next sleep", () => {
    // The thin banner is sleep-only: it announces in-progress nap/bedtime
    // (elapsed time, shown nowhere else). During a wake window its end time
    // just duplicates the next-nap time in the Next sleep panel, so no banner.
    const wakeWindow: Event = {
      id: "ww-1",
      dayId: "day-1",
      eventKey: "wake_window_1",
      type: "wake_window",
      kind: "block",
      label: "Wake Window 1",
      startTime: 7 * 60,
      endTime: 9 * 60,
      hasPutdown: false,
      owner: NO_OWNER,
      lifecycle: { state: "projected" },
    };
    setupHooks({ nowMinutes: 8 * 60, projected: [wakeWindow] });
    renderWithAuth(<DashboardPage />);
    expect(screen.queryByText(/in wake window/i)).toBeNull();
    expect(screen.queryByText(/in progress/i)).toBeNull();
  });

  it("handleEndNap saves completed nap with endTime committed (TIME_EDIT action)", async () => {
    // Nap is in-progress: recorded lifecycle, startTime <= nowMinutes < effectiveEnd
    const inProgressNap: Event = {
      id: "proj_nap_t540", // simulates an auto-promoted projection
      dayId: "day-1",
      eventKey: "nap_1",
      type: "nap",
      kind: "block",
      label: "Nap 1",
      startTime: 9 * 60,
      endTime: 10 * 60, // placeholder
      hasPutdown: false,
      owner: NO_OWNER,
      lifecycle: { state: "recorded", annotatedAt: 9 * 60 },
    };
    const { saveEvent } = setupHooks({
      actuals: [inProgressNap],
      // projectDay includes actuals via reality-wins; test mock mirrors that.
      projected: [inProgressNap],
      nowMinutes: 9 * 60 + 30, // 30 min into the nap (within [startTime, endTime])
    });
    renderWithAuth(<DashboardPage />);

    const endBtn = screen.getByRole("button", { name: /End Nap/i });
    endBtn.click();

    // microtask drain so the await in handleEndNap resolves
    await Promise.resolve();

    expect(saveEvent).toHaveBeenCalledTimes(1);
    // id is deterministic `recorded_${eventKey}` so subsequent edits overwrite the same doc.
    expect(saveEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "recorded_nap_1",
        endTime: expect.any(Number),
        lifecycle: expect.objectContaining({ state: "completed" }),
      }),
    );
  });
});
