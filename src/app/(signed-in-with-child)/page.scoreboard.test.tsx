import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, renderWithAuth, screen, userEvent } from "@/test-utils";
import type { Day, Event, Settings } from "@/v3/schemas";
import { NO_OWNER } from "@/v3/schemas";
import { aSettings } from "@/v3/__tests__/factories";
import { currentLocalDate } from "@/v3/ui/time";
import DashboardPage from "./page";

const useV3DayMock = vi.fn();
const useV3SettingsMock = vi.fn();
const useV3EventsMock = vi.fn();
const useNowMinutesMock = vi.fn();
const saveEventMock = vi.fn().mockResolvedValue(undefined);

vi.mock("@/v3/hooks/useV3Day", () => ({ useV3Day: () => useV3DayMock() }));
vi.mock("@/v3/hooks/useV3Settings", () => ({ useV3Settings: () => useV3SettingsMock() }));
vi.mock("@/v3/hooks/useV3Events", () => ({ useV3Events: () => useV3EventsMock() }));
vi.mock("@/v3/hooks/useV3Templates", () => ({
  useV3Templates: () => ({ templates: [], loading: false }),
}));
vi.mock("@/hooks/useNowMinutes", () => ({ useNowMinutes: () => useNowMinutesMock() }));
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

const settings: Settings = aSettings({ childId: "test-child-id" });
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

/** The real page over the real engine and render projection; only Firestore and the clock are faked. */
function renderAt(nowMinutes: number, actuals: Event[] = []) {
  useV3DayMock.mockReturnValue({ day, loading: false });
  useV3SettingsMock.mockReturnValue({ settings, loading: false });
  useV3EventsMock.mockReturnValue({
    events: actuals,
    loading: false,
    saveEvent: saveEventMock,
    deleteOptimistic: vi.fn(),
  });
  useNowMinutesMock.mockReturnValue(nowMinutes);
  return renderWithAuth(<DashboardPage />);
}

const stored = (overrides: Partial<Event> & Pick<Event, "id" | "eventKey" | "type">): Event => ({
  dayId: "day-1",
  kind: "block",
  label: overrides.eventKey,
  startTime: 0,
  hasPutdown: false,
  owner: NO_OWNER,
  lifecycle: { state: "recorded", annotatedAt: 0 },
  ...overrides,
});

const stateLine = () => document.querySelector('[aria-live="polite"]')?.textContent ?? "";

beforeEach(() => {
  vi.clearAllMocks();
  saveEventMock.mockResolvedValue(undefined);
});

describe("state line after a forecast bedtime passes", () => {
  it("does not call the baby awake at 9 PM when bedtime was 7 PM and nobody logged it", () => {
    renderAt(21 * 60);
    expect(stateLine()).toMatch(/^Asleep for the night/);
  });
});

describe("state line with a bedtime stored for later", () => {
  const bedtime = stored({
    id: "recorded_bedtime",
    eventKey: "bedtime",
    type: "bedtime",
    startTime: 19 * 60 + 30,
    endTime: 31 * 60,
  });

  it("keeps End nap during Nap 1 and does not say asleep for the night", () => {
    renderAt(9 * 60 + 30, [bedtime]);
    expect.soft(stateLine()).not.toMatch(/Asleep for the night/);
    expect(screen.queryByRole("button", { name: "End nap" })).not.toBeNull();
  });

  it("a logged bedtime that has started wins over a nap still running", () => {
    const nap = stored({
      id: "recorded_nap_4",
      eventKey: "nap_4",
      type: "nap",
      startTime: 18 * 60 + 45,
      endTime: 19 * 60 + 45,
    });
    renderAt(19 * 60 + 40, [nap, bedtime]);
    expect(stateLine()).toBe("Asleep for the night");
    expect(screen.queryByRole("button", { name: "End nap" })).toBeNull();
  });

  it("Record bedtime then Save, before bedtime, leaves the baby awake", async () => {
    const now = 18 * 60 + 50;
    const first = renderAt(now);
    await userEvent.click(screen.getByRole("button", { name: "Record bedtime" }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    const saved = saveEventMock.mock.calls[0]?.[0] as Event;
    expect(saved.startTime).toBeGreaterThan(now);
    first.unmount();
    renderAt(now, [saved]);
    expect(stateLine()).not.toMatch(/Asleep for the night/);
  });
});

describe("nap totals in the putdown lead of a stored nap", () => {
  it("counts no nap at 9:10 when Nap 1 is stored for 9:15 and has not started", () => {
    renderAt(9 * 60 + 10, [
      stored({
        id: "recorded_nap_1",
        eventKey: "nap_1",
        type: "nap",
        startTime: 9 * 60 + 15,
        endTime: 10 * 60 + 15,
        hasPutdown: true,
      }),
    ]);
    expect(screen.getByText(/ naps?, /)).toHaveTextContent(/^0 naps, 0m/);
  });
});

describe("pumped total and a pump that has not happened", () => {
  const pumpedCell = () => screen.getByText("Pumped today").parentElement;

  it("counts no pump after Record pump only moves the 2:30 pump to 4:00", async () => {
    const now = 14 * 60 + 25;
    const first = renderAt(now);
    await userEvent.click(screen.getByRole("button", { name: "Record pump" }));
    fireEvent.change(screen.getByLabelText("Start time"), { target: { value: "16:00" } });
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    const saved = saveEventMock.mock.calls[0]?.[0] as Event;
    expect(saved.startTime).toBe(16 * 60);
    first.unmount();
    renderAt(now, [saved]);
    expect(pumpedCell()).toHaveTextContent("0 pumps");
  });
});

describe("ounces fed", () => {
  it("reads 17.3 oz: the forecast 5 oz bottle plus three of 4.1 oz", () => {
    const bottle = (n: number) =>
      stored({
        id: `recorded_b${n}`,
        eventKey: `bottle_${n}`,
        type: "bottle",
        kind: "instant",
        startTime: (7 + n) * 60,
        amountOz: 4.1,
        lifecycle: { state: "completed", committedAt: (7 + n) * 60 },
      });
    renderAt(10 * 60 + 5, [bottle(1), bottle(2), bottle(3)]);
    const fed = screen.getByText("Fed today").parentElement;
    expect(fed?.querySelector("dd")?.textContent).toBe("17.3 oz");
  });
});

describe("dashboard state line and putdown time", () => {
  it("the live region text stays the same from one awake minute to the next", () => {
    const first = renderAt(8 * 60);
    const a = stateLine();
    first.unmount();
    renderAt(8 * 60 + 1);
    expect(stateLine()).toBe(a);
  });

  it("the next nap's putdown time is shown when a bottle comes first", () => {
    renderAt(8 * 60 + 40, [
      stored({
        id: "recorded_b9",
        eventKey: "bottle_9",
        type: "bottle",
        kind: "instant",
        startTime: 8 * 60 + 50,
        amountOz: 5,
      }),
    ]);
    screen.getByRole("button", { name: "Record bottle" });
    expect(screen.getByText(/Putdown 8:45 AM/)).toBeVisible();
  });
});
