import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { axe } from "@/test-utils";
import { UnconfirmedChangesNotice } from "./UnconfirmedChangesNotice";

describe("UnconfirmedChangesNotice a11y", () => {
  it("has no axe violations with unconfirmed changes and a failed write", async () => {
    const { container } = render(
      <UnconfirmedChangesNotice
        changed
        error="The plan was not confirmed. Try again."
        onConfirm={() => {}}
        onDiscard={() => {}}
      />,
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});
