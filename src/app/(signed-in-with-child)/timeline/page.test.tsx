import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithAuth, screen, userEvent, waitFor } from "@/test-utils";
import { aDay, aSettings } from "@/v3/__tests__/factories";
import TimelinePage from "./page";

// Only the Firestore edges are mocked. The engine, the render pass and the timeline are real.
const editWakeTimeMock = vi.fn();
// Mutable, because the day can change under an open drawer.
let day = aDay({ id: "day-1", wakeTime: 400 });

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
  useV3Events: () => ({ events: [], saveEvent: vi.fn(), deleteOptimistic: vi.fn() }),
}));
vi.mock("@/v3/hooks/useV3Templates", () => ({ useV3Templates: () => ({ templates: [] }) }));
vi.mock("@/v3/hooks/useReconcileActiveDay", () => ({ useReconcileActiveDay: () => {} }));
vi.mock("@/hooks/useNowMinutes", () => ({ useNowMinutes: () => 7 * 60 }));
vi.mock("@/v3/repositories/days", () => ({
  editWakeTime: (...args: unknown[]) => editWakeTimeMock(...args),
  updateDayOwnerOverride: vi.fn(),
}));
vi.mock("@/lib/firebase/client", () => ({ db: {} }));

describe("Timeline page: changing the wake time", () => {
  beforeEach(() => {
    day = aDay({ id: "day-1", wakeTime: 400 });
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

  it.each([
    ["another caregiver saves 6:55", aDay({ id: "day-1", wakeTime: 415 })],
    ["midnight rolls over to a new day", aDay({ id: "day-2", wakeTime: 420 })],
  ])("does not write the old time back when %s before an untouched Save", async (_, changed) => {
    const { rerender } = renderWithAuth(<TimelinePage />);
    await userEvent.click(screen.getByRole("button", { name: "Woke 6:40a, edit" }));
    day = changed;
    rerender(<TimelinePage />);
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(editWakeTimeMock).not.toHaveBeenCalled();
  });
});
