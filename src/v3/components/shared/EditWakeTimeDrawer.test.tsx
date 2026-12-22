import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { EditWakeTimeDrawer } from "./EditWakeTimeDrawer";

function renderDrawer(onSave = vi.fn().mockResolvedValue(undefined)) {
  const onCancel = vi.fn();
  render(<EditWakeTimeDrawer wakeTime={6 * 60 + 40} onSave={onSave} onCancel={onCancel} />);
  return { onSave, onCancel };
}
const input = () => screen.getByLabelText<HTMLInputElement>("Wake time");
const tap = (name: string) => userEvent.click(screen.getByRole("button", { name }));

describe("EditWakeTimeDrawer", () => {
  it("opens on the current time and saves the exact time typed", async () => {
    const { onSave } = renderDrawer();
    expect(input().value).toBe("06:40");
    await userEvent.clear(input());
    await userEvent.type(input(), "06:33");
    await tap("Save");
    expect(onSave).toHaveBeenCalledWith(6 * 60 + 33);
  });

  it("cannot save an empty time", async () => {
    renderDrawer();
    await userEvent.clear(input());
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("closes on Cancel and on Escape", async () => {
    const { onCancel } = renderDrawer();
    await tap("Cancel");
    await userEvent.keyboard("{Escape}");
    expect(onCancel).toHaveBeenCalledTimes(2);
  });

  it("stays open and says so when the save fails, then lets you retry", async () => {
    const { onSave } = renderDrawer(
      vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(undefined),
    );
    await tap("Save");
    expect(await screen.findByRole("alert")).toHaveTextContent(/didn't save/i);
    await tap("Save");
    expect(onSave).toHaveBeenCalledTimes(2);
  });

  it("cannot be cancelled or changed while a save is running", async () => {
    let finish = () => {};
    const { onCancel } = renderDrawer(
      vi.fn(() => new Promise<void>((resolve) => (finish = resolve))),
    );
    await tap("Save");
    await userEvent.keyboard("{Escape}");
    expect(onCancel).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    expect(input()).toBeDisabled();
    finish();
    expect(await screen.findByRole("button", { name: "Save" })).toBeEnabled();
  });

  it("saves on Enter", async () => {
    const { onSave } = renderDrawer();
    await userEvent.type(input(), "{Enter}");
    expect(onSave).toHaveBeenCalledWith(6 * 60 + 40);
  });
});
