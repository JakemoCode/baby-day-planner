/** Which version of a tomorrow plan the page shows, and which one applies. */

import type { TomorrowPlan, TomorrowPlanContent } from "../schemas";

/** `changed` is a confirmed plan with edits the parent has not confirmed yet. */
export type TomorrowPlanStatus = "draft" | "confirmed" | "changed";

/** The plan as last confirmed, or a draft from before `pendingEdits` existed. */
export function savedContent(plan: TomorrowPlan): TomorrowPlanContent {
  return {
    ownerOverrides: plan.ownerOverrides,
    extras: plan.extras,
    ...(plan.wakeTime !== undefined ? { wakeTime: plan.wakeTime } : {}),
    ...(plan.startTemplateId !== undefined ? { startTemplateId: plan.startTemplateId } : {}),
  };
}

/** What /tomorrow shows: the latest edits, confirmed or not. */
export function shownContent(plan: TomorrowPlan): TomorrowPlanContent {
  return plan.pendingEdits ?? savedContent(plan);
}

export function planStatus(plan: TomorrowPlan, shown = shownContent(plan)): TomorrowPlanStatus {
  if (plan.status !== "confirmed") return "draft";
  return sameContent(shown, savedContent(plan)) ? "confirmed" : "changed";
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
