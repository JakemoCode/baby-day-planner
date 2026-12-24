/** Start day replaces the day, so nothing of the old one may be left under its id. */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { renderWithAuth, screen, userEvent, waitFor } from "@/test-utils";
import { aDay, aRecordedBottle } from "@/v3/__tests__/factories";
import { makeDefaultSettings } from "@/v3/firestore/settingsDefaults";
import { applyChange, type DayState } from "@/v3/lib/fixPast";
import { currentLocalDate } from "@/v3/ui/time";
import DashboardPage from "./page";

const box = vi.hoisted(() => ({ state: undefined as unknown, started: [] as string[][] }));
const state = () => box.state as DayState;
vi.mock("@/v3/hooks/useV3Day", () => ({ useV3Day: () => ({ day: state().day, loading: false }) }));
vi.mock("@/v3/hooks/useV3Settings", () => ({
  useV3Settings: () => ({ settings: state().settings, loading: false }),
}));
vi.mock("@/v3/hooks/useV3Events", () => ({
  useV3Events: () => ({ events: [], loading: false, saveEvent: vi.fn(), deleteEvent: vi.fn() }),
}));
vi.mock("@/v3/hooks/useV3Templates", () => ({
  useV3Templates: () => ({ templates: [], loading: false }),
}));
vi.mock("@/v3/hooks/useReconcileActiveDay", () => ({
  useReconcileActiveDay: () => ({ done: true }),
}));
vi.mock("@/v3/hooks/useV3TomorrowPlan", () => ({
  useV3TomorrowPlan: () => ({ plan: null, loading: false }),
}));
vi.mock("@/v3/repositories/days", () => ({
  startNewDay: async () => void box.started.push(state().stored.map((e) => e.id)),
  promoteFromPlan: vi.fn(),
  isOpenDate: () => true,
}));
vi.mock("@/v3/repositories/events", () => ({
  reconcileDuplicateEventDocs: async () => ({ deleted: [] }),
  listEvents: async () => state().stored,
  // What the repository does: the step, at 14:00, then the delete.
  deleteEvent: async (_db: unknown, _child: string, _day: string, id: string) =>
    void (box.state = applyChange(state(), { kind: "delete", ids: [id] }, 14 * 60)),
}));
vi.mock("@/v3/repositories/settings", () => ({ saveSettings: vi.fn() }));
vi.mock("@/lib/firebase/client", () => ({ db: {} }));

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "development");
  box.state = {
    day: aDay({ wakeTime: 420, date: currentLocalDate() }),
    stored: [aRecordedBottle({ id: "bottle_noon", start: 720 })],
    settings: makeDefaultSettings("test-child-id"),
  };
});
afterEach(() => vi.unstubAllEnvs());

it("no bottle of the old day is left when the new one is written", async () => {
  renderWithAuth(<DashboardPage />);
  await userEvent.click(await screen.findByRole("button", { name: /^start new day$/i }));
  await userEvent.click(await screen.findByRole("button", { name: /^(confirm|start day)$/i }));
  await waitFor(() => expect(box.started).toHaveLength(1));
  expect(box.started[0]).toEqual([]);
});
