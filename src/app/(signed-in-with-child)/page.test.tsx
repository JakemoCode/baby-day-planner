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
  deleteEvent = vi.fn().mockResolvedValue(undefined),
}: {
  day?: Day | null;
  settings?: Settings | null;
  actuals?: Event[];
  projected?: Event[];
  nowMinutes?: number;
  dayLoading?: boolean;
  settingsLoading?: boolean;
  saveEvent?: ReturnType<typeof vi.fn>;
  deleteEvent?: ReturnType<typeof vi.fn>;
} = {}) {
  useV3DayMock.mockReturnValue({ day, loading: dayLoading });
  useV3SettingsMock.mockReturnValue({ settings, loading: settingsLoading });
  useV3EventsMock.mockReturnValue({
    events: actuals,
    loading: false,
    saveEvent,
    deleteEvent,
  });
  useV3TemplatesMock.mockReturnValue({ templates: [], loading: false });
  useV3ProjectionMock.mockReturnValue(projected);
  useNowMinutesMock.mockReturnValue(nowMinutes);
  return { saveEvent, deleteEvent };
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
    expect(screen.queryByText("Fed today")).toBeNull();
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
    expect(screen.getByRole("region", { name: "Today's totals" })).toBeVisible();
  });

  it("renders dashboard normally past bedtimeThreshold with no upcoming event (F32: no EOD card)", () => {
    setupHooks({
      nowMinutes: 20 * 60, // 8pm, past 19:00 bedtime
      projected: [], // no upcoming event
    });
    renderWithAuth(<DashboardPage />);
    expect(screen.queryByRole("button", { name: /Start first day/i })).toBeNull();
    expect(screen.getByRole("region", { name: "Today's totals" })).toBeVisible();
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
    expect(screen.getByRole("region", { name: "Today's totals" })).toBeVisible();
  });

  const forecast = (overrides: Partial<Event>): Event => ({
    id: "evt",
    dayId: "day-1",
    eventKey: "bottle_3",
    type: "bottle",
    kind: "instant",
    label: "Bottle 3",
    startTime: 11 * 60,
    hasPutdown: false,
    owner: NO_OWNER,
    lifecycle: { state: "projected" },
    ...overrides,
  });
  const fedBottle = (startTime: number, amountOz: number): Event =>
    forecast({
      id: `fed-${startTime}`,
      eventKey: `bottle_${startTime}`,
      startTime,
      amountOz,
      lifecycle: { state: "completed", committedAt: startTime },
    });
  const pump = (overrides: Partial<Event>): Event =>
    forecast({ type: "pump", kind: "block", label: "Pump", eventKey: "pump_1", ...overrides });

  it("leads with the next bottle however far off it is", () => {
    setupHooks({ nowMinutes: 9 * 60, projected: [forecast({})] });
    renderWithAuth(<DashboardPage />);
    const hero = screen.getByRole("article", { name: "Next event" });
    expect(within(hero).getByRole("heading", { name: "Bottle 3 at" })).toBeVisible();
    expect(hero).toHaveTextContent("11:00 AM");
    expect(hero).toHaveTextContent("in 2h");
  });

  it("puts ounces fed and ounces pumped at the top, with their counts", () => {
    setupHooks({
      nowMinutes: 13 * 60 + 10,
      projected: [
        fedBottle(7 * 60, 6),
        fedBottle(10 * 60 + 5, 5.5),
        pump({
          id: "p1",
          startTime: 6 * 60,
          endTime: 6 * 60 + 20,
          pumpVolumeOz: { left: 3.5, right: 3 },
          lifecycle: { state: "completed", committedAt: 6 * 60 + 20 },
        }),
        pump({ id: "p2", eventKey: "pump_2", startTime: 15 * 60, endTime: 15 * 60 + 20 }),
      ],
    });
    renderWithAuth(<DashboardPage />);
    const totals = within(screen.getByRole("region", { name: "Today's totals" }));
    const fed = totals.getByText("Fed today").parentElement;
    expect(fed).toHaveTextContent("11.5 oz");
    expect(fed).toHaveTextContent("2 bottles");
    const pumped = totals.getByText("Pumped today").parentElement;
    expect(pumped).toHaveTextContent("6.5 oz");
    expect(pumped).toHaveTextContent("1 pump");
  });

  it("leaves the pumped total out on a day with no pumps", () => {
    setupHooks({ projected: [fedBottle(7 * 60, 6)] });
    renderWithAuth(<DashboardPage />);
    expect(screen.getByText("Fed today")).toBeVisible();
    expect(screen.queryByText("Pumped today")).toBeNull();
  });

  it("lists the rest of the day under the next event without repeating it", () => {
    setupHooks({
      nowMinutes: 13 * 60 + 10,
      projected: [
        forecast({ startTime: 13 * 60 + 30 }),
        pump({ id: "p2", startTime: 15 * 60, endTime: 15 * 60 + 20 }),
        forecast({ id: "b4", eventKey: "bottle_4", label: "Bottle 4", startTime: 16 * 60 + 30 }),
      ],
    });
    renderWithAuth(<DashboardPage />);
    expect(screen.getByRole("heading", { name: "Bottle 3 at" })).toBeVisible();
    const rows = within(screen.getByRole("list", { name: "Coming up" })).getAllByRole("listitem");
    expect(rows.map((r) => r.textContent)).toEqual([
      "3:00 PMPumpin 1h 50m",
      "4:30 PMBottle 4in 3h 20m",
    ]);
  });

  it("Record bottle opens that bottle in the drawer", async () => {
    setupHooks({ nowMinutes: 9 * 60, projected: [forecast({})] });
    renderWithAuth(<DashboardPage />);
    expect(screen.queryByRole("dialog")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Record bottle" }));
    const drawer = screen.getByRole("dialog");
    expect(drawer).toBeVisible();
    expect(within(drawer).getByLabelText(/time/i)).toHaveValue("11:00");
  });

  it("offers the add button", () => {
    setupHooks();
    renderWithAuth(<DashboardPage />);
    expect(screen.getByRole("button", { name: "Add an event" })).toBeVisible();
  });

  it("says how long the baby has been awake", () => {
    setupHooks({ nowMinutes: 8 * 60 });
    renderWithAuth(<DashboardPage />);
    expect(screen.getByText("Awake").parentElement).toHaveTextContent("Awake 1h");
  });

  it("sums the day's naps and names the last bottle under the list", () => {
    const nap: Event = forecast({
      id: "n1",
      eventKey: "nap_1",
      type: "nap",
      kind: "block",
      label: "Nap 1",
      startTime: 9 * 60,
      endTime: 9 * 60 + 45,
      lifecycle: { state: "recorded", annotatedAt: 9 * 60 },
    });
    // No stored nap: a forecast nap the clock has passed is in the projection only, and counts.
    setupHooks({
      nowMinutes: 13 * 60 + 10,
      actuals: [],
      projected: [nap, fedBottle(10 * 60 + 5, 5.5)],
    });
    renderWithAuth(<DashboardPage />);
    expect(screen.getByText("1 nap, 45m · last bottle 5.5 oz, 3h 5m ago")).toBeVisible();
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
      inProgressNap,
    );
  });
});
