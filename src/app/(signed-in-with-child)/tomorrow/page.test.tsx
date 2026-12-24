/**
 * Tomorrow page — verifies layout + confirm-flow wiring (status pill, Confirm/Clear buttons).
 * Plan-state mechanics live in tests/integration/hooks; this mocks useTomorrowPlanState
 * at the boundary so the test doesn't re-exercise Firestore.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { within } from "@testing-library/react";
import { renderWithAuth, screen } from "@/test-utils";
import userEvent from "@testing-library/user-event";
import type { OwnersConfig, OwnershipTemplate } from "@/v3/schemas";
import { aSettings } from "@/v3/__tests__/factories";
import { useV3Settings } from "@/v3/hooks/useV3Settings";
import { useV3Templates } from "@/v3/hooks/useV3Templates";
import {
  useTomorrowPlanState,
  type UseTomorrowPlanStateResult,
} from "@/v3/hooks/useTomorrowPlanState";
import TomorrowPage from "./page";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn() }),
}));
vi.mock("@/v3/hooks/useV3Settings", () => ({ useV3Settings: vi.fn() }));
vi.mock("@/v3/hooks/useV3Templates", () => ({ useV3Templates: vi.fn() }));
vi.mock("@/v3/hooks/useTomorrowPlanState", () => ({ useTomorrowPlanState: vi.fn() }));
vi.mock("@/v3/repositories/templates", () => ({ saveTemplate: vi.fn(async () => undefined) }));
vi.mock("@/lib/firebase/client", () => ({ db: {} }));

const owners: OwnersConfig = {
  parent1: { displayName: "Jake", color: "#0af" },
  parent2: { displayName: "Sam", color: "#f0a" },
  other: [],
};
const settings = aSettings({ childId: "test-child-id", owners });
const templates: OwnershipTemplate[] = [];

const stubPlanState = (
  overrides: Partial<UseTomorrowPlanStateResult> = {},
): UseTomorrowPlanStateResult => ({
  loading: false,
  status: "no-plan",
  wakeTime: settings.defaultWakeTime,
  templateId: undefined,
  extras: [],
  ownerOverrides: {},
  error: null,
  setWakeAndTemplate: vi.fn(),
  upsertExtra: vi.fn(),
  removeExtra: vi.fn(),
  setOwnerOverride: vi.fn(),
  confirm: vi.fn(async () => undefined),
  discard: vi.fn(async () => undefined),
  clear: vi.fn(async () => undefined),
  promoteNow: vi.fn(async () => undefined),
  ...overrides,
});

describe("TomorrowPage (V3 + F12 PR 3)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useV3Settings).mockReturnValue({ settings, loading: false, save: vi.fn() });
    vi.mocked(useV3Templates).mockReturnValue({ templates, loading: false });
    vi.mocked(useTomorrowPlanState).mockReturnValue(stubPlanState());
  });

  it("shows loading until settings resolve", () => {
    vi.mocked(useV3Settings).mockReturnValueOnce({ settings: null, loading: true, save: vi.fn() });
    renderWithAuth(<TomorrowPage />);
    expect(screen.getByText(/loading tomorrow/i)).toBeVisible();
  });

  it("shows loading until templates resolve", () => {
    vi.mocked(useV3Templates).mockReturnValueOnce({ templates: [], loading: true });
    renderWithAuth(<TomorrowPage />);
    expect(screen.getByText(/loading tomorrow/i)).toBeVisible();
  });

  it("renders status pill, Plan form, Preview, Confirm and Clear buttons", () => {
    renderWithAuth(<TomorrowPage />);
    expect(screen.getByText(/no plan yet/i)).toBeVisible();
    expect(screen.getByLabelText(/wake time/i)).toBeVisible();
    expect(screen.getByRole("button", { name: /confirm plan/i })).toBeVisible();
    expect(screen.getByRole("button", { name: /clear plan/i })).toBeVisible();
  });

  it("Confirm is disabled when there is nothing to confirm", () => {
    renderWithAuth(<TomorrowPage />);
    expect(screen.getByRole("button", { name: /confirm plan/i })).toBeDisabled();
  });

  it("Clear is disabled when there is no plan", () => {
    renderWithAuth(<TomorrowPage />);
    expect(screen.getByRole("button", { name: /clear plan/i })).toBeDisabled();
  });

  it("status pill flips to 'Draft' when planState.status is draft", () => {
    vi.mocked(useTomorrowPlanState).mockReturnValue(
      stubPlanState({
        status: "draft",
      }),
    );
    renderWithAuth(<TomorrowPage />);
    expect(screen.getByText(/^draft$/i)).toBeVisible();
  });

  it("says a confirmed plan applies when the app is opened tomorrow, and has nothing to confirm", () => {
    vi.mocked(useTomorrowPlanState).mockReturnValue(
      stubPlanState({
        status: "confirmed",
      }),
    );
    renderWithAuth(<TomorrowPage />);
    expect(screen.getByText("Confirmed")).toBeVisible();
    expect(screen.getByText(/first time you open the Dashboard or Timeline/i)).toBeVisible();
    expect(screen.getByRole("button", { name: /confirm plan/i })).toBeDisabled();
    expect(screen.queryByText(/changes are not confirmed/i)).toBeNull();
  });

  it("Confirm button calls planState.confirm for a draft", async () => {
    const confirm = vi.fn(async () => undefined);
    vi.mocked(useTomorrowPlanState).mockReturnValue(
      stubPlanState({
        status: "draft",
        confirm,
      }),
    );
    renderWithAuth(<TomorrowPage />);
    await userEvent.click(screen.getByRole("button", { name: /confirm plan/i }));
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it("Clear opens a confirm dialog; confirming calls planState.clear", async () => {
    const clear = vi.fn(async () => undefined);
    vi.mocked(useTomorrowPlanState).mockReturnValue(
      stubPlanState({
        status: "confirmed",
        clear,
      }),
    );
    renderWithAuth(<TomorrowPage />);
    await userEvent.click(screen.getByRole("button", { name: /clear plan/i }));
    expect(screen.getByText(/the plan will be deleted/i)).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: /^clear$/i }));
    expect(clear).toHaveBeenCalledTimes(1);
  });

  it("waits for the stored plan before showing a form that could be edited", () => {
    vi.mocked(useTomorrowPlanState).mockReturnValue(stubPlanState({ loading: true }));
    renderWithAuth(<TomorrowPage />);
    expect(screen.getByText(/loading tomorrow/i)).toBeVisible();
    expect(screen.queryByLabelText(/wake time/i)).toBeNull();
  });

  describe("with changes to a confirmed plan", () => {
    it("says which plan applies, and confirms the changes", async () => {
      const state = stubPlanState({ status: "changed" });
      vi.mocked(useTomorrowPlanState).mockReturnValue(state);
      renderWithAuth(<TomorrowPage />);
      const notice = within(screen.getByRole("region", { name: /plan status/i }));
      expect(notice.getByText(/tomorrow will use the plan you confirmed/i)).toBeVisible();
      expect(screen.getByRole("heading", { name: "Preview with your changes" })).toBeVisible();

      await userEvent.click(notice.getByRole("button", { name: "Confirm changes" }));
      expect(state.confirm).toHaveBeenCalledTimes(1);
      expect(state.discard).not.toHaveBeenCalled();
    });

    it("asks before discarding them", async () => {
      const state = stubPlanState({ status: "changed" });
      vi.mocked(useTomorrowPlanState).mockReturnValue(state);
      renderWithAuth(<TomorrowPage />);
      await userEvent.click(screen.getByRole("button", { name: "Discard changes" }));
      expect(state.discard).not.toHaveBeenCalled();
      await userEvent.click(screen.getByRole("button", { name: "Discard" }));
      expect(state.discard).toHaveBeenCalledTimes(1);
    });

    it("warns that Clear deletes the confirmed plan too", async () => {
      vi.mocked(useTomorrowPlanState).mockReturnValue(stubPlanState({ status: "changed" }));
      renderWithAuth(<TomorrowPage />);
      await userEvent.click(screen.getByRole("button", { name: /clear plan/i }));
      expect(screen.getByText(/plan you confirmed and your changes/i)).toBeVisible();
    });
  });

  it("shows why a confirm failed", () => {
    vi.mocked(useTomorrowPlanState).mockReturnValue(
      stubPlanState({ status: "draft", error: "The plan was not confirmed. Try again." }),
    );
    renderWithAuth(<TomorrowPage />);
    expect(screen.getByRole("alert")).toHaveTextContent("The plan was not confirmed. Try again.");
    expect(screen.queryByRole("button", { name: "Discard changes" })).toBeNull();
  });
});
