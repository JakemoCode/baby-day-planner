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
  /** Why the last attempt failed. Cleared once a retry succeeds. */
  error?: Error;
};

/**
 * On mount, and when the date advances, rolls the active day over to today. A failed
 * rollover is retried on a backoff, and at once when the connection or the app returns.
 *
 * `defaultWakeTime` is null until the settings doc has loaded, and the
 * reconcile waits for it: a day created from a placeholder wake time is
 * a day the household starts at the wrong hour.
 *
 * `notOpen` is true while today is not the open day. Another phone can take the day back, or
 * close it, after the rollover has settled, so that starts another one.
 */
export function useReconcileActiveDay(
  childId: string,
  today: string,
  defaultWakeTime: TimeMin | null,
  notOpen = false,
): UseReconcileActiveDayResult {
  const [done, setDone] = useState(false);
  const [error, setError] = useState<Error | undefined>(undefined);
  // Ref keeps the latest defaultWakeTime available to the effect without adding it
  // as a dep, because a later settings edit would otherwise re-fire the reconcile.
  const wakeTimeRef = useRef(defaultWakeTime);
  const notOpenRef = useRef(notOpen);
  useEffect(() => {
    wakeTimeRef.current = defaultWakeTime;
    notOpenRef.current = notOpen;
  });
  const attemptRef = useRef<() => Promise<void>>(async () => {});
  const settingsReady = defaultWakeTime !== null;

  useEffect(() => {
    if (!settingsReady) return;
    // A superseded run (today or childId moved, settings doc deleted, StrictMode
    // double-mount) must not write; the replacement effect does the rollover.
    const controller = new AbortController();
    const { signal } = controller;

    // Best-effort GC of past plans; errors leave shadow docs for the next reconcile.
    deleteStaleTomorrowPlans(db, childId, today).catch((err) => {
      console.error("[useReconcileActiveDay] stale-plan GC failed", err);
    });

    let status: "idle" | "running" | "settled" = "idle";
    let failures = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function attempt() {
      const wakeTime = wakeTimeRef.current;
      if (status === "running" || signal.aborted || wakeTime === null) return;
      if (status === "settled" && !notOpenRef.current) return;
      status = "running";
      clearTimeout(timer);
      try {
        await rolloverToToday(db, childId, { today, defaultWakeTime: wakeTime, signal });
        status = "settled";
        if (signal.aborted) return;
        setError(undefined);
        failures = 0;
        // Another phone can take the day while this ran; the retry stops at once if it did not.
        timer = setTimeout(() => void attempt(), RETRY_DELAYS_MS[0]);
      } catch (err) {
        status = "idle";
        if (signal.aborted) return;
        console.error("[useReconcileActiveDay] failed", err);
        setError(err as Error);
        timer = setTimeout(
          () => void attempt(),
          RETRY_DELAYS_MS[Math.min(failures, RETRY_DELAYS_MS.length - 1)],
        );
        failures += 1;
      }
      setDone(true);
    }

    const onOnline = () => void attempt();
    const onVisible = () => {
      if (document.visibilityState === "visible") void attempt();
    };
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisible);
    attemptRef.current = attempt;
    void attempt();

    return () => {
      controller.abort();
      clearTimeout(timer);
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [childId, today, settingsReady]);

  useEffect(() => {
    if (notOpen) void attemptRef.current();
  }, [notOpen]);

  return error !== undefined ? { done, error } : { done };
}
