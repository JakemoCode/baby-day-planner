"use client";

import { useSyncExternalStore } from "react";
import { currentLocalDate } from "../ui/time";

// One clock for every reader: with a timer each, the header could show the new date for up to
// a minute while the page still showed yesterday.
const readers = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;

const tick = () => readers.forEach((notify) => notify());
const onVisible = () => {
  if (document.visibilityState === "visible") tick();
};

function subscribe(notify: () => void): () => void {
  if (readers.size === 0) {
    timer = setInterval(tick, 60_000);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", tick);
  }
  readers.add(notify);
  return () => {
    readers.delete(notify);
    if (readers.size > 0) return;
    clearInterval(timer);
    document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener("focus", tick);
  };
}

/**
 * Reactive local calendar date (`YYYY-MM-DD`, matching `Day.date`). Re-derives
 * when the wall clock crosses midnight (coarse interval) and immediately when
 * the tab regains focus/visibility, so an app left open overnight rolls to the
 * new day without a manual navigation. Drives day reconcile in useDayPageState.
 */
export function useCurrentLocalDate(): string {
  return useSyncExternalStore(subscribe, currentLocalDate, currentLocalDate);
}
