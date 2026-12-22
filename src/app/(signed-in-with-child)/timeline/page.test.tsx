import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithAuth, screen, userEvent, waitFor } from "@/test-utils";
import { aDay, aRecordedNap, aSettings } from "@/v3/__tests__/factories";
import { addDays } from "@/v3/lib/history/series";
import type { Event } from "@/v3/schemas";
import { currentLocalDate } from "@/v3/ui/time";
import TimelinePage from "./page";

// Only the Firestore edges are mocked. The engine, the render pass and the timeline are real.
const editWakeTimeMock = vi.fn();
// Mutable, because the day can change under an open drawer.
let events: Event[] = [];
let day = aDay({ id: "day-1", date: currentLocalDate(), wakeTime: 400 });

vi.mock("@/v3/hooks/useV3Day", () => ({
  useV3Day: () => ({ day, loading: false }),
}));
vi.mock("@/v3/hooks/useV3Settings", () => ({
  useV3Settings: () => ({
    settings: aSettings({ wakeWindowsMinutes: [180, 180, 240], defaultNapLengthMinutes: 80 }),
    loading: false,
  }),
}));
vi.mock("@/v3/hooks/useV3Events", () => ({
  useV3Events: () => ({ events, saveEvent: vi.fn(), deleteOptimistic: vi.fn() }),
}));
vi.mock("@/v3/hooks/useV3Templates", () => ({ useV3Templates: () => ({ templates: [] }) }));
vi.mock("@/v3/hooks/useReconcileActiveDay", () => ({
  useReconcileActiveDay: () => ({ done: true }),
}));
vi.mock("@/hooks/useNowMinutes", () => ({ useNowMinutes: () => 7 * 60 }));
vi.mock("@/v3/repositories/days", () => ({
  editWakeTime: (...args: unknown[]) => editWakeTimeMock(...args),
  updateDayOwnerOverride: vi.fn(),
}));
vi.mock("@/lib/firebase/client", () => ({ db: {} }));

describe("Timeline page: changing the wake time", () => {
  beforeEach(() => {
    events = [];
    day = aDay({ id: "day-1", date: currentLocalDate(), wakeTime: 400 });
    editWakeTimeMock.mockReset().mockResolvedValue(undefined);
    window.scrollTo = vi.fn() as never;
    window.HTMLElement.prototype.scrollTo = vi.fn() as never;
  });

  it("edits from a tap on the wake time, like any other event", async () => {
    renderWithAuth(<TimelinePage />);
    await userEvent.click(screen.getByRole("button", { name: "Woke 6:40a, edit" }));
    const input = screen.getByLabelText("Wake time");
    await userEvent.clear(input);
    await userEvent.type(input, "06:53");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(editWakeTimeMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.any(String),
      "day-1",
      6 * 60 + 53,
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("closes without writing when the time was not changed", async () => {
    renderWithAuth(<TimelinePage />);
    await userEvent.click(screen.getByRole("button", { name: /^Woke/ }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(editWakeTimeMock).not.toHaveBeenCalled();
  });

  it("does not write the old time back when another caregiver saves before an untouched Save", async () => {
    const { rerender } = renderWithAuth(<TimelinePage />);
    await userEvent.click(screen.getByRole("button", { name: "Woke 6:40a, edit" }));
    day = aDay({ id: "day-1", date: currentLocalDate(), wakeTime: 415 });
    rerender(<TimelinePage />);
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(editWakeTimeMock).not.toHaveBeenCalled();
  });

  it("closes the drawer when a new day opens, so a save cannot reach the old one", async () => {
    const { rerender } = renderWithAuth(<TimelinePage />);
    await userEvent.click(screen.getByRole("button", { name: "Woke 6:40a, edit" }));
    day = aDay({ id: "day-2", date: currentLocalDate(), wakeTime: 420 });
    rerender(<TimelinePage />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("has no now line on a day ahead of this phone, and keeps what was logged filled", () => {
    // A phone in a later time zone opened tomorrow: the clock says 7a, but not of that day.
    day = aDay({ id: "day-1", date: addDays(currentLocalDate(), 1), wakeTime: 400 });
    events = [aRecordedNap({ start: 780, lifecycle: { state: "recorded", annotatedAt: 540 } })];
    renderWithAuth(<TimelinePage />);
    expect(screen.queryByTestId("now-status")).toBeNull();
    const nap = screen
      .getAllByTestId("timeline-block")
      .find((b) => b.dataset.type === "nap" && b.style.top !== "" && b.dataset.planned === "false");
    expect(nap).toBeVisible();
  });

  it("shows the now line on today", () => {
    renderWithAuth(<TimelinePage />);
    expect(screen.getByTestId("now-status")).toHaveTextContent("Awake 20m");
  });
});
