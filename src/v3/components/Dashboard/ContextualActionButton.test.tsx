import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NO_OWNER, type Event, type TimeMin } from "@/v3/schemas";
import { ContextualActionButton, type ContextualActionButtonProps } from "./ContextualActionButton";
import * as timeModule from "@/v3/ui/time";

const hm = (h: number, m = 0): TimeMin => h * 60 + m;

const inProgressNap = (): Event => ({
  id: "recorded_nap_1",
  dayId: "d1",
  eventKey: "nap_1",
  type: "nap",
  kind: "block",
  label: "Nap 1",
  startTime: hm(13),
  hasPutdown: false,
  owner: NO_OWNER,
  lifecycle: { state: "recorded", annotatedAt: hm(13) },
});

function makeProps(
  overrides: Partial<ContextualActionButtonProps> = {},
): ContextualActionButtonProps {
  return {
    inProgressNap: undefined,
    onEndNap: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

describe("ContextualActionButton", () => {
  beforeEach(() => {
    // Pin currentLocalMinutes so click handlers write deterministic times.
    vi.spyOn(timeModule, "currentLocalMinutes").mockReturnValue(hm(13, 30));
  });
  afterEach(() => vi.restoreAllMocks());

  it("renders nothing without an in-progress nap", () => {
    render(<ContextualActionButton {...makeProps()} />);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("renders 'End Nap' when an in-progress nap exists", () => {
    render(<ContextualActionButton {...makeProps({ inProgressNap: inProgressNap() })} />);
    expect(screen.getByRole("button", { name: /end nap/i })).toBeVisible();
  });

  it("End Nap click fires onEndNap with the nap and current local minutes", async () => {
    const nap = inProgressNap();
    const onEndNap = vi.fn().mockResolvedValue(undefined);
    render(<ContextualActionButton {...makeProps({ inProgressNap: nap, onEndNap })} />);
    await userEvent.click(screen.getByRole("button", { name: /end nap/i }));
    expect(onEndNap).toHaveBeenCalledWith(nap, hm(13, 30));
  });
});
