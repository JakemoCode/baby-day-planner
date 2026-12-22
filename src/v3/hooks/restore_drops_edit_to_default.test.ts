/** restore() promises that a field edited since reset() keeps the edit, defaults included. */

import { expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useTomorrowPlanForm } from "@/v3/hooks/useTomorrowPlanForm";

const DEFAULT_WAKE = 420;

it("a wake time edited back to the default survives restore()", () => {
  const { result } = renderHook(() => useTomorrowPlanForm(null, false, DEFAULT_WAKE));
  act(() => result.current.reset());
  act(() => result.current.setWakeTime(DEFAULT_WAKE + 30));
  act(() => result.current.setWakeTime(DEFAULT_WAKE));
  act(() =>
    result.current.restore({
      wakeTime: DEFAULT_WAKE + 90,
      templateId: undefined,
      extras: [],
      ownerOverrides: {},
    }),
  );
  expect(result.current.wakeTime, "the user's edit is kept").toBe(DEFAULT_WAKE);
});
