import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEscapeKey } from "./useEscapeKey";

function Layer({ open = true, onEscape }: { open?: boolean; onEscape: () => void }) {
  useEscapeKey(open, onEscape);
  return null;
}

describe("useEscapeKey", () => {
  it("fires only the most recently opened layer, even after the one beneath re-renders", async () => {
    const below = vi.fn();
    const above = vi.fn();
    const { rerender } = render(
      <>
        <Layer onEscape={() => below("first")} />
        <Layer open={false} onEscape={above} />
      </>,
    );
    rerender(
      <>
        <Layer onEscape={() => below("first")} />
        <Layer onEscape={above} />
      </>,
    );
    rerender(
      <>
        <Layer onEscape={() => below("latest")} />
        <Layer onEscape={above} />
      </>,
    );

    await userEvent.keyboard("{Escape}");
    expect(above).toHaveBeenCalledTimes(1);
    expect(below).not.toHaveBeenCalled();

    rerender(<Layer onEscape={() => below("latest")} />);
    await userEvent.keyboard("{Escape}");
    expect(below).toHaveBeenCalledExactlyOnceWith("latest");
  });

  it("ignores the auto-repeat of a held Escape", async () => {
    const onEscape = vi.fn();
    render(<Layer onEscape={onEscape} />);

    fireEvent.keyDown(window, { key: "Escape", repeat: true });
    expect(onEscape).not.toHaveBeenCalled();
  });
});
