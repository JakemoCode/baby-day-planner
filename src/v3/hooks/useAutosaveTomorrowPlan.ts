"use client";

import { useCallback, useEffect, useRef } from "react";
import { db } from "@/lib/firebase/client";
import { saveTomorrowPlan } from "../repositories/tomorrowPlans";
import type { Event, OwnerRef, TimeMin, TomorrowPlan } from "../schemas";

/** User-editable plan fields. `childId`, `date`, and `status` are managed by the autosave hook. */
export type TomorrowPlanInput = {
  wakeTime?: TimeMin;
  startTemplateId?: string;
  ownerOverrides: Record<string, OwnerRef | null>;
  extras: Event[];
};

export type UseAutosaveTomorrowPlanOptions = {
  /** Debounce delay in ms. Default 250. */
  debounceMs?: number;
};

/**
 * Debounced autosave of form state as a draft TomorrowPlan.
 * Skips the write when `persistedPlan` already matches input (prevents
 * a pending autosave from overwriting a confirm() or noisy hydration no-ops).
 * Pass `null` for input to suppress autosave entirely.
 * Returns a function that drops a write still waiting on the debounce.
 */
export function useAutosaveTomorrowPlan(
  childId: string,
  date: string,
  input: TomorrowPlanInput | null,
  persistedPlan: TomorrowPlan | null,
  options: UseAutosaveTomorrowPlanOptions = {},
): () => void {
  const { debounceMs = 250 } = options;
  const pending = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    if (!input) return;
    if (persistedPlan && inputMatchesPlan(input, persistedPlan)) return;
    const handle = setTimeout(() => {
      const plan: TomorrowPlan = {
        childId,
        date,
        status: "draft",
        ownerOverrides: input.ownerOverrides,
        extras: input.extras,
        ...(input.wakeTime !== undefined ? { wakeTime: input.wakeTime } : {}),
        ...(input.startTemplateId !== undefined ? { startTemplateId: input.startTemplateId } : {}),
      };
      void saveTomorrowPlan(db, childId, plan);
    }, debounceMs);
    pending.current = handle;
    return () => clearTimeout(handle);
  }, [childId, date, input, persistedPlan, debounceMs]);

  return useCallback(() => clearTimeout(pending.current), []);
}

/**
 * Content equality between input and persisted plan, ignoring `status`/`confirmedAt`.
 * By content because Firestore builds new objects for every snapshot.
 */
function inputMatchesPlan(input: TomorrowPlanInput, plan: TomorrowPlan): boolean {
  return (
    plan.wakeTime === input.wakeTime &&
    plan.startTemplateId === input.startTemplateId &&
    sameContent(plan.ownerOverrides, input.ownerOverrides) &&
    sameContent(plan.extras, input.extras)
  );
}

/** Deep equality for plain Firestore data. A key set to undefined equals an absent one. */
function sameContent(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
  return [...keys].every((key) => sameContent(left[key], right[key]));
}
