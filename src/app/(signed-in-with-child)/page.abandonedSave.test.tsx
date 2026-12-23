import { describe, expect, it, vi } from "vitest";
import { act } from "react";
import { renderWithAuth, screen, userEvent } from "@/test-utils";
import type { Day, Event } from "@/v3/schemas";
import { NO_OWNER } from "@/v3/schemas";
import { aSettings } from "@/v3/__tests__/factories";
import { currentLocalDate } from "@/v3/ui/time";
import DashboardPage from "./page";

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
const settings = aSettings({ childId: "test-child-id", wakeWindowsMinutes: [] });
const bottle: Event = {
  id: "proj_bottle_t660",
  dayId: "day-1",
  eventKey: "bottle_3",
  type: "bottle",
  kind: "instant",
  label: "Bottle 3",
  startTime: 660,
  hasPutdown: false,
  owner: NO_OWNER,
  lifecycle: { state: "projected" },
};
let ack: () => void = () => {};
const saveEvent = vi.fn(() => new Promise<void>((r) => (ack = r)));

vi.mock("@/v3/hooks/useV3Day", () => ({ useV3Day: () => ({ day, loading: false }) }));
vi.mock("@/v3/hooks/useV3Settings", () => ({
  useV3Settings: () => ({ settings, loading: false }),
}));
vi.mock("@/v3/hooks/useV3Events", () => ({
  useV3Events: () => ({ events: [], saveEvent, deleteOptimistic: vi.fn() }),
}));
vi.mock("@/v3/hooks/useV3Templates", () => ({
  useV3Templates: () => ({ templates: [], loading: false }),
}));
vi.mock("@/v3/hooks/useV3Projection", () => ({ useV3Projection: () => [bottle] }));
vi.mock("@/hooks/useNowMinutes", () => ({ useNowMinutes: () => 9 * 60 }));
vi.mock("@/v3/hooks/useReconcileActiveDay", () => ({
  useReconcileActiveDay: () => ({ done: true }),
}));
vi.mock("@/v3/hooks/useDayDrawerSuppressions", () => ({ useDayDrawerSuppressions: () => [] }));
vi.mock("@/v3/hooks/useV3TomorrowPlan", () => ({
  useV3TomorrowPlan: () => ({ plan: null, loading: false }),
}));
vi.mock("@/v3/repositories/events", () => ({
  reconcileDuplicateEventDocs: vi.fn().mockResolvedValue({ deleted: [] }),
}));
vi.mock("@/lib/firebase/client", () => ({ db: {} }));

describe("a save abandoned with Cancel", () => {
  it("keeps the drawer opened after it, and what was typed there", async () => {
    renderWithAuth(<DashboardPage />);
    await userEvent.click(screen.getByRole("button", { name: "Record bottle" }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await userEvent.click(screen.getByRole("button", { name: "Record bottle" }));
    const amount = screen.getByLabelText("Amount (oz)");
    await userEvent.clear(amount);
    await userEvent.type(amount, "3.5");
    await act(async () => ack());
    expect(screen.getByRole("dialog")).toBeVisible();
    expect(screen.getByLabelText("Amount (oz)")).toHaveValue(3.5);
  });
});
