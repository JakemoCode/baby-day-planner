"use client";

import { useEffect, useState } from "react";
import { db } from "@/lib/firebase/client";
import { watchTomorrowDraftCount } from "../repositories/tomorrowPlans";
import { useCurrentLocalDate } from "./useCurrentLocalDate";

/** Plans with something left to confirm. Drives the dot on the Tomorrow tab. */
export function useV3TomorrowDraftCount(childId: string): number {
  const [count, setCount] = useState(0);

  const today = useCurrentLocalDate();

  useEffect(() => {
    return watchTomorrowDraftCount(db, childId, today, setCount);
  }, [childId, today]);

  return count;
}
