import { describe, expect, it } from "vitest";
import type { TomorrowPlan } from "../schemas";
import { planStatus, shownContent } from "./tomorrowPlan";

const confirmed: TomorrowPlan = {
  childId: "child-1",
  date: "2026-05-22",
  status: "confirmed",
  confirmedAt: 1200,
  wakeTime: 390,
  ownerOverrides: { nap_1: { slot: "parent1" }, nap_2: null },
  extras: [],
};

describe("planStatus", () => {
  it("is confirmed for a plan stored before pending edits existed", () => {
    expect(planStatus(confirmed)).toBe("confirmed");
  });

  it("is changed while a confirmed plan has edits", () => {
    const pendingEdits = { wakeTime: 400, ownerOverrides: confirmed.ownerOverrides, extras: [] };
    expect(planStatus({ ...confirmed, pendingEdits })).toBe("changed");
  });

  it("is confirmed again when the parent undoes every edit by hand", () => {
    const pendingEdits = {
      extras: [],
      ownerOverrides: { nap_2: null, nap_1: { slot: "parent1" as const } },
      wakeTime: 390,
    };
    expect(planStatus({ ...confirmed, pendingEdits })).toBe("confirmed");
  });

  it("is changed when an owner is cleared to nobody", () => {
    const pendingEdits = {
      wakeTime: 390,
      ownerOverrides: { nap_1: null, nap_2: null },
      extras: [],
    };
    expect(planStatus({ ...confirmed, pendingEdits })).toBe("changed");
  });

  it("is draft until the first confirm, whatever is pending", () => {
    const { confirmedAt: _never, ...rest } = confirmed;
    expect(planStatus({ ...rest, status: "draft" })).toBe("draft");
  });
});

it("shows only the fields a parent edits, so an edit cannot store a plan inside itself", () => {
  expect(shownContent(confirmed)).toEqual({
    wakeTime: 390,
    ownerOverrides: { nap_1: { slot: "parent1" }, nap_2: null },
    extras: [],
  });
});
