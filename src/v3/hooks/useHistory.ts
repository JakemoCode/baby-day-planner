"use client";

import { useEffect, useState } from "react";
import { db } from "@/lib/firebase/client";
import { loadHistory, type History } from "../lib/history/loadHistory";
import type { RangePreset } from "../lib/history/series";
import { currentLocalDate } from "../ui/time";

export type UseHistoryResult =
  | { status: "loading" }
  | { status: "error" }
  /** The child has no archived day yet. */
  | { status: "empty" }
  /** `stale` is true while a newly requested period loads and `history` is still the old one. */
  | { status: "ready"; history: History; stale: boolean };

type Settled =
  | { key: string; outcome: "error" | "empty" }
  | { key: string; outcome: "ready"; history: History };

/** A child's archived days over a period, reduced to per-day summaries. */
export function useHistory(childId: string, preset: RangePreset): UseHistoryResult {
  const key = `${childId}:${preset}`;
  const [settled, setSettled] = useState<Settled | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadHistory(db, childId, preset, currentLocalDate())
      .then((history) => {
        if (cancelled) return;
        setSettled(history ? { key, outcome: "ready", history } : { key, outcome: "empty" });
      })
      .catch((err) => {
        if (cancelled) return;
        console.error("[history] load failed", err);
        setSettled({ key, outcome: "error" });
      });
    return () => {
      cancelled = true;
    };
  }, [childId, preset, key]);

  if (settled === null) return { status: "loading" };
  if (settled.outcome === "ready") {
    // Hold the last period on screen while the next one loads, but never across children.
    if (settled.key === key) return { status: "ready", history: settled.history, stale: false };
    if (settled.key.startsWith(`${childId}:`)) {
      return { status: "ready", history: settled.history, stale: true };
    }
    return { status: "loading" };
  }
  return settled.key === key ? { status: settled.outcome } : { status: "loading" };
}
