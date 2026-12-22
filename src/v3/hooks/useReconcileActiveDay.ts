"use client";

import { useEffect, useRef, useState } from "react";
import { db } from "@/lib/firebase/client";
import { rolloverToToday } from "../repositories/days";
import { deleteStaleTomorrowPlans } from "../repositories/tomorrowPlans";
import type { TimeMin } from "../schemas";

/** Waits between attempts after a failure. The last one repeats until an attempt succeeds. */
export const RETRY_DELAYS_MS = [2_000, 10_000, 30_000];

export type UseReconcileActiveDayResult = {
  /** True once the reconcile pass has completed (or errored — see error). */
  done: boolean;
  /** Last error, if any. */
  error?: Error;
};

/**
 * On mount, reconciles the active day with today. Promotes from a confirmed
 * TomorrowPlan if one exists, otherwise uses settings defaults. Deterministic
 * day id makes concurrent calls idempotent.
 *
 * `defaultWakeTime` is null until the settings doc has loaded, and the
 * reconcile waits for it: a day created from a placeholder wake time is
 * a day the household starts at the wrong hour.
 */
export function useReconcileActiveDay(
  childId: string,
  today: string,
  defaultWakeTime: TimeMin | null,
): UseReconcileActiveDayResult {
  const [done, setDone] = useState(false);
  const [error, setError] = useState<Error | undefined>(undefined);
  // Ref keeps the latest defaultWakeTime available to the effect without adding it
  // as a dep, because a later settings edit would otherwise re-fire the reconcile.
  const wakeTimeRef = useRef(defaultWakeTime);
  useEffect(() => {
    wakeTimeRef.current = defaultWakeTime;
  });
  const settingsReady = defaultWakeTime !== null;

  useEffect(() => {
    if (!settingsReady) return;
    const wakeTime = wakeTimeRef.current;
    if (wakeTime === null) return;
    // A superseded run (today or childId moved, settings doc deleted, StrictMode
    // double-mount) must not write; the replacement effect does the rollover.
    const controller = new AbortController();
    const { signal } = controller;

    // Best-effort GC of past plans; errors leave shadow docs for the next reconcile.
    deleteStaleTomorrowPlans(db, childId, today).catch((err) => {
      console.error("[useReconcileActiveDay] stale-plan GC failed", err);
    });

    rolloverToToday(db, childId, { today, defaultWakeTime: wakeTime, signal })
      .then(() => {
        if (!signal.aborted) setDone(true);
      })
      .catch((err) => {
        if (signal.aborted) return;
        console.error("[useReconcileActiveDay] failed", err);
        setError(err as Error);
        setDone(true);
      });

    return () => controller.abort();
  }, [childId, today, settingsReady]);

  return error !== undefined ? { done, error } : { done };
}
