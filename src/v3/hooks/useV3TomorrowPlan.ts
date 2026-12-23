"use client";

import { useEffect, useState } from "react";
import { db } from "@/lib/firebase/client";
import { watchTomorrowPlan } from "../repositories/tomorrowPlans";
import type { TomorrowPlan } from "../schemas";

export type UseV3TomorrowPlanResult = {
  plan: TomorrowPlan | null;
  loading: boolean;
  /** Snapshots received so far. Tells a new one from an equal earlier one. */
  snapshots: number;
};

/** Subscribe to a TomorrowPlan by (childId, date). `plan` is null until resolved or when absent. */
export function useV3TomorrowPlan(childId: string, date: string): UseV3TomorrowPlanResult {
  const [{ plan, snapshots }, setState] = useState<{
    plan: TomorrowPlan | null;
    snapshots: number;
  }>({ plan: null, snapshots: 0 });

  useEffect(() => {
    return watchTomorrowPlan(db, childId, date, (p) => {
      setState((prev) => ({ plan: p, snapshots: prev.snapshots + 1 }));
    });
  }, [childId, date]);

  return { plan, loading: snapshots === 0, snapshots };
}
