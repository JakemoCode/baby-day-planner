import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { expectNoA11yViolations, renderWithAuth, screen, userEvent } from "@/test-utils";
import ErrorPage from "./error";

describe("app error page", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("says what happened, links to Settings and retries", async () => {
    const retry = vi.fn();
    const error = new Error("[CONVERGENCE] rules did not stabilize");
    renderWithAuth(<ErrorPage error={error} unstable_retry={retry} />);

    expect(screen.getByRole("alert")).toBeVisible();
    expect(screen.getByRole("link", { name: "Open Settings" })).toHaveAttribute(
      "href",
      "/settings",
    );
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledOnce();
    expect(console.error).toHaveBeenCalledWith(error);
  });

  it("has no structural a11y violations", async () => {
    await expectNoA11yViolations(<ErrorPage error={new Error("x")} unstable_retry={() => {}} />);
  });
});
