import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithAuth, screen } from "@/test-utils";
import { aSettings } from "@/v3/__tests__/factories";
import { useV3Settings } from "@/v3/hooks/useV3Settings";
import { useV3Templates } from "@/v3/hooks/useV3Templates";
import { deleteTomorrowPlan } from "@/v3/repositories/tomorrowPlans";
import type { TomorrowPlan } from "@/v3/schemas";
import TomorrowPage from "./page";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }));
vi.mock("@/v3/hooks/useV3Settings", () => ({ useV3Settings: vi.fn() }));
vi.mock("@/v3/hooks/useV3Templates", () => ({ useV3Templates: vi.fn() }));
vi.mock("@/v3/repositories/templates", () => ({ saveTemplate: vi.fn(async () => undefined) }));
vi.mock("@/v3/repositories/days", () => ({ promoteFromPlan: vi.fn() }));
vi.mock("@/lib/firebase/client", () => ({ db: {} }));
vi.mock("@/v3/repositories/tomorrowPlans", () => ({
  watchTomorrowPlan: (
    _db: unknown,
    childId: string,
    date: string,
    cb: (plan: TomorrowPlan) => void,
  ) => {
    cb({ childId, date, status: "confirmed", wakeTime: 390, ownerOverrides: {}, extras: [] });
    return () => {};
  },
  saveTomorrowPlan: vi.fn(async () => undefined),
  savePlanEdits: vi.fn(async () => undefined),
  discardPlanEdits: vi.fn(async () => undefined),
  deleteTomorrowPlan: vi.fn(async () => undefined),
}));

const settings = aSettings({
  childId: "test-child-id",
  owners: {
    parent1: { displayName: "Jake", color: "#0af" },
    parent2: { displayName: "Sam", color: "#f0a" },
    other: [],
  },
});

describe("TomorrowPage open across midnight", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 4, 21, 23, 59));
    vi.mocked(useV3Settings).mockReturnValue({ settings, loading: false, save: vi.fn() });
    vi.mocked(useV3Templates).mockReturnValue({ templates: [], loading: false });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("does not carry an open Clear dialog over to the next date's plan", async () => {
    renderWithAuth(<TomorrowPage />);
    await userEvent.click(screen.getByRole("button", { name: /clear plan/i }));
    expect(screen.getByRole("button", { name: /^clear$/i })).toBeVisible();

    vi.setSystemTime(new Date(2026, 4, 22, 0, 1));
    act(() => void window.dispatchEvent(new Event("focus")));

    const clear = screen.queryByRole("button", { name: /^clear$/i });
    if (clear) await userEvent.click(clear);
    const deleted = vi.mocked(deleteTomorrowPlan).mock.calls.map(([, , date]) => date);
    expect(deleted, "the dialog was opened on the plan for 2026-05-22").not.toContain("2026-05-23");
  });
});
